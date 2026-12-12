const dayMs = 86_400_000;
export const creditWindows = [12, 26, 52] as const;

export function contributionWindow(value: unknown, now = new Date()) {
  const weeks = value === "52" ? 52 : value === "26" ? 26 : 12;
  const today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);
  const elapsedWeekDays = (today.getUTCDay() + 6) % 7;
  const length = (weeks - 1) * 7 + elapsedWeekDays + 1;
  const fromMs = today.getTime() - (length - 1) * dayMs;
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { weeks, from: day(fromMs), through: day(today.getTime() + dayMs),
    days: Array.from({ length }, (_, index) => day(fromMs + index * dayMs)) };
}
