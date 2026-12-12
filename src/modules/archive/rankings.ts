export const hallOfFamePath = "/culture/hall-of-fame";
export type HallOfFameLimit = 10 | 20;

export function hallOfFameLimit(input: unknown): HallOfFameLimit {
  return input === "20" ? 20 : 10;
}

export function hallOfFameHref(limit: HallOfFameLimit) {
  return limit === 20 ? hallOfFamePath + "?limit=20" : hallOfFamePath;
}
