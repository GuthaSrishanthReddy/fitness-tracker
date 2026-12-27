import { NextFunction, Response } from "express";
import { AuthRequest } from "../types/auth.types";
import { callService } from "../services/call.service";

export const listCalls = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const calls = await callService.listCalls(
      req.user.id,
      req.params.otherUserId
    );
    res.json(calls);
  } catch (error) {
    next(error);
  }
};

export const scheduleCall = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const call = await callService.scheduleCall(
      req.user.id,
      req.params.otherUserId,
      req.body
    );
    res.status(201).json(call);
  } catch (error) {
    next(error);
  }
};
