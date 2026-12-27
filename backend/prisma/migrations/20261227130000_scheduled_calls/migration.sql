CREATE TABLE "ScheduledCall" (
    "id" TEXT NOT NULL,
    "clientTrainerId" TEXT NOT NULL,
    "schedulerId" TEXT NOT NULL,
    "googleEventId" TEXT NOT NULL,
    "meetUrl" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "timeZone" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScheduledCall_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ScheduledCall_googleEventId_key" ON "ScheduledCall"("googleEventId");
CREATE INDEX "ScheduledCall_clientTrainerId_startsAt_idx" ON "ScheduledCall"("clientTrainerId", "startsAt");

ALTER TABLE "ScheduledCall"
ADD CONSTRAINT "ScheduledCall_clientTrainerId_fkey"
FOREIGN KEY ("clientTrainerId") REFERENCES "ClientTrainer"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ScheduledCall"
ADD CONSTRAINT "ScheduledCall_schedulerId_fkey"
FOREIGN KEY ("schedulerId") REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
