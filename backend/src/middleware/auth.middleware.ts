import { Response, NextFunction } from "express";
import { AuthRequest } from "../types/auth.types";
import { authenticateRequest } from "../services/auth.service";

export const authMiddleware = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) {
    res.status(401).json({ message: "Sign in to continue." });
    return;
  }

  try {
    const { user } = await authenticateRequest(token, req.get("X-Profile-Id"));
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};
