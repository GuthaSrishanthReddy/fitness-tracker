import { z } from "zod";
import { WEEK_DAYS } from "../utils/constants";

export const planSchema = z.object({
  goal: z.enum(["FAT_LOSS", "MUSCLE_GAIN", "MAINTENANCE"]),
  calories: z.number().min(800).max(6000),

  protein: z.number().min(0).max(400),
  carbs: z.number().min(0).max(800),
  fats: z.number().min(0).max(300),

  workoutPlan: z.string().min(10),
  meditationPlan: z.string().optional(),
  supplementPlan: z.string().optional()
});

// Only newly generated sessions use this contract. Saved plans may use older formats.
const trainingSession = z.object({
  day: z.enum(WEEK_DAYS),
  focus: z.string().trim().min(1).refine(value => !/^rest( day)?$/i.test(value)),
  workouts: z.array(z.object({
    workoutName: z.string().trim().min(1),
    setsReps: z.string().trim().regex(/[1-9]/).refine(value => !/^0\s*[x×]/i.test(value)),
    notes: z.string().trim().min(1),
  })).min(1).max(8),
});

export const generatedSessionsSchema = (days: number) =>
  z.array(trainingSession).length(days).refine(
    sessions => new Set(sessions.map(session => session.day)).size === days,
    "Each session needs a different weekday."
  );

// The two cardio formats keep the dose readable in the existing Sets x Reps column.
function blockSeconds(dose: string) {
  const interval = dose.match(/^(\d+)\s*[x×]\s*\(\s*(\d+)\s*sec\s*\+\s*(\d+)\s*sec\s*\)$/i);
  if (interval) return Number(interval[1]) * (Number(interval[2]) + Number(interval[3]));
  const timed = dose.match(/^(?:(\d+)\s*[x×]\s*)?(?:\d+\s*[-–]\s*)?(\d+)\s*(min(?:ute)?s?|sec(?:ond)?s?)$/i);
  if (!timed) return 0;
  return Number(timed[1] ?? 1) * Number(timed[2]) * (/^min/i.test(timed[3]) ? 60 : 1);
}

export function timingIssue(
  sessions: z.infer<typeof trainingSession>[],
  minutes: number,
  endurance: boolean
): string | undefined {
  for (const session of sessions) {
    let seconds = 0;
    for (const { setsReps, notes } of session.workouts) {
      const duration = blockSeconds(setsReps);
      if (endurance && !duration) return 'Use only "5 min" or "5 x (60 sec + 60 sec)" style doses. Adapt the numbers.';
      seconds += duration;
      if (endurance) continue;
      // The exact lifting tempo is unknown. Count at least the prescribed breaks and holds.
      const rest = notes.match(/\b(?:rest|recover)\s*(?:for\s+)?(\d+)\s*(min|sec|s\b)/i);
      if (rest) {
        const pause = Number(rest[1]) * (rest[2].toLowerCase() === "min" ? 60 : 1);
        if (pause > 300) return "Check rest units. Give short breaks in seconds.";
        const sets = Number(setsReps.match(/^(\d+)\s*[x×]/i)?.[1] ?? 1);
        seconds += Math.max(0, sets - 1) * pause;
      }
    }
    if (seconds > minutes * 60) {
      return `${session.day} requires at least ${seconds} seconds. Use at most ${minutes * 60} including all recoveries.`;
    }
  }
}
