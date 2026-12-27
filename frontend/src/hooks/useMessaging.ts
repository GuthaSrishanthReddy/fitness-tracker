import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useMessages } from "../context/messageContextState";

export const useConversationMessages = (conversationId: string) => {
  const { messages: allMessages, typingUsers: allTypingUsers, joinConversation, leaveConversation } = useMessages();

  // Join conversation on mount
  useEffect(() => {
    joinConversation(conversationId);

    return () => {
      leaveConversation(conversationId);
    };
  }, [conversationId, joinConversation, leaveConversation]);

  const conversationMessages = allMessages.get(conversationId) || [];
  const typingUsers = useMemo(
    () => allTypingUsers.get(conversationId) ?? [],
    [allTypingUsers, conversationId]
  );

  const isAnyoneTyping = useCallback(() => {
    return typingUsers.length > 0;
  }, [typingUsers]);

  const getTypingUserNames = useCallback((senderNames: Map<string, string>): string[] => {
    return typingUsers.map((user) => senderNames.get(user.userId) || "Someone").filter((name) => name !== "You");
  }, [typingUsers]);

  return {
    messages: conversationMessages,
    typingUsers,
    isAnyoneTyping,
    getTypingUserNames,
  };
};

export const useMessageSender = (conversationId: string) => {
  const { sendMessage, isTyping } = useMessages();
  const [isLoading, setIsLoading] = useState(false);
  const [sendError, setSendError] = useState("");
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
  }, [conversationId]);

  const handleSendMessage = useCallback(
    async (content: string) => {
      if (!content.trim()) {
        return false;
      }

      setIsLoading(true);
      setSendError("");
      try {
        await sendMessage(conversationId, content);
        isTyping(conversationId, false);
        return true;
      } catch (error) {
        setSendError(
          error instanceof Error ? error.message : "Message was not sent."
        );
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [conversationId, sendMessage, isTyping]
  );

  const handleTyping = useCallback(
    (isUserTyping: boolean) => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }

      isTyping(conversationId, isUserTyping);

      if (isUserTyping) {
        typingTimeoutRef.current = setTimeout(() => {
          isTyping(conversationId, false);
        }, 3000); // Stop typing indicator after 3 seconds of inactivity
      }
    },
    [conversationId, isTyping]
  );

  return {
    sendMessage: handleSendMessage,
    setTyping: handleTyping,
    isLoading,
    sendError,
  };
};
