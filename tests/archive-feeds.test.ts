import { expect, test } from "vitest";
import {
  archiveFeedCursorValues, archiveFeedHref, archiveFeedPage, readArchiveFeedCursor, readRewindYear, rewindPath,
} from "../src/modules/archive/feeds";

test("rewind accepts real years and reports malformed or duplicated filters", () => {
  expect(readRewindYear("0042")).toEqual({ year: 42, invalid: false });
  expect(readRewindYear("")).toEqual({ year: null, invalid: false });
  for (const value of ["0000", "202", "2025-01", ["2020", "2021"]]) {
    expect(readRewindYear(value)).toEqual({ year: null, invalid: true });
  }
});

test("rewind preserves partial precision in page links and validates cursor dates", () => {
  const cursor = readArchiveFeedCursor("2020-05~event-slug~12", "rewind");
  expect(archiveFeedCursorValues(cursor)).toEqual(["2020-05-01", "event-slug", 12]);
  expect(archiveFeedHref(rewindPath, 42, "2020-05~event-slug~12")).toBe("/culture/rewind?year=0042&after=2020-05%7Eevent-slug%7E12");
  for (const value of ["2021-02-29~event-slug~1", "2020-13~event-slug~2", "0000~event-slug~1", "2020~../draft~1"]) {
    expect(readArchiveFeedCursor(value, "rewind")).toBeNull();
  }
});

test("undated removed evidence has a distinct cursor and graveyard cursors require a full date otherwise", () => {
  const rows = Array.from({ length: 26 }, (_, index) => ({
    date: null, slug: "entry-" + index, title: "Archived entry", position: 8,
  }));
  const page = archiveFeedPage(rows);
  expect(page.items).toHaveLength(25);
  expect(page.next).toBe("undated~entry-24~8");
  expect(archiveFeedCursorValues(readArchiveFeedCursor(page.next, "graveyard"))).toEqual([null, "entry-24", 8]);
  expect(readArchiveFeedCursor(page.next, "rewind")).toBeNull();
  expect(readArchiveFeedCursor("2024-02~entry-24~8", "graveyard")).toBeNull();
  expect(readArchiveFeedCursor("2024-02-29~entry-24~9", "graveyard")).toBeNull();
});
