import { prisma } from "../config/db";
import type { Prisma } from "@prisma/client";

type Transaction = Prisma.TransactionClient;

// Serialize operations on each pair across server instances. A transaction lock
// is automatically released on commit or rollback and does not persist sessions.
const lockPair = async (tx: Transaction, firstUserId: string, secondUserId: string) => {
  const key = `message-pair:${[firstUserId, secondUserId].sort().join(":")}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
};

const lockConversation = async (tx: Transaction, conversationId: string) => {
  await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} FOR UPDATE`;
};

const requestError = (message: string, statusCode: number) => {
  const err = new Error(message) as Error & { statusCode?: number };
  err.statusCode = statusCode;
  return err;
};

const findPairConversation = async (tx: Transaction, firstUserId: string, secondUserId: string) => {
  const matches = await tx.conversation.findMany({
    where: {
      AND: [
        { participants: { some: { id: firstUserId } } },
        { participants: { some: { id: secondUserId } } },
      ],
    },
    include: { participants: { select: { id: true } } },
    orderBy: { createdAt: "desc" },
  });

  return matches.find((conversation) =>
    conversation.participants.length === 2 &&
    conversation.participants.some((participant) => participant.id === firstUserId) &&
    conversation.participants.some((participant) => participant.id === secondUserId)
  ) ?? null;
};

const areAssigned = async (tx: Transaction, firstUserId: string, secondUserId: string) => {
  const trainer = await tx.trainer.findFirst({
    where: { userId: { in: [firstUserId, secondUserId] } },
    select: { id: true, userId: true },
  });
  if (!trainer) return false;

  const clientId = trainer.userId === firstUserId ? secondUserId : firstUserId;
  const client = await tx.user.findFirst({
    where: { id: clientId, role: "USER" },
    select: { id: true },
  });
  if (!client) return false;

  const assignment = await tx.clientTrainer.findUnique({
    where: { trainerId_userId: { trainerId: trainer.id, userId: client.id } },
    select: { id: true },
  });
  return Boolean(assignment);
};

export const messageService = {
  async getMessages(conversationId: string, userId: string) {
    const conversation = await prisma.conversation.findFirst({
      where: {
        id: conversationId,
        participants: { some: { id: userId } },
      },
      select: { id: true },
    });

    if (!conversation) throw requestError("Forbidden", 403);

    return prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: "asc" },
      include: {
        sender: { select: { id: true, name: true, email: true } },
      },
    });
  },

  async sendMessage(
    conversationId: string,
    userId: string,
    data: { content: string }
  ) {
    const content = data.content.trim();
    if (!content || content.length > 2000) {
      throw requestError("Message must be between 1 and 2000 characters.", 400);
    }

    return prisma.$transaction(async (tx) => {
      await lockConversation(tx, conversationId);
      const conversation = await tx.conversation.findFirst({
        where: {
          id: conversationId,
          participants: { some: { id: userId } },
        },
        include: { _count: { select: { messages: true } } },
      });

      if (!conversation) throw requestError("Forbidden", 403);
      if (conversation.status === "PENDING" && conversation.requestedById !== userId) {
        throw requestError("Accept this message request before replying.", 403);
      }
      if (conversation.status === "PENDING" && conversation._count.messages > 0) {
        throw requestError("Your message request was sent. Wait for a reply.", 403);
      }

      return tx.message.create({
        data: { conversationId, senderId: userId, content },
        include: {
          sender: { select: { id: true, name: true, email: true } },
        },
      });
    });
  },

  /** Open an existing chat or create an accepted trainer/client chat. */
  async getOrCreateTrainerUserConversation(userId: string, otherUserId: string) {
    if (userId === otherUserId) throw requestError("You cannot message yourself.", 400);

    const otherUser = await prisma.user.findUnique({
      where: { id: otherUserId },
      select: { id: true },
    });
    if (!otherUser) throw requestError("User not found", 404);

    return prisma.$transaction(async (tx) => {
      await lockPair(tx, userId, otherUserId);
      const existing = await findPairConversation(tx, userId, otherUserId);
      if (existing) {
        await lockConversation(tx, existing.id);
        const current = await tx.conversation.findUnique({
          where: { id: existing.id },
          include: { participants: { select: { id: true, name: true, email: true, role: true } } },
        });
        if (current) {
          if (current.status === "PENDING" && await areAssigned(tx, userId, otherUserId)) {
            return tx.conversation.update({
              where: { id: current.id },
              data: { status: "ACCEPTED" },
              include: { participants: { select: { id: true, name: true, email: true, role: true } } },
            });
          }
          return current;
        }
      }

      if (!await areAssigned(tx, userId, otherUserId)) {
        throw requestError("Send a message to start a request with this person.", 403);
      }

      return tx.conversation.create({
        data: {
          status: "ACCEPTED",
          participants: { connect: [{ id: userId }, { id: otherUserId }] },
        },
        include: { participants: { select: { id: true, name: true, email: true, role: true } } },
      });
    });
  },

  /** Send the first message and create an inbox request for non-clients. */
  async createMessageRequest(userId: string, otherUserId: string, content: string) {
    if (userId === otherUserId) throw requestError("You cannot message yourself.", 400);
    const normalizedContent = content.trim();
    if (!normalizedContent || normalizedContent.length > 2000) {
      throw requestError("Message must be between 1 and 2000 characters.", 400);
    }

    const otherUser = await prisma.user.findUnique({
      where: { id: otherUserId },
      select: { id: true },
    });
    if (!otherUser) throw requestError("User not found", 404);

    return prisma.$transaction(async (tx) => {
      await lockPair(tx, userId, otherUserId);
      const existing = await findPairConversation(tx, userId, otherUserId);
      if (existing) {
        await lockConversation(tx, existing.id);
        const conversation = await tx.conversation.findUnique({
          where: { id: existing.id },
          include: { participants: { select: { id: true, name: true, email: true, role: true } } },
        });
        if (conversation) {
          if (conversation.status === "PENDING") {
            throw requestError(
              conversation.requestedById === userId
                ? "Your message request was already sent. Wait for a reply."
                : "Accept this message request in your inbox before replying.",
              409
            );
          }
          const message = await tx.message.create({
            data: { conversationId: conversation.id, senderId: userId, content: normalizedContent },
            include: { sender: { select: { id: true, name: true, email: true } } },
          });
          return { conversation, message };
        }
      }

      const connected = await areAssigned(tx, userId, otherUserId);
      const conversation = await tx.conversation.create({
        data: {
          status: connected ? "ACCEPTED" : "PENDING",
          requestedById: connected ? null : userId,
          participants: { connect: [{ id: userId }, { id: otherUserId }] },
        },
      });
      const message = await tx.message.create({
        data: { conversationId: conversation.id, senderId: userId, content: normalizedContent },
        include: { sender: { select: { id: true, name: true, email: true } } },
      });
      const createdConversation = await tx.conversation.findUniqueOrThrow({
        where: { id: conversation.id },
        include: { participants: { select: { id: true, name: true, email: true, role: true } } },
      });
      return { conversation: createdConversation, message };
    });
  },

  async respondToMessageRequest(userId: string, conversationId: string, action: "ACCEPT" | "DELETE") {
    return prisma.$transaction(async (tx) => {
      await lockConversation(tx, conversationId);
      const conversation = await tx.conversation.findFirst({
        where: {
          id: conversationId,
          status: "PENDING",
          requestedById: { not: userId },
          participants: { some: { id: userId } },
        },
        select: { id: true },
      });
      if (!conversation) throw requestError("Message request not found.", 404);

      if (action === "ACCEPT") {
        return tx.conversation.update({
          where: { id: conversationId },
          data: { status: "ACCEPTED" },
        });
      }
      await tx.message.deleteMany({ where: { conversationId } });
      await tx.conversation.delete({ where: { id: conversationId } });
      return { deleted: true };
    });
  },

  async getUserConversations(userId: string) {
    const [user, conversations] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { role: true } }),
      prisma.conversation.findMany({
        where: { participants: { some: { id: userId } } },
        include: {
          participants: { select: { id: true, name: true, email: true, role: true } },
          messages: {
            orderBy: { createdAt: "desc" },
            take: 1,
            include: { sender: { select: { id: true, name: true } } },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const trainer = user?.role === "TRAINER"
      ? await prisma.trainer.findUnique({ where: { userId }, select: { id: true } })
      : null;
    const [assignedTrainer, clientIds] = await Promise.all([
      user?.role === "USER"
        ? prisma.clientTrainer.findFirst({
            where: { userId },
            select: { trainer: { select: { userId: true } } },
          })
        : Promise.resolve(null),
      trainer
        ? prisma.clientTrainer.findMany({
            where: { trainerId: trainer.id },
            select: { userId: true },
          })
        : Promise.resolve([]),
    ]);
    const clientIdSet = new Set(clientIds.map((link) => link.userId));

    return conversations.map((conversation) => {
      const otherParticipant = conversation.participants.find((participant) => participant.id !== userId);
      const linked = user?.role === "USER"
        ? otherParticipant?.id === assignedTrainer?.trainer.userId
        : user?.role === "TRAINER" && Boolean(otherParticipant && clientIdSet.has(otherParticipant.id));
      const category = linked
        ? user?.role === "TRAINER" ? "MY_CLIENTS" : "MY_TRAINER"
        : "OTHERS";

      return {
        ...conversation,
        category,
        requestDirection: conversation.status === "PENDING"
          ? conversation.requestedById === userId ? "OUTGOING" : "INCOMING"
          : null,
      };
    }).sort((first, second) => {
      const firstActivity = first.messages[0]?.createdAt ?? first.createdAt;
      const secondActivity = second.messages[0]?.createdAt ?? second.createdAt;
      return secondActivity.getTime() - firstActivity.getTime();
    });
  },

  async searchPeople(userId: string, query: string) {
    const search = query.trim();
    if (search.length < 2) return [];

    return prisma.user.findMany({
      where: {
        id: { not: userId },
        name: { contains: search, mode: "insensitive" },
      },
      select: { id: true, name: true, role: true },
      orderBy: { name: "asc" },
      take: 20,
    });
  },

  async deleteConversation(conversationId: string, userId: string) {
    // Deleting a shared conversation would erase the other participant's history.
    // The recipient may delete a pending request using its dedicated endpoint.
    void conversationId;
    void userId;
    throw requestError("Deleting shared conversations is not available.", 405);
  },
};
