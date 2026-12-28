import { Response, NextFunction } from "express";
import { messageService } from "../services/message.service";
import { AuthRequest } from "../types/auth.types";
import { publishConversationMessage } from "../services/realtimePublisher.service";

/**
 * Get all messages in a conversation
 */
export const getMessages = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const { conversationId } = req.params;
    const userId = req.user.id;

    const messages = await messageService.getMessages(conversationId, userId);

    res.json(messages);
  } catch (error) {
    next(error);
  }
};

/**
 * Send a message in a conversation
 */
export const sendMessage = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const { conversationId } = req.params;
    const userId = req.user.id;

    const message = await messageService.sendMessage(
      conversationId,
      userId,
      req.body
    );

    try {
      await publishConversationMessage(conversationId, {
        id: message.id,
        conversationId: message.conversationId,
        senderId: message.senderId,
        senderName: message.sender.name,
        content: message.content,
        createdAt: message.createdAt,
      });
    } catch (error) {
      console.error("Message was saved but could not be broadcast to chat clients:", error);
    }

    res.status(201).json(message);
  } catch (error) {
    next(error);
  }
};

/**
 * Get or create a conversation between trainer and user
 */
export const getOrCreateTrainerConversation = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const { otherUserId } = req.params;
    const userId = req.user.id;

    const conversation =
      await messageService.getOrCreateTrainerUserConversation(
        userId,
        otherUserId
      );

    res.json(conversation);
  } catch (error) {
    next(error);
  }
};

export const startConversationWithMessage = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) return res.status(401).json({ message: "Unauthorized" });
    const { conversation, message } = await messageService.createMessageRequest(
      req.user.id,
      req.params.otherUserId,
      req.body.content
    );
    if (message) {
      try {
        await publishConversationMessage(conversation.id, {
          id: message.id,
          conversationId: message.conversationId,
          senderId: message.senderId,
          senderName: message.sender.name,
          content: message.content,
          createdAt: message.createdAt,
        });
      } catch (error) {
        console.error("Initial message was saved but could not be broadcast:", error);
      }
    }
    res.status(201).json(conversation);
  } catch (error) {
    next(error);
  }
};

/**
 * Get all conversations for current user
 */
export const getUserConversations = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const userId = req.user.id;
    const conversations = await messageService.getUserConversations(userId);

    res.json(conversations);
  } catch (error) {
    next(error);
  }
};

export const searchPeople = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) return res.status(401).json({ message: "Unauthorized" });
    const query = typeof req.query.q === "string" ? req.query.q : "";
    res.json(await messageService.searchPeople(req.user.id, query));
  } catch (error) {
    next(error);
  }
};

export const respondToMessageRequest = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) return res.status(401).json({ message: "Unauthorized" });
    const action = req.body?.action;
    if (action !== "ACCEPT" && action !== "DELETE") {
      return res.status(400).json({ message: "Action must be ACCEPT or DELETE" });
    }
    res.json(await messageService.respondToMessageRequest(req.user.id, req.params.conversationId, action));
  } catch (error) {
    next(error);
  }
};

/**
 * Delete a conversation
 */
export const deleteConversation = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const { conversationId } = req.params;
    const userId = req.user.id;

    await messageService.deleteConversation(conversationId, userId);

    res.json({ message: "Conversation deleted successfully" });
  } catch (error) {
    next(error);
  }
};
