import { GoogleGenerativeAI, SchemaType, type ResponseSchema } from "@google/generative-ai";
import { z } from "zod";
import { prisma } from "../config/db";
import { env } from "../config/env";

const insightModel = new GoogleGenerativeAI(env.GOOGLE_API_KEY)
  .getGenerativeModel({ model: "models/gemini-2.5-flash" });

const insufficient = "insufficient-data" as const;
const insightSchema = z.object({
  overview: z.string().min(1),
  bodyComposition: z.object({
    weightTrend: z.enum(["up", "down", "stable", insufficient]),
    muscleMassStatus: z.enum(["improving", "stable", "declining", insufficient]),
    bodyFatStatus: z.enum(["improving", "stable", "worsening", insufficient]),
    waistCircumferenceTrend: z.enum(["decreasing", "stable", "increasing", insufficient]),
  }),
  vitals: z.object({
    restingHeartRateStatus: z.enum(["good", "needs-attention", insufficient]),
    sleepQuality: z.enum(["good", "adequate", "poor", insufficient]),
  }),
  lifestyle: z.object({
    trainingConsistency: z.enum(["good", "average", "poor", insufficient]),
    proteinIntakeStatus: z.enum(["sufficient", "needs-increase", insufficient]),
    cardioLevel: z.enum(["good", "adequate", "low", insufficient]),
    stressLevel: z.enum(["low", "moderate", "high", insufficient]),
  }),
  strengths: z.array(z.string()),
  concerns: z.array(z.string()),
  recommendations: z.array(z.string()),
});

const stringEnum = (...values: string[]): ResponseSchema => ({
  type: SchemaType.STRING,
  format: "enum",
  enum: [...values, insufficient],
});
const textArray: ResponseSchema = { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } };
const responseSchema: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    overview: { type: SchemaType.STRING },
    bodyComposition: {
      type: SchemaType.OBJECT,
      properties: {
        weightTrend: stringEnum("up", "down", "stable"),
        muscleMassStatus: stringEnum("improving", "stable", "declining"),
        bodyFatStatus: stringEnum("improving", "stable", "worsening"),
        waistCircumferenceTrend: stringEnum("decreasing", "stable", "increasing"),
      },
      required: ["weightTrend", "muscleMassStatus", "bodyFatStatus", "waistCircumferenceTrend"],
    },
    vitals: {
      type: SchemaType.OBJECT,
      properties: {
        restingHeartRateStatus: stringEnum("good", "needs-attention"),
        sleepQuality: stringEnum("good", "adequate", "poor"),
      },
      required: ["restingHeartRateStatus", "sleepQuality"],
    },
    lifestyle: {
      type: SchemaType.OBJECT,
      properties: {
        trainingConsistency: stringEnum("good", "average", "poor"),
        proteinIntakeStatus: stringEnum("sufficient", "needs-increase"),
        cardioLevel: stringEnum("good", "adequate", "low"),
        stressLevel: stringEnum("low", "moderate", "high"),
      },
      required: ["trainingConsistency", "proteinIntakeStatus", "cardioLevel", "stressLevel"],
    },
    strengths: textArray,
    concerns: textArray,
    recommendations: textArray,
  },
  required: ["overview", "bodyComposition", "vitals", "lifestyle", "strengths", "concerns", "recommendations"],
};

const unavailable = (message: string, statusCode = 503) => {
  const error = new Error(message) as Error & { statusCode: number };
  error.statusCode = statusCode;
  return error;
};

const upstreamFailure = (error: unknown) => {
  const status = typeof error === "object" && error !== null && "status" in error
    ? (error as { status?: unknown }).status : undefined;
  // Log only the provider status; provider messages may include request data.
  console.error("Progress insights provider failed", typeof status === "number" ? status : "unavailable");
  if (status === 429) return unavailable("The AI service is busy or its quota has been reached. Please try again later.", 429);
  return unavailable("Progress insights are temporarily unavailable. Please try again later.");
};

export const insightService = {
  async analyzeProgress(userId: string) {
    let progressEntries;
    try {
      progressEntries = await prisma.progress.findMany({
        where: { userId }, orderBy: { createdAt: "desc" }, take: 5,
      });
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error
        && typeof error.code === "string" && /^P\d{4}$/.test(error.code)
        ? error.code : "unknown";
      console.error("Progress insights database query failed", code);
      throw unavailable("Could not load progress for insights. Please try again later.");
    }

    if (progressEntries.length === 0) {
      return { status: "no-data", message: "No progress data available" };
    }

    const aiInput = progressEntries.map((entry) => ({
      date: entry.createdAt,
      weight: entry.weight,
      bodyFat: entry.bodyFat,
      muscleMass: entry.muscleMass,
      waistCircumference: entry.waistCircumference,
      restingHeartRate: entry.restingHeartRate,
      sleepHours: entry.sleepHours,
      proteinIntake: entry.proteinIntake,
      cardioMinutes: entry.cardioMinutes,
      stressLevel: entry.stressLevel,
      workoutFrequency: entry.workoutFrequency,
      workoutDuration: entry.workoutDuration,
    }));

    const prompt = `Analyze these recent fitness check-ins, newest first. Return the requested JSON.
Give concise, practical, respectful observations and suggestions; avoid diagnosis and do not invent data.
For a trend use at least two recorded values; otherwise use insufficient-data. Use insufficient-data for a missing metric.
Measurements can be carried forward from previous check-ins, so do not assume every value was newly measured.
Do not judge weight change as inherently positive or negative: goals and individual context vary.
For recommendations, avoid specific clinical interpretations and state uncertainty where appropriate.
The status fields must use the allowed enum values; strengths, concerns and recommendations are arrays of short strings.
Check-ins: ${JSON.stringify(aiInput)}`;

    let response;
    const signal = AbortSignal.timeout(25_000);
    try {
      const request = {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema,
          temperature: 0.3,
          maxOutputTokens: 2048,
          thinkingConfig: { thinkingBudget: 0 },
        },
      } as any;
      let result;
      try {
        result = await insightModel.generateContent(request, { signal });
      } catch (error) {
        const status = typeof error === "object" && error !== null && "status" in error
          ? (error as { status?: unknown }).status : undefined;
        if (signal.aborted || ![500, 502, 503, 504].includes(Number(status))) throw error;
        await new Promise((resolve) => setTimeout(resolve, 500));
        result = await insightModel.generateContent(request, { signal });
      }
      response = result.response;
    } catch (error) {
      throw upstreamFailure(error);
    }

    let raw: unknown;
    try {
      raw = JSON.parse(response.text().trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
    } catch {
      console.error("Progress insights response could not be parsed");
      throw unavailable("Progress insights returned an incomplete response. Please try again.");
    }

    const parsed = insightSchema.safeParse(raw);
    if (!parsed.success) {
      console.error("Progress insights response did not match the expected format");
      throw unavailable("Progress insights returned an incomplete response. Please try again.");
    }
    const insights = parsed.data;
    const count = (key: keyof typeof aiInput[number]) =>
      aiInput.filter((entry) => {
        const value = entry[key];
        return typeof value === "number" && Number.isFinite(value);
      }).length;
    if (count("weight") < 2) insights.bodyComposition.weightTrend = insufficient;
    if (count("muscleMass") < 2) insights.bodyComposition.muscleMassStatus = insufficient;
    if (count("bodyFat") < 2) insights.bodyComposition.bodyFatStatus = insufficient;
    if (count("waistCircumference") < 2) insights.bodyComposition.waistCircumferenceTrend = insufficient;
    if (count("restingHeartRate") === 0) insights.vitals.restingHeartRateStatus = insufficient;
    if (count("sleepHours") === 0) insights.vitals.sleepQuality = insufficient;
    if (count("workoutFrequency") === 0) insights.lifestyle.trainingConsistency = insufficient;
    if (count("proteinIntake") === 0) insights.lifestyle.proteinIntakeStatus = insufficient;
    if (count("cardioMinutes") === 0) insights.lifestyle.cardioLevel = insufficient;
    if (count("stressLevel") === 0) insights.lifestyle.stressLevel = insufficient;

    return { status: "success", insights };
  },
};
