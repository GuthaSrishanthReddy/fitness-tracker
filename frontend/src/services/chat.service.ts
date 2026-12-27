import { api } from "./api";

export interface ConversationMessage {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  createdAt: string;
  sender: {
    id: string;
    name: string;
    email: string;
  };
}

export const fetchMessages = (conversationId: string) =>
  api<ConversationMessage[]>(`/messages/${conversationId}`);

export const sendMessage = (conversationId: string, content: string) =>
  api<void>(`/messages/${conversationId}`, {
    method: "POST",
    body: JSON.stringify({ content }),
  });
