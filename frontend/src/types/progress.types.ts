export interface ProgressInput {
  // Mandatory fields
  weight: number;
  waistCircumference: number;
  restingHeartRate: number;
  sleepHours: number;
  proteinIntake: number;
  cardioMinutes: number;
  stressLevel: number;
  // Optional fields
  bodyFat?: number;
  muscleMass?: number;
  workoutFrequency?: number;
  workoutDuration?: number;
  notes?: string;
}

export interface ProgressRecord extends ProgressInput {
  id: string;
  userId: string;
  createdAt: string;
}

export interface InsightResponse {
  status: "success" | "no-data" | "error";
  message?: string;
  insights?: {
    overview: string;
    bodyComposition: {
      weightTrend: "up" | "down" | "stable" | "insufficient-data";
      muscleMassStatus: "improving" | "stable" | "declining" | "insufficient-data";
      bodyFatStatus: "improving" | "stable" | "worsening" | "insufficient-data";
      waistCircumferenceTrend: "decreasing" | "stable" | "increasing" | "insufficient-data";
    };
    vitals: {
      restingHeartRateStatus: "good" | "needs-attention" | "insufficient-data";
      sleepQuality: "good" | "adequate" | "poor" | "insufficient-data";
    };
    lifestyle: {
      trainingConsistency: "good" | "average" | "poor" | "insufficient-data";
      proteinIntakeStatus: "sufficient" | "needs-increase" | "insufficient-data";
      cardioLevel: "good" | "adequate" | "low" | "insufficient-data";
      stressLevel: "low" | "moderate" | "high" | "insufficient-data";
    };
    strengths: string[];
    concerns: string[];
    recommendations: string[];
  };
}
