import { z } from "zod";

export const scheduleCallSchema = z.object({
  startsAt: z.string().datetime(),
  timeZone: z.string().min(1).max(100),
});
