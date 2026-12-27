import { createContext, useContext } from "react";
import type { RealtimeMessage } from "../services/socket.service";

export type Message = RealtimeMessage;

export interface TypingUser {
  userId: string;
  conversationId: string;
  isTyping: boolean;
}

export interface MessageContextType {
  messages: Map<string, Message[]>;
  typingUsers: Map<string, TypingUser[]>;
  onlineUsers: Map<string, Set<string>>;
  isConnected: boolean;
  connectionGeneration: number;
  connectionError: string;
  sendMessage: (conversationId: string, content: string) => Promise<void>;
  joinConversation: (conversationId: string) => void;
  leaveConversation: (conversationId: string) => void;
  isTyping: (conversationId: string, isTyping: boolean) => void;
  addMessage: (conversationId: string, message: Message) => void;
}

export const MessageContext = createContext<MessageContextType | undefined>(undefined);

export const useMessages = (): MessageContextType => {
  const context = useContext(MessageContext);
  if (!context) {
    throw new Error("useMessages must be used within a MessageProvider");
  }
  return context;
};
