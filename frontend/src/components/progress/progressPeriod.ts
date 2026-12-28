export interface ProgressPeriod {
  start: number | null;
  end: number | null;
}

// End is exclusive so a selected local calendar day includes all its check-ins.
export const isInProgressPeriod = (time: number, period: ProgressPeriod) =>
  Number.isFinite(time) &&
  (period.start === null || time >= period.start) &&
  (period.end === null || time < period.end);

export const localDateStart = (value: string): number | null => {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return Number.isFinite(date.getTime()) ? date.getTime() : null;
};

export const nextLocalDay = (timestamp: number) => {
  const date = new Date(timestamp);
  date.setDate(date.getDate() + 1);
  return date.getTime();
};
