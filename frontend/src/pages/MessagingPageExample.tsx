import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import MessagingComponent from "../components/MessagingComponent";
import { useAuth } from "../context/authContextState";
import { useMessages } from "../context/messageContextState";
import { api } from "../services/api";
import { respondToMessageRequest, sendFirstMessage } from "../services/chat.service";
import "../components/messaging/ChatLauncher.css";

interface Conversation {
  id: string;
  status?: "PENDING" | "ACCEPTED";
  requestedById?: string | null;
  participants: Array<{ id: string; name: string; email: string }>;
  messages: Array<{
    sender: { name: string };
    content: string;
  }>;
}

/**
 * SAMPLE: MessagingPage - Shows how to integrate the messaging system
 * This demonstrates:
 * 1. Loading conversations from API
 * 2. Creating new conversations with trainers/users
 * 3. Using the MessagingComponent
 */
export const MessagingPageExample: React.FC = () => {
  const { user } = useAuth();
  const { joinConversation } = useMessages();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load conversations on component mount
  useEffect(() => {
    loadConversations();
  }, [user?.id]);

  const loadConversations = async () => {
    try {
      setIsLoading(true);
      setError(null);

      // Get all conversations for current user
      const response = await api<Conversation[]>("/messages/conversations");
      setConversations(response);

      // If there are conversations, select the first one
      if (response.length > 0) {
        setSelectedConversationId(response[0].id);
      }
    } catch (err) {
      setError("Failed to load conversations");
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectConversation = (conversationId: string) => {
    setSelectedConversationId(conversationId);
    joinConversation(conversationId);
  };

  if (!user) {
    return <div>Please log in to access messaging</div>;
  }

  const selectedConversation = conversations.find(
    (c) => c.id === selectedConversationId
  );

  const otherParticipant = selectedConversation?.participants.find(
    (p) => p.id !== user.id
  );

  return (
    <div className="messaging-page">
      <div className="conversations-sidebar">
        <h2>Conversations</h2>
        {isLoading && <p>Loading conversations...</p>}
        {error && <p className="error">{error}</p>}

        <div className="conversations-list">
          {conversations.map((conversation) => {
            const otherUser = conversation.participants.find(
              (p) => p.id !== user.id
            );
            const lastMessage = conversation.messages[0];

            return (
              <div
                key={conversation.id}
                className={`conversation-item ${
                  selectedConversationId === conversation.id ? "active" : ""
                }`}
                onClick={() => handleSelectConversation(conversation.id)}
              >
                <div className="conversation-name">{otherUser?.name}</div>
                <div className="conversation-preview">
                  {lastMessage
                    ? `${lastMessage.sender.name}: ${lastMessage.content.substring(
                        0,
                        30
                      )}...`
                    : "No messages yet"}
                </div>
              </div>
            );
          })}
        </div>

        <button
          className="new-conversation-btn"
          onClick={() => {
            // This would open a dialog to select a trainer/user
            // For now, this is a placeholder
            alert("Select a trainer or user to start a conversation");
          }}
        >
          + New Conversation
        </button>
      </div>

      <div className="messaging-area">
        {selectedConversation && otherParticipant ? (
          <MessagingComponent
            conversationId={selectedConversationId!}
            otherUserId={otherParticipant.id}
            otherUserName={otherParticipant.name}
          />
        ) : (
          <div className="no-conversation-selected">
            <p>Select a conversation or start a new one</p>
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * SAMPLE: TrainerUserMessaging - Example for trainer-user specific messaging
 * Shows how to start messaging with a specific trainer or user
 */
export const TrainerUserMessagingExample: React.FC<{
  otherUserId: string;
  otherUserName: string;
  onConversationStarted?: (conversationId: string) => void;
}> = ({ otherUserId, otherUserName, onConversationStarted }) => {
  const { user } = useAuth();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversationStatus, setConversationStatus] = useState<"PENDING" | "ACCEPTED">("ACCEPTED");
  const [requestedById, setRequestedById] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsIntro, setNeedsIntro] = useState(false);
  const [introMessage, setIntroMessage] = useState("");
  const [isSendingIntro, setIsSendingIntro] = useState(false);
  const [introError, setIntroError] = useState("");
  const [isAccepting, setIsAccepting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const getConversation = async () => {
      try {
        const response = await api<Conversation>(
          `/messages/conversations/${otherUserId}`
        );
        if (!cancelled) {
          setConversationId(response.id);
          setConversationStatus(response.status ?? "ACCEPTED");
          setRequestedById(response.requestedById ?? null);
        }
      } catch (requestError) {
        const message = requestError instanceof Error ? requestError.message : "";
        if (message === "Send a message to start a request with this person.") {
          if (!cancelled) setNeedsIntro(true);
        } else {
          console.error("Failed to get conversation:", requestError);
          if (!cancelled) setError(message || "Unable to open this conversation.");
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    setConversationId(null);
    setConversationStatus("ACCEPTED");
    setRequestedById(null);
    setIsLoading(true);
    setError(null);
    setNeedsIntro(false);
    setIntroMessage("");
    setIntroError("");
    void getConversation();
    return () => {
      cancelled = true;
    };
  }, [otherUserId]);

  useEffect(() => {
    if (!conversationId || conversationStatus !== "PENDING") return;
    let active = true;
    const refreshStatus = async () => {
      try {
        const conversation = await api<Conversation>(`/messages/conversations/${otherUserId}`);
        if (active && conversation.status) setConversationStatus(conversation.status);
      } catch {
        // Keep the pending state and let the next refresh retry.
      }
    };
    const timer = window.setInterval(() => void refreshStatus(), 8_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [conversationId, conversationStatus, otherUserId]);

  const handleSendIntro = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = introMessage.trim();
    if (!content || isSendingIntro) return;
    try {
      setIsSendingIntro(true);
      setIntroError("");
      const conversation = await sendFirstMessage(otherUserId, content);
      setConversationId(conversation.id);
      setConversationStatus(conversation.status);
      setRequestedById(conversation.requestedById);
      setNeedsIntro(false);
      onConversationStarted?.(conversation.id);
    } catch (sendError) {
      setIntroError(sendError instanceof Error ? sendError.message : "Message was not sent.");
    } finally {
      setIsSendingIntro(false);
    }
  };

  const handleAcceptRequest = async () => {
    if (!conversationId || isAccepting) return;
    try {
      setIsAccepting(true);
      setIntroError("");
      await respondToMessageRequest(conversationId, "ACCEPT");
      setConversationStatus("ACCEPTED");
      onConversationStarted?.(conversationId);
    } catch (requestError) {
      setIntroError(requestError instanceof Error ? requestError.message : "Could not accept request.");
    } finally {
      setIsAccepting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="chat-launcher__state" role="status">
        Opening your conversation…
      </div>
    );
  }

  if (!conversationId) {
    if (needsIntro) {
      return (
        <form className="chat-launcher__intro" onSubmit={handleSendIntro}>
          <div>
            <strong>Send a message request</strong>
            <p>They will see your message in Requests. You can continue chatting after they accept.</p>
          </div>
          <textarea
            aria-label={`Message ${otherUserName}`}
            value={introMessage}
            onChange={(event) => setIntroMessage(event.target.value)}
            maxLength={2000}
            placeholder={`Write a message to ${otherUserName}…`}
            autoFocus
          />
          {introError && <p className="chat-launcher__intro-error" role="alert">{introError}</p>}
          <button type="submit" disabled={!introMessage.trim() || isSendingIntro}>
            {isSendingIntro ? "Sending…" : "Send request"}
          </button>
        </form>
      );
    }
    return (
      <div className="chat-launcher__state chat-launcher__state--error" role="alert">
        {error || "Unable to open this conversation."}
      </div>
    );
  }

  return (<div className="chat-launcher__conversation">
    {conversationStatus === "PENDING" && requestedById !== user?.id && (
      <div className="chat-launcher__request-actions">
        <span>Accept this message request to reply.</span>
        <div>
          <Link to={user?.role === "TRAINER" ? "/trainer/inbox" : "/user/inbox"}>Inbox</Link>
          <button type="button" onClick={() => void handleAcceptRequest()} disabled={isAccepting}>
            {isAccepting ? "Accepting…" : "Accept"}
          </button>
        </div>
      </div>
    )}
    {introError && <p className="chat-launcher__intro-error" role="alert">{introError}</p>}
    <MessagingComponent
      key={`${conversationId}:${conversationStatus}`}
      conversationId={conversationId}
      otherUserId={otherUserId}
      otherUserName={otherUserName}
      showHeader={false}
      conversationStatus={conversationStatus}
      requestedById={requestedById}
    />
  </div>);
};

export default MessagingPageExample;
