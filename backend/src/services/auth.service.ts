import { ActivityType, FitnessGoal, FitnessLevel, Prisma, Role } from "@prisma/client";
import { prisma } from "../config/db";
import { verifyFirebaseIdToken } from "./firebaseAuth.service";

type FirebaseSessionInput = {
  idToken: string;
  name?: string;
  role?: Role;
};

const profileSelect = {
  id: true, name: true, email: true, role: true,
} satisfies Prisma.UserSelect;

const serviceError = (message: string, statusCode: number) =>
  Object.assign(new Error(message), { statusCode });

const conflict = () => serviceError("That email is already linked to another account.", 409);

const verifiedIdentity = async (idToken: string) => {
  const decoded = await verifyFirebaseIdToken(idToken);
  const email = decoded.email?.trim().toLowerCase();
  if (!email || !decoded.email_verified) {
    throw serviceError("Verify your email before signing in.", 403);
  }
  return { email, uid: decoded.uid, expiresAt: decoded.exp * 1000 };
};

// Both transports resolve roles and ownership from the database on each handshake/request.
export const authenticateRequest = async (token: string, profileId?: string) => {
  const { uid, email, expiresAt } = await verifiedIdentity(token);
  const profiles = await prisma.user.findMany({
    where: {
      id: profileId,
      email,
      account: { firebaseUid: uid, emailVerified: true },
    },
    select: profileSelect,
    take: 2,
  });
  if (profiles.length !== 1) {
    throw serviceError("Choose a profile belonging to this account.", 403);
  }
  return { user: profiles[0], expiresAt };
};

const profileList = {
  profiles: {
    select: profileSelect,
    orderBy: [{ role: "asc" }, { name: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.FirebaseAccountSelect;

export const authService = {
  async firebaseSession(input: FirebaseSessionInput) {
    const { uid, email } = await verifiedIdentity(input.idToken);
    try {
      return await prisma.$transaction(async (tx) => {
        const linked = await tx.firebaseAccount.findUnique({
          where: { firebaseUid: uid },
          select: { email: true, emailVerified: true, ...profileList },
        });

        if (linked) {
          if (linked.email === email && linked.emailVerified) {
            return { profiles: linked.profiles };
          }
          // The foreign key cascades a verified change to every owned profile.
          return tx.firebaseAccount.update({
            where: { firebaseUid: uid },
            data: { email, emailVerified: true },
            select: profileList,
          });
        }

        const legacy = await tx.firebaseAccount.findUnique({
          where: { email },
          select: { firebaseUid: true },
        });
        if (legacy) {
          if (legacy.firebaseUid && legacy.firebaseUid !== uid) throw conflict();
          // Claim once, even if two different identities race for a legacy email.
          const claimed = await tx.firebaseAccount.updateMany({
            where: { email, firebaseUid: null },
            data: { firebaseUid: uid, emailVerified: true },
          });
          if (!claimed.count) {
            const existing = await tx.firebaseAccount.findFirst({
              where: { email, firebaseUid: uid, emailVerified: true },
              select: profileList,
            });
            if (!existing) throw conflict();
            return existing;
          }
          await tx.user.updateMany({ where: { email }, data: { password: null } });
          return tx.firebaseAccount.findUniqueOrThrow({ where: { email }, select: profileList });
        }

        if (!input.name || !input.role) return { requiresRegistration: true as const };

        // Only first-time registration may create a profile or choose a role.
        return tx.firebaseAccount.create({
          data: {
            email,
            firebaseUid: uid,
            emailVerified: true,
            profiles: {
              create: {
                name: input.name,
                role: input.role,
                fitnessGoal: FitnessGoal.MAINTENANCE,
                fitnessLevel: FitnessLevel.BEGINNER,
                activityType: ActivityType.WALKING,
                trainerProfile: input.role === Role.TRAINER
                  ? { create: { qualifications: [], expertise: [], experienceYears: 0 } }
                  : undefined,
              },
            },
          },
          select: profileList,
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        // Firebase synchronizes sign-in across tabs. A second registration can
        // complete after the first has already committed the same identity.
        const existing = await prisma.firebaseAccount.findFirst({
          where: { email, firebaseUid: uid, emailVerified: true },
          select: profileList,
        });
        if (existing) return existing;
        throw conflict();
      }
      throw error;
    }
  },
};
