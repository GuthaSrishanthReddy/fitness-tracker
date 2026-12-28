import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { socketService } from "../services/socket.service";
import { sendMessage as sendMessageHttp } from "../services/chat.service";
import { useAuth } from "./authContextState";
import { MessageContext } from "./messageContextState";
import type { Message, TypingUser } from "./messageContextState";

interface MessageProviderProps {
  children: ReactNode;
}

export const MessageProvider = ({ children }: MessageProviderProps) => {
  const { user } = useAuth();
  // Remount for a new profile so chat history and presence never cross accounts.
  return (
    <ProfileMessages key={user?.id ?? "guest"} profileId={user?.id}>
      {children}
    </ProfileMessages>
  );
};
const ProfileMessages = ({
  children,
  profileId,
}: MessageProviderProps & { profileId?: string }) => {
  const [messages, setMessages] = useState<Map<string, Message[]>>(new Map());
  const [typingUsers, setTypingUsers] = useState<Map<string, TypingUser[]>>(new Map());
  const [onlineUsers, setOnlineUsers] = useState<Map<string, Set<string>>>(new Map());
  const [isConnected, setIsConnected] = useState(false);
  const [connectionGeneration, setConnectionGeneration] = useState(0);
  const [connectionError, setConnectionError] = useState("");
  const [hasActiveConversations, setHasActiveConversations] = useState(false);
  const activeConversations = useRef(new Set<string>());

  // Initialize Socket.IO connection
  useEffect(() => {
    if (!profileId || !hasActiveConversations) return;

    const client = socketService.connect(profileId);
    for (const conversationId of activeConversations.current) {
      socketService.joinConversation(conversationId);
    }

    const addMessage = (message: Message) => {
      setMessages((prev) => {
        const conversationMessages = prev.get(message.conversationId) || [];
        if (conversationMessages.some((existing) => existing.id === message.id)) {
          return prev;
        }
        return new Map(prev).set(message.conversationId, [...conversationMessages, message]
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()));
      });
    };

    client.on("connect", () => {
      setIsConnected(true);
      setConnectionError("");
    });
    client.on("conversation_joined", () => {
      setConnectionGeneration((generation) => generation + 1);
    });
    client.on("disconnect", () => {
      setIsConnected(false);
      setTypingUsers(new Map());
    });
    client.on("connect_error", (error) => {
      setIsConnected(false);
      setConnectionError(error.message || "Chat connection failed.");
    });
    client.on("app_error", (error: { message?: string }) => {
      setConnectionError(error.message || "Chat request failed.");
    });
    client.on("message_received", addMessage);
    client.on("conversation_presence", (data: {
      conversationId: string;
      onlineUserIds: string[];
    }) => {
      setConnectionError("");
      setOnlineUsers((previous) =>
        new Map(previous).set(data.conversationId, new Set(data.onlineUserIds))
      );
    });
    client.on("user_online", (data: { userId: string; conversationId: string }) => {
      setOnlineUsers((previous) => {
        const updated = new Map(previous);
        const users = new Set(updated.get(data.conversationId) ?? []);
        users.add(data.userId);
        updated.set(data.conversationId, users);
        return updated;
      });
    });
    client.on("user_offline", (data: { userId: string; conversationId: string }) => {
      setOnlineUsers((previous) => {
        const updated = new Map(previous);
        const users = new Set(updated.get(data.conversationId) ?? []);
        users.delete(data.userId);
        updated.set(data.conversationId, users);
        return updated;
      });
    });
    client.on("user_left", (data: { userId: string; conversationId: string }) => {
      setTypingUsers((previous) => {
        const updated = new Map(previous);
        const users = (updated.get(data.conversationId) ?? [])
          .filter((typingUser) => typingUser.userId !== data.userId);
        updated.set(data.conversationId, users);
        return updated;
      });
    });

    client.on("user_typing", (data: TypingUser) => {
      setTypingUsers((prev) => {
        const conversationTyping = prev.get(data.conversationId) || [];
        const filtered = conversationTyping.filter((t) => t.userId !== data.userId);
        if (data.isTyping) {
          return new Map(prev).set(data.conversationId, [...filtered, data]);
        }
        return new Map(prev).set(data.conversationId, filtered);
      });
    });

    return () => {
      socketService.disconnect();
      setIsConnected(false);
      setTypingUsers(new Map());
      setOnlineUsers(new Map());
    };
  }, [profileId, hasActiveConversations]);

  const sendMessage = useCallback(async (conversationId: string, content: string) => {
    const message = socketService.isConnected()
      ? await socketService.sendMessage(conversationId, content)
      : await sendMessageHttp(conversationId, content).then((saved) => ({
          id: saved.id,
          conversationId: saved.conversationId,
          senderId: saved.senderId,
          senderName: saved.sender.name,
          content: saved.content,
          createdAt: saved.createdAt,
        }));
    setMessages((prev) => {
      const conversationMessages = prev.get(conversationId) || [];
      if (conversationMessages.some((existing) => existing.id === message.id)) {
        return prev;
      }
      return new Map(prev).set(conversationId, [...conversationMessages, message]
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()));
    });
  }, []);

  const joinConversation = useCallback((conversationId: string) => {
    activeConversations.current.add(conversationId);
    setHasActiveConversations(true);
    try {
      socketService.joinConversation(conversationId);
    } catch (error) {
      console.error("Failed to join conversation:", error);
    }
  }, []);

  const leaveConversation = useCallback((conversationId: string) => {
    activeConversations.current.delete(conversationId);
    setHasActiveConversations(activeConversations.current.size > 0);
    try {
      socketService.leaveConversation(conversationId);
    } catch (error) {
      console.error("Failed to leave conversation:", error);
    }
  }, []);

  const isTyping = useCallback((conversationId: string, typing: boolean) => {
    try {
      socketService.sendTypingIndicator(conversationId, typing);
    } catch (error) {
      console.error("Failed to send typing indicator:", error);
    }
  }, []);

  const addMessage = useCallback((conversationId: string, message: Message) => {
    setMessages((prev) => {
      const conversationMessages = prev.get(conversationId) || [];
      if (conversationMessages.some((existing) => existing.id === message.id)) {
        return prev;
      }
      return new Map(prev).set(conversationId, [...conversationMessages, message]
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()));
    });
  }, []);

  return (
    <MessageContext.Provider
      value={{
        messages,
        typingUsers,
        onlineUsers,
        isConnected,
        connectionGeneration,
        connectionError,
        sendMessage,
        joinConversation,
        leaveConversation,
        isTyping,
        addMessage,
      }}
    >
      {children}
    </MessageContext.Provider>
  );
};
