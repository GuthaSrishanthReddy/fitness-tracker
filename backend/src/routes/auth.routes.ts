import { Router } from "express";

import { firebaseSession } from "../controllers/auth.controller";
import { googleProviderEnabled } from "../services/firebaseAuth.service";
import { validate } from "../middleware/validate.middleware";
import { firebaseAuthSchema } from "../validators/auth.schema";

const router = Router();

router.get("/providers/google", async (_req, res) => {
  const enabled = await googleProviderEnabled();
  res.set("Cache-Control", "no-store").json({ enabled });
});

router.post("/firebase", validate(firebaseAuthSchema), firebaseSession);

export default router;
