import { Request, Response, NextFunction } from "express";
import { authService } from "../services/auth.service";

export const firebaseSession = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const result = await authService.firebaseSession(req.body);
    res.set("Cache-Control", "no-store").json(result);
  } catch (error) {
    next(error);
  }
};
