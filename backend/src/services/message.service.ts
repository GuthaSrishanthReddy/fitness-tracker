import { prisma } from "../config/db";

export const messageService = {
  /**
   * Get all messages in a conversation
   */
  async getMessages(conversationId: string, userId: string) {
    const conversation = await prisma.conversation.findFirst({
      where: {
        id: conversationId,
        participants: { some: { id: userId } },
      },
      select: { id: true },
    });

    if (!conversation) {
      const err = new Error("Forbidden") as Error & { statusCode?: number };
      err.statusCode = 403;
      throw err;
    }

    return prisma.message.findMany({
      where: {
        conversationId,
      },
      orderBy: {
        createdAt: "asc",
      },
      include: {
        sender: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
  },

  /**
   * Send a message in a conversation
   */
  async sendMessage(
    conversationId: string,
    userId: string,
    data: { content: string }
  ) {
    const content = data.content.trim();
    if (!content || content.length > 2000) {
      const err = new Error("Message must be between 1 and 2000 characters.") as Error & {
        statusCode?: number;
      };
      err.statusCode = 400;
      throw err;
    }

    const conversation = await prisma.conversation.findFirst({
      where: {
        id: conversationId,
        participants: { some: { id: userId } },
      },
      select: { id: true },
    });

    if (!conversation) {
      const err = new Error("Forbidden") as Error & { statusCode?: number };
      err.statusCode = 403;
      throw err;
    }

    return prisma.message.create({
      data: {
        conversationId,
        senderId: userId,
        content,
      },
      include: {
        sender: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
  },

  /**
   * Get or create a conversation between a trainer and a user
   */
  async getOrCreateTrainerUserConversation(trainerId: string, userId: string) {
    const [trainer, trainerById] = await Promise.all([
      prisma.trainer.findUnique({
        where: { userId: trainerId },
        select: { id: true, userId: true },
      }),
      prisma.trainer.findUnique({
        where: { id: trainerId },
        select: { id: true, userId: true },
      }),
    ]);

    let trainerProfile = trainer ?? trainerById;
    let clientUserId = userId;

    if (!trainerProfile) {
      trainerProfile = await prisma.trainer.findUnique({
        where: { userId },
        select: { id: true, userId: true },
      });
      clientUserId = trainerId;
    }

    if (!trainerProfile) {
      const err = new Error(
        "Trainer profile not found"
      ) as Error & { statusCode?: number };
      err.statusCode = 404;
      throw err;
    }

    const clientUser = await prisma.user.findUnique({
      where: { id: clientUserId },
      select: { id: true, role: true },
    });

    if (!clientUser || clientUser.role !== "USER") {
      const err = new Error("Client not found") as Error & {
        statusCode?: number;
      };
      err.statusCode = 404;
      throw err;
    }

    const clientTrainer = await prisma.clientTrainer.findFirst({
      where: {
        trainerId: trainerProfile.id,
        userId: clientUser.id,
      },
    });

    if (!clientTrainer) {
      const err = new Error(
        "Trainer and user are not connected"
      ) as Error & { statusCode?: number };
      err.statusCode = 403;
      throw err;
    }

    const trainerUserId = trainerProfile.userId;
    const participants = [trainerUserId, clientUser.id];

    const conversations = await prisma.conversation.findMany({
      where: {
        participants: {
          some: { id: { in: participants } },
        },
      },
      include: {
        participants: { select: { id: true } },
      },
    });

    let conversation = conversations.find(
      (item) =>
        item.participants.length === 2 &&
        item.participants.every((participant) =>
          participants.includes(participant.id)
        )
    );

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          participants: {
            connect: participants.map((id) => ({ id })),
          },
        },
        include: {
          participants: { select: { id: true } },
        },
      });
    }

    return conversation;
  },

  /**
   * Get all conversations for a user
   */
  async getUserConversations(userId: string) {
    return prisma.conversation.findMany({
      where: {
        participants: { some: { id: userId } },
      },
      include: {
        participants: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        messages: {
          orderBy: {
            createdAt: "desc",
          },
          take: 1,
          include: {
            sender: {
              select: {
                name: true,
              },
            },
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  },

  /**
   * Get all conversations for a trainer
   */
  async getTrainerConversations(trainerId: string) {
    return prisma.conversation.findMany({
      where: {
        participants: { some: { id: trainerId } },
      },
      include: {
        participants: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        messages: {
          orderBy: {
            createdAt: "desc",
          },
          take: 1,
          include: {
            sender: {
              select: {
                name: true,
              },
            },
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  },

  /**
   * Delete a conversation
   */
  async deleteConversation(conversationId: string, userId: string) {
    const conversation = await prisma.conversation.findFirst({
      where: {
        id: conversationId,
        participants: { some: { id: userId } },
      },
    });

    if (!conversation) {
      const err = new Error("Conversation not found") as Error & {
        statusCode?: number;
      };
      err.statusCode = 404;
      throw err;
    }

    // Delete all messages first
    await prisma.message.deleteMany({
      where: {
        conversationId,
      },
    });

    // Delete conversation
    return prisma.conversation.delete({
      where: {
        id: conversationId,
      },
    });
  },
};
