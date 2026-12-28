import io, { Socket } from "socket.io-client";
import { getFirebaseAuth } from "../config/firebase";

export interface RealtimeMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  content: string;
  createdAt: string;
}

interface SocketAck<T> {
  ok: boolean;
  data?: T;
  message?: string;
}

let socket: Socket | null = null;
const conversations = new Set<string>();

export const socketService = {
  isConnected: () => Boolean(socket?.connected),
  connect: (profileId: string): Socket => {
    if (socket) socketService.disconnect();
    const auth = getFirebaseAuth();
    const uid = auth.currentUser?.uid;
    let forceRefresh = false;

    const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || "/api";
    const backendUrl = new URL(apiBaseUrl, window.location.origin).origin;
    const useVercelSocketRoute = import.meta.env.PROD;

    const client: Socket = io(backendUrl, {
      autoConnect: false,
      path: useVercelSocketRoute ? "/api/socket/socket.io" : "/socket.io",
      transports: useVercelSocketRoute ? ["websocket"] : ["websocket", "polling"],
      auth: async (send) => {
        const user = auth.currentUser;
        if (!user || user.uid !== uid) return client.disconnect();
        try {
          const token = await user.getIdToken(forceRefresh);
          if (client !== socket || auth.currentUser?.uid !== uid) return client.disconnect();
          forceRefresh = false;
          send({ token, profileId });
        } catch {
          if (client === socket) send({});
        }
      },
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 30_000,
      randomizationFactor: 0.5,
      reconnectionAttempts: Infinity,
    });

    socket = client;
    const joinConversations = () => {
      for (const conversationId of conversations) {
        client.emit("JOIN_CONVERSATION", { conversationId });
      }
    };
    client.on("connect", joinConversations);

    client.on("connect_error", (error) => {
      console.error("Socket connection error:", error);
    });

    client.on("disconnect", (reason) => {
      // Socket.IO does not auto-reconnect after the server expires a session.
      if (reason === "io server disconnect" && client === socket && auth.currentUser?.uid === uid) {
        forceRefresh = true;
        client.connect();
      }
    });

    return client.connect();
  },

  disconnect: () => {
    conversations.clear();
    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
      socket = null;
    }
  },

  joinConversation: (conversationId: string) => {
    if (conversations.has(conversationId)) return;
    conversations.add(conversationId);
    if (socket?.connected) socket.emit("JOIN_CONVERSATION", { conversationId });
  },

  leaveConversation: (conversationId: string) => {
    conversations.delete(conversationId);
    if (socket?.connected) socket.emit("LEAVE_CONVERSATION", { conversationId });
  },

  sendMessage: (conversationId: string, content: string) => {
    const activeSocket = socket;
    if (!activeSocket?.connected) {
      return Promise.reject(new Error("Chat is reconnecting. Wait a moment and try again."));
    }

    return new Promise<RealtimeMessage>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error("The message could not be confirmed. Check your connection and reload the chat."));
      }, 12_000);

      activeSocket.emit(
        "SEND_MESSAGE",
        { conversationId, content },
        (acknowledgement: SocketAck<RealtimeMessage>) => {
          clearTimeout(timeout);
          if (!acknowledgement?.ok || !acknowledgement.data) {
            reject(new Error(acknowledgement?.message || "Message was not sent."));
            return;
          }
          resolve(acknowledgement.data);
        }
      );
    });
  },

  sendTypingIndicator: (conversationId: string, isTyping: boolean) => {
    if (socket?.connected) {
      socket.emit("TYPING", { conversationId, isTyping });
    }
  },
};
