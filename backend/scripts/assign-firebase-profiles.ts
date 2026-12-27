import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getFirebaseAuth } from "../src/services/firebaseAuth.service";
import { prisma } from "../src/config/db";

class MigrationError extends Error {}

const legacy = {
  password: { not: null },
  account: { firebaseUid: null },
} satisfies Prisma.UserWhereInput;

const readProfiles = (db: Prisma.TransactionClient) =>
  db.user.findMany({
    where: legacy,
    select: { id: true, role: true, email: true },
    orderBy: { id: "asc" },
  });

const lookup = async (email: string) => {
  try {
    const user = await getFirebaseAuth().getUserByEmail(email);
    if (user.disabled || user.email?.toLowerCase() !== email) {
      throw new MigrationError("The destination Firebase user is disabled or has a different email.");
    }
    return user;
  } catch (error) {
    if ((error as { code?: string }).code === "auth/user-not-found") return null;
    throw error;
  }
};

const checkDestination = async (
  db: Prisma.TransactionClient,
  email: string,
  uid: string | undefined,
  profiles: Awaited<ReturnType<typeof readProfiles>>,
  expected: number
) => {
  const target = await db.firebaseAccount.findUnique({
    where: { email },
    select: { firebaseUid: true, _count: { select: { profiles: true } } },
  });
  if (target?.firebaseUid) {
    if (target.firebaseUid === uid && !profiles.length && target._count.profiles === expected) {
      return "complete";
    }
    throw new MigrationError("Destination is already linked. No profiles were merged.");
  }
  if (profiles.length !== expected) {
    throw new MigrationError(`Expected ${expected} unlinked legacy profiles, found ${profiles.length}.`);
  }
  if (target && target._count.profiles !== profiles.filter(p => p.email === email).length) {
    throw new MigrationError("Destination contains unrelated profiles.");
  }
  if (uid && await db.firebaseAccount.findUnique({ where: { firebaseUid: uid } })) {
    throw new MigrationError("Firebase user is already linked to a different account.");
  }
  return "ready";
};

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      "expected-count": { type: "string" },
      apply: { type: "boolean", default: false },
    },
  });
  const email = values.email?.trim().toLowerCase();
  const expected = Number(values["expected-count"]);
  if (!email || !z.string().email().safeParse(email).success ||
      !Number.isSafeInteger(expected) || expected < 1) {
    throw new MigrationError("Usage: --email <address> --expected-count <positive integer> [--apply]");
  }

  const profiles = await readProfiles(prisma);
  const existing = await lookup(email);
  const status = await checkDestination(prisma, email, existing?.uid, profiles, expected);
  if (status === "complete") {
    console.log(`Already assigned ${expected} profiles to this Firebase user. No changes made.`);
    return;
  }
  const trainers = profiles.filter(p => p.role === "TRAINER").length;
  console.log(`Eligible profiles: ${expected} (${trainers} trainers, ${expected - trainers} users).`);
  console.log(existing ? "Using existing Firebase identity." : "A new Firebase identity is required.");
  if (!values.apply) {
    console.log("Dry run. Pass --apply to save a backup and assign these profiles.");
    return;
  }

  const directory = path.join(homedir(), ".fitness-tracker", "backups");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const backup = path.join(directory, `profiles-${randomUUID()}.json`);
  await writeFile(backup, JSON.stringify(profiles, null, 2), { flag: "wx", mode: 0o600 });
  console.log(`Original email mapping saved to ${backup}`);

  // Firebase is external to Postgres. A retry will reuse a previously provisioned user.
  const identity = existing ?? await getFirebaseAuth().createUser({
    email,
    password: randomBytes(48).toString("base64url"),
    emailVerified: false,
  });

  const result = await prisma.$transaction(async (tx) => {
    const current = await readProfiles(tx);
    if (JSON.stringify(current) !== JSON.stringify(profiles)) {
      throw new MigrationError("Legacy profiles changed since backup. Run again to capture the new mapping.");
    }
    await checkDestination(tx, email, identity.uid, current, expected);
    const data = { firebaseUid: identity.uid, emailVerified: false };
    await tx.firebaseAccount.upsert({
      where: { email },
      create: { email, ...data },
      update: data,
    });
    const moved = await tx.user.updateMany({
      where: { id: { in: profiles.map(p => p.id) }, password: { not: null } },
      data: { email, password: null },
    });
    if (moved.count !== expected) throw new MigrationError("Profile count changed. Rolled back.");
    const removed = await tx.firebaseAccount.deleteMany({
      where: {
        email: { in: profiles.map(p => p.email), not: email },
        firebaseUid: null,
        profiles: { none: {} },
      },
    });
    return { assigned: moved.count, removedOrphans: removed.count };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 });
  console.log(result);
  console.log("Verified Firebase sign-in is required. No emails were sent.");
}

main()
  .catch((error) => {
    if (error instanceof MigrationError) console.error(error.message);
    else console.error("Profile assignment failed.", error?.code ?? "Check database and Firebase configuration.");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
