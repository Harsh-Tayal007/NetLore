export type EngagementBasis = "followers" | "impressions";

export function readCount(input: string) {
  const value = input.trim();
  return /^\d{1,15}$/.test(value) ? Number(value) : null;
}

export function compareCounts(compared: number, reference: number | null) {
  return { delta: reference === null ? null : compared - reference, multiplier: reference ? compared / reference : null };
}

export function engagementRate(interactions: number, denominator: number | null) {
  return denominator ? (interactions / denominator) * 100 : null;
}
