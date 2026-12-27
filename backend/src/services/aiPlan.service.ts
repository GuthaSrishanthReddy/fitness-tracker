import { FinishReason, GoogleGenerativeAIAbortError, SchemaType, type ResponseSchema } from "@google/generative-ai";
import type { ActivityType } from "@prisma/client";
import crypto from "crypto";
import { prisma } from "../config/db";
import { isEnduranceActivity, workoutPlanPrompt } from "../docs/prompts/workoutPlan.prompt";
import { WEEK_DAYS } from "../utils/constants";
import { generatedSessionsSchema, timingIssue } from "../validators/plan.schema";
import { createEmbedding } from "./embedding.service";
import { model } from "./model.service";
import { embeddingStoreService } from "./embeddingStore.service";
import type { WeekDay, PlanItem, PlanGenerationResult, PlanParseDiagnostics, ParsedWorkout, ParsedPlanItem, PlanWorkout } from "../types/plan.types";

// ── Error helpers ─────────────────────────────────────────────────────────────

const getRawErrorMsg = (error: unknown): string =>
  error != null && typeof error === "object" && "message" in error
    ? String((error as any).message)
    : "";

const errorMsg = (error: unknown) => getRawErrorMsg(error).toLowerCase();

const isTokenLimitError = (error: unknown): boolean => {
  const msg = errorMsg(error);
  return msg.includes("token") && (
    msg.includes("limit") || msg.includes("exceed") ||
    msg.includes("too many") || msg.includes("context")
  );
};

const isRateLimitError = (error: unknown): boolean => {
  const msg = errorMsg(error);
  return msg.includes("rate limit") || msg.includes("quota") ||
    msg.includes("too many requests") || msg.includes("429");
};

const isTimeoutError = (error: unknown): boolean => {
  const msg = errorMsg(error);
  return error instanceof GoogleGenerativeAIAbortError || msg.includes("timed out") || msg.includes("timeout");
};

// ── Text helpers ──────────────────────────────────────────────────────────────

const normalizePlanText = (text: string) =>
  text
    .replace(/[â€œâ€]/g, "\"")
    .replace(/[â€˜â€™]/g, "'")
    .replace(/^\s*json\s*/i, "")
    .trim();

const extractPlanJson = (text: string) => {
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const unfenced = fenceMatch ? fenceMatch[1] : text;
  const cleaned = normalizePlanText(
    unfenced.replace(/^```(?:json)?/i, "").replace(/```$/i, "")
  );
  const firstArray = cleaned.indexOf("[");
  const firstObj = cleaned.indexOf("{");
  const start =
    firstArray === -1 ? firstObj :
    firstObj === -1 ? firstArray :
    Math.min(firstArray, firstObj);
  if (start === -1) return cleaned;
  const lastArray = cleaned.lastIndexOf("]");
  const lastObj = cleaned.lastIndexOf("}");
  const end =
    lastArray === -1 ? lastObj :
    lastObj === -1 ? lastArray :
    Math.max(lastArray, lastObj);
  return end >= start ? cleaned.slice(start, end + 1).trim() : cleaned.slice(start).trim();
};

const closeUnbalancedJson = (text: string) => {
  let repaired = text.trim();
  const openCurly = (repaired.match(/\{/g) || []).length;
  const closeCurly = (repaired.match(/\}/g) || []).length;
  const openSquare = (repaired.match(/\[/g) || []).length;
  const closeSquare = (repaired.match(/\]/g) || []).length;
  if (closeCurly < openCurly) repaired += "}".repeat(openCurly - closeCurly);
  if (closeSquare < openSquare) repaired += "]".repeat(openSquare - closeSquare);
  return repaired;
};

// ── Plan data helpers ─────────────────────────────────────────────────────────

const normalizeDay = (value: unknown, index: number): WeekDay => {
  const fallback = WEEK_DAYS[index % WEEK_DAYS.length];
  if (typeof value !== "string") return fallback;
  const cleaned = value.trim().toLowerCase();
  return WEEK_DAYS.find((d) => d.toLowerCase() === cleaned) ?? fallback;
};

const toPlanWorkout = (input: ParsedWorkout): PlanWorkout | null => {
  const workoutName = String(
    input.workoutName ?? input.workout ?? input.name ?? input.exercise ?? input.title ?? ""
  ).trim();
  if (!workoutName) return null;
  const setsReps = String(
    input.setsReps ??
      (input.sets && input.reps ? `${input.sets} x ${input.reps}` : input.sets ?? input.reps ?? "")
  ).trim();
  return { workoutName, setsReps, notes: String(input.notes ?? "").trim() };
};

const toParsedWorkout = (input: ParsedWorkout | string): ParsedWorkout | null => {
  if (typeof input === "string") {
    const text = input.trim();
    if (!text) return null;
    const matched = text.match(
      /^(.*?)\s*(?:-|:|,)\s*(\d+(?:-\d+)?)\s*(?:x|sets?)\s*(\d+(?:-\d+)?(?:\s*each leg)?)?$/i
    );
    return matched
      ? { name: matched[1].trim(), sets: matched[2].trim(), reps: matched[3]?.trim() ?? "" }
      : { name: text };
  }
  return input;
};

const unwrapParsedPlanItems = (input: unknown): ParsedPlanItem[] => {
  if (Array.isArray(input)) return input as ParsedPlanItem[];
  if (!input || typeof input !== "object") return [];
  const candidate = input as Record<string, unknown>;
  if (Array.isArray(candidate.days)) return candidate.days as ParsedPlanItem[];
  if (Array.isArray(candidate.plan)) return candidate.plan as ParsedPlanItem[];
  if (Array.isArray(candidate.schedule)) return candidate.schedule as ParsedPlanItem[];
  return [candidate as ParsedPlanItem];
};

const normalizeParsedItems = (planItems: ParsedPlanItem[]): PlanItem[] => {
  const grouped = new Map<WeekDay, { focus: string; workouts: PlanWorkout[] }>();

  for (const [index, item] of planItems.entries()) {
    const day = normalizeDay(item.day ?? item.dayName, index);
    const focus = String(item.focus ?? "").trim() || "General";
    const workoutInputs =
      Array.isArray(item.workouts) ? item.workouts :
      Array.isArray(item.exercises) ? item.exercises :
      Array.isArray(item.items) ? item.items :
      [item];

    const normalizedWorkouts = workoutInputs
      .map(toParsedWorkout).filter(Boolean)
      .map((entry) => toPlanWorkout(entry as ParsedWorkout)).filter(Boolean) as PlanWorkout[];

    if (!grouped.has(day)) grouped.set(day, { focus, workouts: [] });
    const existing = grouped.get(day)!;
    if (!existing.focus && focus) existing.focus = focus;
    existing.workouts.push(...normalizedWorkouts);
  }

  return WEEK_DAYS.filter((day) => grouped.has(day)).map((day) => ({
    day,
    focus: grouped.get(day)!.focus || "General",
    workouts: grouped.get(day)!.workouts,
  }));
};

// ── Salvage parsers ───────────────────────────────────────────────────────────

const parseLinePlanItems = (text: string): ParsedPlanItem[] => {
  const lines = normalizePlanText(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items: ParsedPlanItem[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((p) => p.trim());
    if (parts.length < 2) continue;
    const [day, focus, name = "", sets = "", reps = "", notes = ""] = parts;
    if (!day) continue;
    items.push({ day, focus, name, sets, reps, notes });
  }
  return items;
};

const parseFreeformTextPlanItems = (text: string): ParsedPlanItem[] => {
  const lines = normalizePlanText(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items: ParsedPlanItem[] = [];
  let currentDay: string | undefined;
  let currentFocus = "General";

  for (const line of lines) {
    const dayHeader = line.match(
      /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*:?\s*(.*)$/i
    );
    if (dayHeader) {
      currentDay = dayHeader[1];
      const trailing = dayHeader[2].trim();
      currentFocus = trailing.replace(/^[-|:]/, "").trim().replace(/^focus\s*[:\-]?\s*/i, "") || "General";
      continue;
    }

    if (!currentDay) continue;
    const bullet = line.replace(/^[-*•\d.)\s]+/, "").trim();
    if (!bullet) continue;

    if (/^rest\b/i.test(bullet)) {
      items.push({ day: currentDay, focus: "Rest", name: "", sets: "", reps: "", notes: "" });
      continue;
    }

    const structured = bullet.match(
      /^(.*?)(?:\s+[xX]\s*|\s*[-,:]\s*)?(\d+(?:-\d+)?)?\s*(?:sets?)?\s*(?:[xX]\s*)?(\d+(?:-\d+)?(?:\s*each leg)?)?\s*(.*)$/i
    );
    const name = structured?.[1]?.trim() || bullet;
    if (!name) continue;
    items.push({
      day: currentDay,
      focus: currentFocus,
      name,
      sets: structured?.[2]?.trim() || "",
      reps: structured?.[3]?.trim() || "",
      notes: structured?.[4]?.trim() || "",
    });
  }
  return items;
};

// ── Plan response parsing ─────────────────────────────────────────────────────

const makeDiagnostics = (
  source: PlanParseDiagnostics["source"],
  rawItems: ParsedPlanItem[],
  plan: PlanItem[],
  raw: string,
  truncated: boolean
): PlanParseDiagnostics => ({
  source,
  validJson: source === "json",
  repairedJson: source === "repaired_json",
  truncated,
  itemCount: rawItems.length,
  workoutCount: plan.reduce((sum, d) => sum + d.workouts.length, 0),
  outputLength: raw.length,
});

const parsePlanResponse = (raw: string): { plan: PlanItem[]; diagnostics: PlanParseDiagnostics } => {
  const jsonText = extractPlanJson(raw);
  const probablyTruncated =
    jsonText.trim().endsWith("{") || jsonText.trim().endsWith("[") ||
    raw.trim().endsWith(",") || raw.trim().endsWith(":");

  // Attempt 1: clean JSON parse
  try {
    const parsed = JSON.parse(jsonText);
    const rawItems = unwrapParsedPlanItems(parsed);
    const plan = normalizeParsedItems(rawItems);
    return { plan, diagnostics: makeDiagnostics("json", rawItems, plan, raw, probablyTruncated) };
  } catch { console.log("Failed to parse JSON") }

  // Attempt 2: repaired JSON
  const repaired = closeUnbalancedJson(jsonText);
  if (repaired !== jsonText) {
    try {
      const parsed = JSON.parse(repaired);
      const rawItems = unwrapParsedPlanItems(parsed);
      const plan = normalizeParsedItems(rawItems);
      return { plan, diagnostics: makeDiagnostics("repaired_json", rawItems, plan, raw, true) };
    } catch { console.log("Failed to parse repaired JSON") }
  }

  // Attempts 3–4: salvage parsers for when the model ignores JSON instructions
  const salvageAttempts: Array<[PlanParseDiagnostics["source"], () => ParsedPlanItem[], boolean]> = [
    ["line_format",  () => parseLinePlanItems(raw),         false],
    ["text_salvage", () => parseFreeformTextPlanItems(raw), false],
  ];

  for (const [source, parse, truncated] of salvageAttempts) {
    const rawItems = parse();
    const plan = normalizeParsedItems(rawItems);
    if (plan.some((d) => d.workouts.length > 0)) {
      return { plan, diagnostics: makeDiagnostics(source, rawItems, plan, raw, truncated) };
    }
  }

  return { plan: [], diagnostics: makeDiagnostics("empty", [], [], raw, probablyTruncated) };
};

// Ask Gemini for the sessions only. The server fills in the rest days.
const sessionSchema = (days: number): ResponseSchema => ({
  type: SchemaType.ARRAY,
  maxItems: days,
  items: {
    type: SchemaType.OBJECT,
    required: ["day", "focus", "workouts"],
    properties: {
      day: { type: SchemaType.STRING, format: "enum", enum: [...WEEK_DAYS] },
      focus: { type: SchemaType.STRING },
      workouts: {
        type: SchemaType.ARRAY,
        minItems: 1,
        maxItems: 8,
        items: {
          type: SchemaType.OBJECT,
          required: ["workoutName", "setsReps", "notes"],
          properties: {
            workoutName: { type: SchemaType.STRING },
            setsReps: { type: SchemaType.STRING },
            notes: { type: SchemaType.STRING },
          },
        },
      },
    },
  },
});

const generateWeek = async (
  activity: ActivityType,
  profile: string,
  days: number,
  minutes: number
): Promise<PlanItem[]> => {
  const instructions = workoutPlanPrompt(activity, days, minutes);
  const expectedSessions = generatedSessionsSchema(days);
  let correction = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const { response } = await model.generateContent({
      systemInstruction: instructions + correction,
      contents: [{ role: "user", parts: [{ text: profile }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: sessionSchema(days),
        temperature: 0.3,
        maxOutputTokens: 1536 + days * 512 + attempt * 1024,
      },
    }, { signal: AbortSignal.timeout(30_000) });

    const finish = response.candidates?.[0]?.finishReason;
    if (finish === FinishReason.MAX_TOKENS) {
      correction = "\nThe last response was cut short. Use shorter cues and finish every session.";
      continue;
    }
    if (finish && finish !== FinishReason.STOP) throw new Error("Plan generation stopped");

    let data: unknown;
    try {
      data = JSON.parse(response.text());
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      correction = "\nReturn the complete JSON array with no other text.";
      continue;
    }
    // The prompt reserves [] for cases where exercise cannot be recommended.
    if (Array.isArray(data) && data.length === 0) return [];

    const parsed = expectedSessions.safeParse(data);
    if (parsed.success) {
      const issue = timingIssue(parsed.data, minutes, isEnduranceActivity(activity));
      if (issue) {
        correction = `\nCorrect the timing in the new week. ${issue}`;
        continue;
      }
      const sessions = new Map(parsed.data.map(session => [session.day, session]));
      return WEEK_DAYS.map(day => sessions.get(day) ?? { day, focus: "Rest", workouts: [] });
    }
    correction = `\nCheck for exactly ${days} distinct training days. Each needs a focus and 1–8 exercises with a name, numeric reps or time, and a cue.`;
  }
  throw new Error("Incomplete workout week");
};

// ── Service ───────────────────────────────────────────────────────────────────

export const aiPlanService = {
  parsePlanItems(raw: string) {
    return parsePlanResponse(raw).plan;
  },

  async getLatestPlan(userId: string) {
    // The embedding is written asynchronously and may lag behind the saved week.
    const saved = await prisma.plan.findUnique({ where: { userId }, select: { workoutPlan: true } });
    const plan = saved?.workoutPlan ? aiPlanService.parsePlanItems(saved.workoutPlan) : [];
    if (plan.length) return plan;
    const latest = await embeddingStoreService.getLatestBySource(userId, "plan");
    return latest ? aiPlanService.parsePlanItems(latest.content) : [];
  },

  async generatePlan(userId: string): Promise<PlanGenerationResult> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        fitnessGoal: true,
        activityType: true,
        fitnessLevel: true,
        progress: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            workoutFrequency: true, workoutDuration: true, notes: true,
            sleepHours: true, stressLevel: true, cardioMinutes: true,
          },
        },
        plans: { select: { workoutPlan: true } },
      },
    });
    if (!user) throw Object.assign(new Error("User not found"), { statusCode: 404 });

    const latest = user.progress[0];
    const days = Math.max(1, Math.min(7, Math.round(latest?.workoutFrequency ?? 3)));
    const minutes = latest?.workoutDuration && latest.workoutDuration > 0 ? latest.workoutDuration : 45;
    const previous = user.plans?.workoutPlan ? aiPlanService.parsePlanItems(user.plans.workoutPlan) : [];
    const profile = JSON.stringify({
      goal: user.fitnessGoal,
      activity: user.activityType,
      experience: user.fitnessLevel,
      sleepHours: latest?.sleepHours,
      stressOutOfFive: latest?.stressLevel,
      cardioMinutes: latest?.cardioMinutes,
      notes: latest?.notes?.trim() || undefined,
      previousSessions: previous.filter(day => day.workouts.length).map(day => ({
        day: day.day,
        exercises: day.workouts.slice(0, 8).map(w => `${w.workoutName.slice(0, 70)} ${w.setsReps.slice(0, 40)}`.trim()),
      })),
    });

    let planItems: PlanItem[];
    try {
      planItems = await generateWeek(user.activityType, profile, days, minutes);
    } catch (error) {
      const rateLimit = isRateLimitError(error);
      const tokenLimit = isTokenLimitError(error);
      const message = rateLimit ? "AI plan provider is temporarily busy."
        : isTimeoutError(error) ? "Plan generation timed out."
        : tokenLimit ? "The workout plan exceeded the generation limit."
        : "Couldn't generate a complete workout week.";
      console.error("Workout plan generation failed", message);
      const fallback = previous.length ? previous : await aiPlanService.getLatestPlan(userId);
      if (fallback.length) {
        return { plan: fallback, usedFallback: true, banner: `${message} Showing your previous plan.` };
      }
      throw Object.assign(new Error(`${message} Please try again.`), {
        statusCode: rateLimit ? 503 : tokenLimit ? 413 : 502,
      });
    }

    if (!planItems.length) {
      throw Object.assign(new Error("Unable to suggest a safe workout from your latest progress. Review your restrictions with a qualified professional."), { statusCode: 422 });
    }

    const planText = JSON.stringify(planItems);

    await prisma.plan.upsert({
      where: { userId },
      update: { goal: user.fitnessGoal, activity: user.activityType, level: user.fitnessLevel, workoutPlan: planText },
      create: { userId, goal: user.fitnessGoal, activity: user.activityType, level: user.fitnessLevel, calories: 2000, protein: 150, carbs: 250, fats: 70, workoutPlan: planText },
    });

    void (async () => {
      try {
        const hasPlanEmbedding = await embeddingStoreService.hasExactContent(userId, "plan", planText);
        if (hasPlanEmbedding) return;
        const planEmbedding = await createEmbedding(planText);
        await prisma.$executeRaw`
          INSERT INTO "DocumentEmbedding"
            (id, "userId", source, content, embedding)
          VALUES
            (${crypto.randomUUID()}, ${userId}, 'plan', ${planText}, ${planEmbedding}::vector)
        `;
      } catch (error) {
        console.error("Plan embedding background write failed", error);
      }
    })();

    return { plan: planItems, usedFallback: false };
  },
};
