import { Socket } from "socket.io";
import { ensureSocketInfrastructure, getIO, isSocketOriginAllowed } from "./socket";
import { prisma } from "./db";
import { authenticateRequest } from "../services/auth.service";
import { messageService } from "../services/message.service";

type SocketAck<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; message: string };

type RealtimeMessage = {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  content: string;
  createdAt: Date;
};

const profileRoom = (userId: string) => `profile:${userId}`;

const isUserOnline = async (userId: string): Promise<boolean> =>
  (await getIO().in(profileRoom(userId)).fetchSockets()).length > 0;

export const setupSocketEvents = () => {
  const io = getIO();

  io.use(async (socket: Socket, next) => {
    const origin = socket.handshake.headers.origin;
    if (!isSocketOriginAllowed(origin)) {
      next(new Error("Origin not allowed"));
      return;
    }

    const { token, profileId } = socket.handshake.auth;
    if (typeof token !== "string" || !token || typeof profileId !== "string" || !profileId) {
      return next(new Error("Authentication failed"));
    }

    try {
      await ensureSocketInfrastructure();
    } catch (error) {
      console.error(
        "Socket.IO shared infrastructure unavailable:",
        error instanceof Error ? error.message : "Unknown error"
      );
      next(new Error("Realtime service is temporarily unavailable."));
      return;
    }

    try {
      const { user, expiresAt } = await authenticateRequest(token, profileId);
      if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        return next(new Error("Authentication failed"));
      }
      socket.data.userId = user.id;
      socket.data.expiresAt = expiresAt;
      next();
    } catch {
      next(new Error("Authentication failed"));
    }
  });

  io.on("connection", (socket: Socket) => {
    const userId = socket.data.userId;
    const joinedConversations = new Set<string>();
    // A pending request must not reveal whether its recipient is online.
    const presenceEnabledConversations = new Set<string>();
    const presenceConversations = new Set<string>();
    const lastTypingEvents = new Map<string, { isTyping: boolean; at: number }>();
    // Require a new authenticated handshake when the Firebase ID token expires.
    const expiryTimer = setTimeout(() => socket.disconnect(), socket.data.expiresAt - Date.now());
    console.log(`User connected: ${userId} with socket: ${socket.id}`);

    socket.join(profileRoom(userId));
    void prisma.conversation.findMany({
      where: { status: "ACCEPTED", participants: { some: { id: userId } } },
      select: { id: true },
    }).then(async (conversations) => {
      for (const conversation of conversations) {
        presenceConversations.add(conversation.id);
        if (socket.connected) {
          io.to(conversation.id).emit("user_online", {
            userId,
            conversationId: conversation.id,
            timestamp: new Date(),
          });
        }
      }
      if (!socket.connected && !(await isUserOnline(userId))) {
        for (const conversationId of presenceConversations) {
          io.to(conversationId).emit("user_offline", {
            userId,
            conversationId,
            timestamp: new Date(),
          });
        }
      }
    }).catch((error) => {
      console.error("Failed to broadcast user presence:", error);
    });

    // ==================== Message Events ====================

    socket.on("JOIN_CONVERSATION", async (data: unknown) => {
      try {
        const conversationId =
          typeof data === "object" && data !== null && "conversationId" in data
            ? data.conversationId
            : undefined;
        if (typeof conversationId !== "string" || !conversationId) {
          socket.emit("app_error", { message: "Invalid conversation." });
          return;
        }

        const conversation = await prisma.conversation.findFirst({
          where: {
            id: conversationId,
            participants: { some: { id: userId } },
          },
          select: {
            id: true,
            status: true,
            participants: { select: { id: true } },
          },
        });

        if (!conversation) {
          socket.emit("app_error", { message: "Conversation not found." });
          return;
        }

        socket.join(conversationId);
        joinedConversations.add(conversationId);
        socket.emit("conversation_joined", { conversationId });
        if (conversation.status !== "ACCEPTED") {
          presenceEnabledConversations.delete(conversationId);
          socket.emit("conversation_presence", {
            conversationId,
            participantIds: conversation.participants.map((participant) => participant.id),
            onlineUserIds: [],
          });
          return;
        }
        presenceEnabledConversations.add(conversationId);
        presenceConversations.add(conversationId);
        const onlineUserIds = conversation.participants
          .filter((participant) => participant.id !== userId);
        const onlineParticipants = await Promise.all(
          onlineUserIds.map(async (participant) =>
            await isUserOnline(participant.id) ? participant.id : null
          )
        );
        socket.emit("conversation_presence", {
          conversationId,
          participantIds: conversation.participants.map((participant) => participant.id),
          onlineUserIds: onlineParticipants.filter(
            (participantId): participantId is string => participantId !== null
          ),
        });

        socket.to(conversationId).emit("user_joined", {
          userId,
          conversationId,
          timestamp: new Date(),
        });
      } catch (error) {
        console.error("JOIN_CONVERSATION error:", error);
        socket.emit("app_error", { message: "Failed to join conversation." });
      }
    });

    socket.on("SEND_MESSAGE", async (
      data: unknown,
      acknowledge?: (result: SocketAck<RealtimeMessage>) => void
    ) => {
      try {
        const payload =
          typeof data === "object" && data !== null
            ? data as { conversationId?: unknown; content?: unknown }
            : {};
        const { conversationId, content } = payload;
        if (
          typeof conversationId !== "string" ||
          !conversationId ||
          typeof content !== "string" ||
          !content.trim() ||
          content.trim().length > 2000
        ) {
          acknowledge?.({ ok: false, message: "Message must be between 1 and 2000 characters." });
          return;
        }

        const message = await messageService.sendMessage(
          conversationId,
          userId,
          { content }
        );
        const realtimeMessage: RealtimeMessage = {
          id: message.id,
          conversationId: message.conversationId,
          senderId: message.senderId,
          senderName: message.sender.name,
          content: message.content,
          createdAt: message.createdAt,
        };
        io.to(conversationId).emit("message_received", realtimeMessage);
        acknowledge?.({ ok: true, data: realtimeMessage });
      } catch (error) {
        console.error("SEND_MESSAGE error:", error);
        const allowedMessages = [
          "Accept this message request before replying.",
          "Your message request was sent. Wait for a reply.",
        ];
        acknowledge?.({
          ok: false,
          message: error instanceof Error && allowedMessages.includes(error.message)
            ? error.message
            : error instanceof Error && "statusCode" in error && error.statusCode === 403
              ? "You cannot send messages in this conversation."
            : "Message was not sent. Please try again.",
        });
      }
    });

    socket.on("TYPING", async (data: unknown) => {
      try {
        const payload =
          typeof data === "object" && data !== null
            ? data as { conversationId?: unknown; isTyping?: unknown }
            : {};
        const { conversationId, isTyping } = payload;
        if (typeof conversationId !== "string" || typeof isTyping !== "boolean") {
          socket.emit("app_error", { message: "Invalid typing indicator." });
          return;
        }
        if (!joinedConversations.has(conversationId)) return;
        const previous = lastTypingEvents.get(conversationId);
        const now = Date.now();
        if (previous && previous.isTyping === isTyping &&
            (!isTyping || now - previous.at < 500)) return;
        lastTypingEvents.set(conversationId, { isTyping, at: now });
        const conversation = await prisma.conversation.findFirst({
          where: {
            id: conversationId,
            status: "ACCEPTED",
            participants: { some: { id: userId } },
          },
          select: { id: true },
        });

        if (!conversation) return;

        socket.to(conversationId).emit("user_typing", {
          userId,
          conversationId,
          isTyping,
          timestamp: new Date(),
        });
      } catch (error) {
        console.error("TYPING error:", error);
        socket.emit("app_error", { message: "Could not update typing status." });
      }
    });

    socket.on("LEAVE_CONVERSATION", (data: unknown) => {
      const conversationId =
        typeof data === "object" && data !== null && "conversationId" in data
          ? data.conversationId
          : undefined;
      if (typeof conversationId !== "string" || !conversationId) return;
      socket.leave(conversationId);
      joinedConversations.delete(conversationId);
      lastTypingEvents.delete(conversationId);
      if (presenceEnabledConversations.delete(conversationId)) {
        socket.to(conversationId).emit("user_left", {
          userId,
          conversationId,
          timestamp: new Date(),
        });
      }

      console.log(`User ${userId} left conversation ${conversationId}`);
    });

    // ==================== Disconnect Event ====================

    socket.on("disconnecting", () => {
      for (const conversationId of presenceEnabledConversations) {
        socket.to(conversationId).emit("user_left", {
          userId,
          conversationId,
          timestamp: new Date(),
        });
      }
    });

    socket.on("disconnect", () => {
      clearTimeout(expiryTimer);
      console.log(`User disconnected: ${userId}`);
      void isUserOnline(userId).then((online) => {
        if (!online) {
          for (const conversationId of presenceConversations) {
            io.to(conversationId).emit("user_offline", {
              userId,
              conversationId,
              timestamp: new Date(),
            });
          }
        }
      }).catch((error) => {
        console.error("Failed to check Socket.IO presence after disconnect:", error);
      });
    });

    // ==================== Error Handler ====================

    socket.on("error", (error) => {
      console.error("Socket error:", error);
    });

  });

  console.log("Socket.IO events initialized");
};
