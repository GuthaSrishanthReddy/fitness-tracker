import { prisma } from "../config/db";
import { googleCalendarService } from "./googleCalendar.service";

const DURATION_MINUTES = 60;

const serviceError = (message: string, statusCode: number) =>
  Object.assign(new Error(message), { statusCode });

const hasPrismaCode = (error: unknown, code: string) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === code;

const getTrainerClientPair = async (userId: string, otherUserId: string) => {
  if (userId === otherUserId) {
    throw serviceError("You cannot schedule a call with yourself.", 400);
  }

  const [user, otherUser] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    }),
    prisma.user.findUnique({
      where: { id: otherUserId },
      select: { id: true, role: true },
    }),
  ]);

  if (!user || !otherUser) {
    throw serviceError("User not found.", 404);
  }

  const trainerUser = user.role === "TRAINER" ? user : otherUser;
  const clientUser = user.role === "USER" ? user : otherUser;
  if (trainerUser.role !== "TRAINER" || clientUser.role !== "USER") {
    throw serviceError("Calls can only be scheduled between a trainer and client.", 400);
  }

  const trainer = await prisma.trainer.findUnique({
    where: { userId: trainerUser.id },
    select: { id: true },
  });
  if (!trainer) {
    throw serviceError("Trainer profile not found.", 404);
  }

  const assignment = await prisma.clientTrainer.findUnique({
    where: {
      trainerId_userId: {
        trainerId: trainer.id,
        userId: clientUser.id,
      },
    },
    include: {
      trainer: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              account: { select: { emailVerified: true } },
            },
          },
        },
      },
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          account: { select: { emailVerified: true } },
        },
      },
    },
  });

  if (!assignment) {
    throw serviceError(
      "You can schedule calls only with your assigned trainer or client.",
      403
    );
  }

  return assignment;
};

export const callService = {
  async listCalls(userId: string, otherUserId: string) {
    const assignment = await getTrainerClientPair(userId, otherUserId);
    try {
      return await prisma.scheduledCall.findMany({
        where: {
          clientTrainerId: assignment.id,
          endsAt: { gte: new Date() },
        },
        orderBy: { startsAt: "asc" },
        include: {
          scheduler: { select: { id: true, name: true } },
        },
      });
    } catch (error) {
      if (hasPrismaCode(error, "P2021")) {
        throw serviceError(
          "Call scheduling needs its database migration. Follow the backend setup guide.",
          503
        );
      }
      throw error;
    }
  },

  async scheduleCall(
    userId: string,
    otherUserId: string,
    input: { startsAt: string; timeZone: string }
  ) {
    const assignment = await getTrainerClientPair(userId, otherUserId);
    if (
      !assignment.trainer.user.account.emailVerified ||
      !assignment.user.account.emailVerified
    ) {
      throw serviceError(
        "Both accounts must verify their Firebase email before scheduling a call.",
        403
      );
    }

    const startsAt = new Date(input.startsAt);

    if (!Number.isFinite(startsAt.getTime()) || startsAt.getTime() <= Date.now()) {
      throw serviceError("Choose a date and time in the future.", 400);
    }

    try {
      new Intl.DateTimeFormat("en-US", { timeZone: input.timeZone });
    } catch {
      throw serviceError("Choose a valid time zone.", 400);
    }

    const endsAt = new Date(startsAt.getTime() + DURATION_MINUTES * 60_000);
    const calendarEvent = await googleCalendarService.createCallEvent({
      trainer: assignment.trainer.user,
      client: assignment.user,
      startsAt,
      endsAt,
      timeZone: input.timeZone,
    });

    try {
      return await prisma.scheduledCall.create({
        data: {
          clientTrainerId: assignment.id,
          schedulerId: userId,
          googleEventId: calendarEvent.eventId,
          meetUrl: calendarEvent.meetUrl,
          startsAt,
          endsAt,
          timeZone: input.timeZone,
        },
        include: {
          scheduler: { select: { id: true, name: true } },
        },
      });
    } catch (error) {
      try {
        await googleCalendarService.deleteCallEvent(calendarEvent.eventId);
      } catch (cleanupError) {
        console.error(
          "Failed to remove Google Calendar event after saving the scheduled call failed:",
          cleanupError
        );
      }
      if (hasPrismaCode(error, "P2021")) {
        throw serviceError(
          "Call scheduling needs its database migration. Follow the backend setup guide.",
          503
        );
      }
      throw error;
    }
  },
};
