CREATE TYPE "ConversationStatus" AS ENUM ('PENDING', 'ACCEPTED');

ALTER TABLE "Conversation"
ADD COLUMN "status" "ConversationStatus" NOT NULL DEFAULT 'ACCEPTED',
ADD COLUMN "requestedById" TEXT;

CREATE INDEX "Conversation_status_requestedById_idx"
ON "Conversation"("status", "requestedById");

ALTER TABLE "Conversation"
ADD CONSTRAINT "Conversation_requestedById_fkey"
FOREIGN KEY ("requestedById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
