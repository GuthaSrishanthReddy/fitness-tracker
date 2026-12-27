import { z } from "zod";

export const firebaseAuthSchema = z.object({
  idToken: z.string().min(1).max(10_000),
  name: z.string().trim().min(2).max(100).optional(),
  role: z.enum(["USER", "TRAINER"]).optional(),
});
