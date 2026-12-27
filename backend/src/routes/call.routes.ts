import { Router } from "express";
import { listCalls, scheduleCall } from "../controllers/call.controller";
import { authMiddleware } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { scheduleCallSchema } from "../validators/call.schema";

const router = Router();

router.get("/:otherUserId", authMiddleware, listCalls);
router.post("/:otherUserId", authMiddleware, validate(scheduleCallSchema), scheduleCall);

export default router;
