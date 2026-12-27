import io, { Socket } from "socket.io-client";
import { getFirebaseAuth } from "../config/firebase";

let socket: Socket | null = null;
const conversations = new Set<string>();

export const socketService = {
  /**
   * Connect to Socket.IO server
   */
  connect: (profileId: string): Socket => {
    if (socket) socketService.disconnect();
    const auth = getFirebaseAuth();
    const uid = auth.currentUser?.uid;
    let forceRefresh = false;

    const apiBaseUrl =
      import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";
    const backendUrl = new URL(apiBaseUrl, window.location.origin).origin;

    const client: Socket = io(backendUrl, {
      autoConnect: false,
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
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 5,
    });

    socket = client;
    client.on("connect", () => {
      for (const conversationId of conversations) {
        client.emit("JOIN_CONVERSATION", { conversationId });
      }
    });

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

  /**
   * Get existing socket connection
   */
  getSocket: (): Socket | null => {
    return socket;
  },

  /**
   * Disconnect socket
   */
  disconnect: () => {
    conversations.clear();
    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
      socket = null;
    }
  },

  /**
   * Join a conversation
   */
  joinConversation: (conversationId: string) => {
    if (conversations.has(conversationId)) return;
    conversations.add(conversationId);
    if (socket?.connected) socket.emit("JOIN_CONVERSATION", { conversationId });
  },

  /**
   * Leave a conversation
   */
  leaveConversation: (conversationId: string) => {
    conversations.delete(conversationId);
    if (socket?.connected) socket.emit("LEAVE_CONVERSATION", { conversationId });
  },

  /**
   * Send a message
   */
  sendMessage: (conversationId: string, content: string) => {
    if (!socket) {
      throw new Error("Socket not connected");
    }
    socket.emit("SEND_MESSAGE", { conversationId, content });
  },

  /**
   * Send typing indicator
   */
  sendTypingIndicator: (conversationId: string, isTyping: boolean) => {
    if (!socket) {
      throw new Error("Socket not connected");
    }
    socket.emit("TYPING", { conversationId, isTyping });
  },

  /**
   * Listen to messages
   */
  onMessageReceived: (callback: (message: any) => void) => {
    if (!socket) {
      throw new Error("Socket not connected");
    }
    socket.on("message_received", callback);
  },

  /**
   * Listen to user typing
   */
  onUserTyping: (callback: (data: any) => void) => {
    if (!socket) {
      throw new Error("Socket not connected");
    }
    socket.on("user_typing", callback);
  },

  /**
   * Listen to user joined
   */
  onUserJoined: (callback: (data: any) => void) => {
    if (!socket) {
      throw new Error("Socket not connected");
    }
    socket.on("user_joined", callback);
  },

  /**
   * Listen to user left
   */
  onUserLeft: (callback: (data: any) => void) => {
    if (!socket) {
      throw new Error("Socket not connected");
    }
    socket.on("user_left", callback);
  },

  /**
   * Listen to user online
   */
  onUserOnline: (callback: (data: any) => void) => {
    if (!socket) {
      throw new Error("Socket not connected");
    }
    socket.on("user_online", callback);
  },

  /**
   * Listen to user offline
   */
  onUserOffline: (callback: (data: any) => void) => {
    if (!socket) {
      throw new Error("Socket not connected");
    }
    socket.on("user_offline", callback);
  },

  /**
   * Remove listener
   */
  removeListener: (event: string) => {
    if (!socket) {
      throw new Error("Socket not connected");
    }
    socket.off(event);
  },

  /**
   * Remove all listeners
   */
  removeAllListeners: () => {
    if (!socket) {
      throw new Error("Socket not connected");
    }
    socket.removeAllListeners();
  },
};
