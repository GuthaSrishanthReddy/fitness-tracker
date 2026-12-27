import { Socket } from "socket.io";
import { getIO } from "./socket";
import { socketUsers } from "../utils/socketUsers";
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

export const setupSocketEvents = () => {
  const io = getIO();

  io.use(async (socket: Socket, next) => {
    try {
      const { token, profileId } = socket.handshake.auth;
      if (typeof token !== "string" || !token || typeof profileId !== "string" || !profileId) {
        return next(new Error("Authentication failed"));
      }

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
    const presenceConversations = new Set<string>();
    // Require a new authenticated handshake when the Firebase ID token expires.
    const expiryTimer = setTimeout(() => socket.disconnect(), socket.data.expiresAt - Date.now());
    console.log(`User connected: ${userId} with socket: ${socket.id}`);

    socketUsers.addUser(userId, socket.id);
    void prisma.conversation.findMany({
      where: { participants: { some: { id: userId } } },
      select: { id: true },
    }).then((conversations) => {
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
      if (!socket.connected && !socketUsers.isUserOnline(userId)) {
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
            participants: { select: { id: true } },
          },
        });

        if (!conversation) {
          socket.emit("app_error", { message: "Conversation not found." });
          return;
        }

        socket.join(conversationId);
        joinedConversations.add(conversationId);
        const onlineUserIds = conversation.participants
          .map((participant) => participant.id)
          .filter((participantId) =>
            participantId !== userId && socketUsers.isUserOnline(participantId)
          );
        socket.emit("conversation_presence", {
          conversationId,
          participantIds: conversation.participants.map((participant) => participant.id),
          onlineUserIds,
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
        acknowledge?.({
          ok: false,
          message: error instanceof Error && "statusCode" in error && error.statusCode === 403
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
        const conversation = await prisma.conversation.findFirst({
          where: {
            id: conversationId,
            participants: { some: { id: userId } },
          },
          select: { id: true },
        });

        if (!conversation) {
          socket.emit("app_error", { message: "Conversation not found." });
          return;
        }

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
      socket.to(conversationId).emit("user_left", {
        userId,
        conversationId,
        timestamp: new Date(),
      });

      console.log(`User ${userId} left conversation ${conversationId}`);
    });

    // ==================== Disconnect Event ====================

    socket.on("disconnecting", () => {
      for (const conversationId of joinedConversations) {
        socket.to(conversationId).emit("user_left", {
          userId,
          conversationId,
          timestamp: new Date(),
        });
      }
    });

    socket.on("disconnect", () => {
      clearTimeout(expiryTimer);
      socketUsers.removeUser(userId, socket.id);
      console.log(`User disconnected: ${userId}`);
      if (!socketUsers.isUserOnline(userId)) {
        for (const conversationId of presenceConversations) {
          io.to(conversationId).emit("user_offline", {
            userId,
            conversationId,
            timestamp: new Date(),
          });
        }
      }
    });

    // ==================== Error Handler ====================

    socket.on("error", (error) => {
      console.error("Socket error:", error);
    });

  });

  console.log("Socket.IO events initialized");
};
