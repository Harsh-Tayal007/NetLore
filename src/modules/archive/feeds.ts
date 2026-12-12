import { z } from "zod";
import { directorySlug } from "../directory/input";

export const rewindPath = "/culture/rewind";
export const graveyardPath = "/culture/graveyard";
export const archiveFeedSize = 25;

export type ArchiveFeedItem = { slug: string; title: string; position: number; date: string | null };
type ArchiveFeedCursor = Pick<ArchiveFeedItem, "slug" | "position" | "date">;

const yearInput = z.string().regex(/^(?!0000)[0-9]{4}$/);
const cursorPosition = z.string().regex(/^(?:[1-9]|1[0-2])$/).transform(Number);

export function archiveDatePrecision(date: string) {
  return date.length === 4 ? "Year only" : date.length === 7 ? "Month only" : "Exact date";
}

export function groupRewindPeriods<T extends { date: string }>(items: readonly T[]) {
  const periods = new Map<string, T[]>();
  for (const item of items) {
    const period = item.date.slice(0, 7);
    const group = periods.get(period);
    if (group) group.push(item);
    else periods.set(period, [item]);
  }
  return [...periods].map(([period, events]) => ({ period, events }));
}

export function readRewindYear(value: unknown) {
  const raw = yearInput.safeParse(value);
  return { year: raw.success ? Number(raw.data) : null, invalid: !raw.success && value !== undefined && value !== "" };
}

export function readArchiveFeedCursor(value: unknown, feed: "rewind" | "graveyard"): ArchiveFeedCursor | null {
  if (typeof value !== "string" || value.length > 95) return null;
  const parts = z.tuple([z.string(), directorySlug, cursorPosition]).safeParse(value.split("~"));
  if (!parts.success) return null;
  const [date, slug, position] = parts.data;
  if (feed === "graveyard" && position > 8) return null;
  if (date === "undated") return feed === "graveyard" ? { date: null, slug, position } : null;
  if (feed === "graveyard" && date.length !== 10) return null;
  const fullDate = cursorSortDate(date);
  return !fullDate.startsWith("0000") && z.iso.date().safeParse(fullDate).success ? { date, slug, position } : null;
}

function cursorSortDate(date: string) {
  if (date.length === 4) return date + "-01-01";
  if (date.length === 7) return date + "-01";
  return date;
}

export function archiveFeedCursorValues(cursor: ArchiveFeedCursor | null): [string | null, string | null, number | null] {
  return [cursor?.date ? cursorSortDate(cursor.date) : null, cursor?.slug ?? null, cursor?.position ?? null];
}

export function archiveFeedPage<T extends ArchiveFeedItem>(rows: T[]) {
  const last = rows.length > archiveFeedSize ? rows[archiveFeedSize - 1] : null;
  return {
    items: rows.slice(0, archiveFeedSize),
    next: last && [last.date ?? "undated", last.slug, last.position].join("~"),
  };
}

export function archiveFeedHref(path: string, year: number | null, after?: string | null) {
  const query = new URLSearchParams();
  if (year !== null) query.set("year", String(year).padStart(4, "0"));
  if (after) query.set("after", after);
  const value = query.toString();
  return value ? path + "?" + value : path;
}
