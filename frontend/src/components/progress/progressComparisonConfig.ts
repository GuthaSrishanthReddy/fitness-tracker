export const metrics = [
  { key: "weight", label: "Weight", unit: "kg" },
  { key: "waistCircumference", label: "Waist", unit: "cm" },
  { key: "bodyFat", label: "Body fat", unit: "%" },
  { key: "muscleMass", label: "Muscle mass", unit: "kg" },
  { key: "restingHeartRate", label: "Resting heart rate", unit: "bpm" },
  { key: "sleepHours", label: "Sleep", unit: "hours" },
  { key: "proteinIntake", label: "Protein intake", unit: "g" },
  { key: "cardioMinutes", label: "Cardio", unit: "min" },
  { key: "stressLevel", label: "Stress level", unit: "/ 5" },
  { key: "workoutFrequency", label: "Workout frequency", unit: "per week" },
  { key: "workoutDuration", label: "Workout duration", unit: "min" },
] as const;

export type Metric = typeof metrics[number];
export type MetricKey = Metric["key"];
export type Visual = "shared-trend" | "aligned-trends" | "grouped-averages" | "frequency-matrix";

// Every unordered pair has an explicit visualization. Reverse selections use
// the same choice, with the selected labels and values in the chosen order.
export const pairVisuals: Record<MetricKey, Partial<Record<MetricKey, Visual>>> = {
  weight: { waistCircumference: "aligned-trends", bodyFat: "aligned-trends", muscleMass: "shared-trend", restingHeartRate: "aligned-trends", sleepHours: "aligned-trends", proteinIntake: "aligned-trends", cardioMinutes: "aligned-trends", stressLevel: "grouped-averages", workoutFrequency: "grouped-averages", workoutDuration: "aligned-trends" },
  waistCircumference: { bodyFat: "aligned-trends", muscleMass: "aligned-trends", restingHeartRate: "aligned-trends", sleepHours: "aligned-trends", proteinIntake: "aligned-trends", cardioMinutes: "aligned-trends", stressLevel: "grouped-averages", workoutFrequency: "grouped-averages", workoutDuration: "aligned-trends" },
  bodyFat: { muscleMass: "aligned-trends", restingHeartRate: "aligned-trends", sleepHours: "aligned-trends", proteinIntake: "aligned-trends", cardioMinutes: "aligned-trends", stressLevel: "grouped-averages", workoutFrequency: "grouped-averages", workoutDuration: "aligned-trends" },
  muscleMass: { restingHeartRate: "aligned-trends", sleepHours: "aligned-trends", proteinIntake: "aligned-trends", cardioMinutes: "aligned-trends", stressLevel: "grouped-averages", workoutFrequency: "grouped-averages", workoutDuration: "aligned-trends" },
  restingHeartRate: { sleepHours: "aligned-trends", proteinIntake: "aligned-trends", cardioMinutes: "aligned-trends", stressLevel: "grouped-averages", workoutFrequency: "grouped-averages", workoutDuration: "aligned-trends" },
  sleepHours: { proteinIntake: "aligned-trends", cardioMinutes: "aligned-trends", stressLevel: "grouped-averages", workoutFrequency: "grouped-averages", workoutDuration: "aligned-trends" },
  proteinIntake: { cardioMinutes: "aligned-trends", stressLevel: "grouped-averages", workoutFrequency: "grouped-averages", workoutDuration: "aligned-trends" },
  cardioMinutes: { stressLevel: "grouped-averages", workoutFrequency: "grouped-averages", workoutDuration: "shared-trend" },
  stressLevel: { workoutFrequency: "frequency-matrix", workoutDuration: "grouped-averages" },
  workoutFrequency: { workoutDuration: "grouped-averages" },
  workoutDuration: {},
};

export const comparisonVisual = (first: MetricKey, second: MetricKey): Visual => {
  const visual = pairVisuals[first][second] ?? pairVisuals[second][first];
  if (!visual) throw new Error("Unsupported measurement pair");
  return visual;
};
