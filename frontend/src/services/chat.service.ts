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

export type ConversationCategory = "MY_TRAINER" | "MY_CLIENTS" | "OTHERS";
export type ConversationStatus = "PENDING" | "ACCEPTED";

export interface ConversationSummary {
  id: string;
  createdAt: string;
  status: ConversationStatus;
  requestedById: string | null;
  category: ConversationCategory;
  requestDirection: "INCOMING" | "OUTGOING" | null;
  participants: Array<{ id: string; name: string; email: string; role: "USER" | "TRAINER" }>;
  messages: Array<{ id: string; content: string; createdAt: string; sender: { id: string; name: string } }>;
}

export interface MessagePerson {
  id: string;
  name: string;
  role: "USER" | "TRAINER";
}

export const fetchMessages = (conversationId: string) =>
  api<ConversationMessage[]>(`/messages/${conversationId}`);

export const sendMessage = (conversationId: string, content: string) =>
  api<ConversationMessage>(`/messages/${conversationId}`, {
    method: "POST",
    body: JSON.stringify({ content }),
  });

export const fetchConversations = () =>
  api<ConversationSummary[]>("/messages/conversations");

export const searchMessagePeople = (query: string) =>
  api<MessagePerson[]>(`/messages/people?q=${encodeURIComponent(query)}`);

export const sendFirstMessage = (otherUserId: string, content: string) =>
  api<Pick<ConversationSummary, "id" | "status" | "requestedById" | "participants">>(
    `/messages/conversations/${otherUserId}`,
    { method: "POST", body: JSON.stringify({ content }) }
  );

export const respondToMessageRequest = (
  conversationId: string,
  action: "ACCEPT" | "DELETE"
) =>
  api(`/messages/conversations/${conversationId}/request`, {
    method: "PATCH",
    body: JSON.stringify({ action }),
  });
