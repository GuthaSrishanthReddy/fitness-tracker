import React, { useState, useRef, useEffect } from "react";
import { useConversationMessages, useMessageSender } from "../hooks/useMessaging";
import { useAuth } from "../context/authContextState";
import { useMessages } from "../context/messageContextState";
import { fetchMessages } from "../services/chat.service";
import "./MessagingComponent.css";

interface MessagingComponentProps {
  conversationId: string;
  otherUserId?: string;
  otherUserName: string;
  showHeader?: boolean;
  conversationStatus?: "PENDING" | "ACCEPTED";
  requestedById?: string | null;
}

export const MessagingComponent: React.FC<MessagingComponentProps> = ({
  conversationId,
  otherUserId,
  otherUserName,
  showHeader = true,
  conversationStatus = "ACCEPTED",
  requestedById = null,
}) => {
  const { user } = useAuth();
  const {
    addMessage,
    onlineUsers,
    isConnected,
    connectionGeneration,
    connectionError,
  } = useMessages();
  const { messages, isAnyoneTyping, getTypingUserNames } =
    useConversationMessages(conversationId);
  const { sendMessage, setTyping, isLoading, sendError } =
    useMessageSender(conversationId);

  const [inputValue, setInputValue] = useState("");
  const [senderNames] = useState<Map<string, string>>(new Map());
  const [historyError, setHistoryError] = useState<{
    conversationId: string;
    message: string;
  } | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyAttempt, setHistoryAttempt] = useState(0);
  const shouldScrollToLatest = useRef(true);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    const loadHistory = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const history = await fetchMessages(conversationId);
        if (cancelled) return;
        setHistoryError(null);

        history.forEach((message) => {
          addMessage(conversationId, {
            id: message.id,
            conversationId: message.conversationId,
            senderId: message.senderId,
            senderName: message.sender.name,
            content: message.content,
            createdAt:
              typeof message.createdAt === "string"
                ? message.createdAt
                : new Date(message.createdAt).toISOString(),
          });
        });
      } catch (error) {
        if (!cancelled) {
          setHistoryError({
            conversationId,
            message: error instanceof Error
              ? error.message
              : "Could not load message history.",
          });
        }
      } finally {
        inFlight = false;
        if (!cancelled) setHistoryLoading(false);
      }
    };

    setHistoryLoading(true);
    void loadHistory();
    // When live updates are unavailable, refresh history while the chat is visible.
    const interval = !isConnected ? window.setInterval(() => {
      if (document.visibilityState === "visible") void loadHistory();
    }, 15_000) : null;
    return () => {
      cancelled = true;
      if (interval !== null) window.clearInterval(interval);
    };
  }, [conversationId, connectionGeneration, addMessage, isConnected, historyAttempt]);

  useEffect(() => {
    setHistoryError(null);
    setInputValue("");
    shouldScrollToLatest.current = true;
  }, [conversationId]);

  // Stay at the latest message without pulling someone away from older history.
  useEffect(() => {
    if (shouldScrollToLatest.current && messagesContainerRef.current) {
      const element = messagesContainerRef.current;
      element.scrollTop = element.scrollHeight;
    }
  }, [messages]);

  // Build sender names map as messages arrive
  useEffect(() => {
    messages.forEach((msg) => {
      senderNames.set(msg.senderId, msg.senderName);
    });
  }, [messages, senderNames]);

  const handleSendMessage = async () => {
    if (inputValue.trim()) {
      const sent = await sendMessage(inputValue);
      if (sent) {
        shouldScrollToLatest.current = true;
        setInputValue("");
        setTyping(false);
      }
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputValue(e.target.value);
    setTyping(Boolean(e.target.value.trim()));
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const typingUserNames = getTypingUserNames(senderNames);
  const isPendingRequest = conversationStatus === "PENDING";
  const isRequestSender = requestedById === user?.id;
  const canSend = !isPendingRequest;
  const isOtherUserOnline = Boolean(
    otherUserId && onlineUsers.get(conversationId)?.has(otherUserId)
  );
  const connectionStatus = conversationStatus === "PENDING"
    ? "Message request"
    : !isConnected
    ? "Live updates reconnecting. You can still send messages."
    : isOtherUserOnline
      ? "Online"
      : "Offline";

  return (
    <div className="messaging-container">
      {showHeader && (
        <div className="messaging-header">
          <h2>{otherUserName}</h2>
          <div className="online-status">
            <span
              className={`online-status__indicator ${isOtherUserOnline ? "online-status__indicator--online" : ""}`}
              aria-live="polite"
            >
              {connectionStatus}
            </span>
          </div>
        </div>
      )}

      {!showHeader && (
        <p
          className="messaging-presence"
          role="status"
          aria-live="polite"
        >
          {connectionStatus}
        </p>
      )}

      {isPendingRequest && (
        <p className="messaging-request-note" role="status">
          {isRequestSender
            ? "Message request sent. You can send another message after they accept."
            : "This is a message request. Accept it in your inbox before replying."}
        </p>
      )}

      {showHeader && connectionError && (
        <p
          className="messaging-connection-error"
          role={isConnected ? "alert" : "status"}
        >
          {connectionError}
        </p>
      )}

      <div
        className="messages-container"
        ref={messagesContainerRef}
        onScroll={() => {
          const element = messagesContainerRef.current;
          if (element) shouldScrollToLatest.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
        }}
        role="log"
        aria-label={`Messages with ${otherUserName}`}
        aria-live="polite"
      >
        {historyError?.conversationId === conversationId && (
          <div className="messaging-history-error" role="alert">
            <span>{historyError.message}</span>
            <button type="button" onClick={() => setHistoryAttempt((attempt) => attempt + 1)}>Try again</button>
          </div>
        )}
        {historyLoading && messages.length === 0 ? (
          <div className="no-messages" role="status"><p>Loading messages…</p></div>
        ) : messages.length === 0 && !historyError ? (
          <div className="no-messages">
            <p>No messages yet. Start a conversation!</p>
          </div>
        ) : (
          messages.map((message) => (
            <div
              key={message.id}
              className={`message ${
                message.senderId === user?.id ? "sent" : "received"
              }`}
            >
              <div className="message-content">
                <div className="message-sender">{message.senderName}</div>
                <div className="message-text">{message.content}</div>
                <div className="message-time">
                  {new Date(message.createdAt).toLocaleTimeString()}
                </div>
              </div>
            </div>
          ))
        )}

        {isAnyoneTyping() && (
          <div className="typing-indicator">
            <div className="typing-text">
              {typingUserNames.length > 0
                ? `${typingUserNames.join(", ")} is typing...`
                : "Someone is typing..."}
            </div>
            <div className="typing-dots">
              <span></span>
              <span></span>
              <span></span>
            </div>
          </div>
        )}
      </div>

      <div className="messaging-input">
        <input
          aria-label={`Message ${otherUserName}`}
          type="text"
          value={inputValue}
          onChange={handleInputChange}
          onKeyDown={handleKeyPress}
          placeholder="Type a message..."
          maxLength={2000}
          disabled={isLoading || !canSend}
          className="message-input-field"
        />
        <button
          type="button"
          onClick={handleSendMessage}
          disabled={isLoading || !inputValue.trim() || !canSend}
          className="send-button"
        >
          {isLoading ? "Sending..." : "Send"}
        </button>
      </div>
      {sendError && (
        <p className="messaging-send-error" role="alert">
          {sendError}
        </p>
      )}
    </div>
  );
};

export default MessagingComponent;
