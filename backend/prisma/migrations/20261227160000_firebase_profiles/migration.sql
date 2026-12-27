BEGIN;

-- Preserve every profile ID and all fitness, trainer and conversation relations.
LOCK TABLE "User" IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE "FirebaseAccount" (
    "email" TEXT PRIMARY KEY,
    "firebaseUid" TEXT,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "FirebaseAccount_normalized_email" CHECK ("email" = lower(btrim("email")))
);
CREATE UNIQUE INDEX "FirebaseAccount_firebaseUid_key" ON "FirebaseAccount"("firebaseUid");

-- A case-insensitive collision must abort the migration, never merge accounts.
INSERT INTO "FirebaseAccount" ("email", "firebaseUid", "emailVerified")
SELECT lower(btrim("email")), "firebaseUid", "emailVerified" FROM "User";
UPDATE "User" SET "email" = lower(btrim("email")) WHERE "email" <> lower(btrim("email"));

DROP INDEX "User_email_key";
ALTER TABLE "User"
    DROP COLUMN "firebaseUid",
    DROP COLUMN "emailVerified",
    ADD CONSTRAINT "User_email_fkey" FOREIGN KEY ("email")
      REFERENCES "FirebaseAccount"("email") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "User_email_idx" ON "User"("email");

COMMIT;
