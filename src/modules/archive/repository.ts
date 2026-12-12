import type { Pool } from "pg";
import { directorySlug } from "../directory/input";
import type { ArchiveDocument, RatioObservation, archiveKinds } from "./input";
import { archiveFeedCursorValues, archiveFeedPage, graveyardPath, readArchiveFeedCursor, rewindPath, type ArchiveFeedItem } from "./feeds";
import { hallOfFamePath, type HallOfFameLimit } from "./rankings";

type Kind = keyof typeof archiveKinds;
type EntryState = "draft" | "published" | "hidden";
type RevisionState = "pending" | "published" | "rejected";
export type ArchiveListing = { slug: string; kind: Kind; title: string; summary: string };
export type NotableEntry = Omit<ArchiveListing, "kind"> & { score: number };
export type ReviewedRatio = RatioObservation & { provenance: "manual"; countsPublic: boolean };
export type ArchiveEntry = { slug: string; kind: Kind; revision: number; document: ArchiveDocument; ratio?: ReviewedRatio };
export type ArchiveVoteState = { score: number; signedIn: boolean; verified: boolean; vote: -1 | 0 | 1 };
type StaffListing = Omit<ArchiveListing, "summary"> & { state: EntryState };
export type StaffArchiveEntry = {
  slug: string; kind: Kind; state: EntryState; current: number | null;
  revisions: { number: number; title: string; state: RevisionState }[];
  selected: {
    number: number; base: number | null; state: RevisionState; canReview: boolean; canPublish: boolean;
    document: ArchiveDocument; ratio?: ReviewedRatio;
  } | null;
};

function archivePage<T extends { slug: string }>(rows: T[]) {
  return { items: rows.slice(0, 25), next: rows.length > 25 ? rows[24].slug : null };
}

export async function listArchive(pool: Pool, after: string | null, kind: Kind | null = null, query = "") {
  const { rows } = await pool.query<ArchiveListing>(
    `SELECT slug, kind, title, summary FROM public.archive_catalog
     WHERE ($1::text IS NULL OR slug > $1) AND ($2::text IS NULL OR kind = $2)
       AND ($3::text = '' OR to_tsvector('pg_catalog.simple', title || ' ' || summary) @@ plainto_tsquery('pg_catalog.simple', $3))
     ORDER BY slug LIMIT 26`, [after, kind, query],
  );
  return archivePage(rows);
}

export async function publishedArchiveBookmarkUrl(pool: Pool, origin: string, slug: string) {
  if (!directorySlug.safeParse(slug).success) return undefined;
  const { rows: [entry] } = await pool.query<{ slug: string }>(
    "SELECT slug FROM public.archive_catalog WHERE slug = $1", [slug],
  );
  return entry ? new URL("/archive/" + entry.slug, origin).href : undefined;
}

export async function relatedArchive(pool: Pool, slug: string, kind: Kind) {
  const { rows } = await pool.query<Pick<ArchiveListing, "slug" | "title">>(
    "SELECT slug, title FROM public.archive_catalog WHERE kind = $1 AND slug <> $2 ORDER BY slug LIMIT 3", [kind, slug],
  );
  return rows;
}

export async function readArchive(pool: Pool, slug: string) {
  const { rows: [row] } = await pool.query<{ entry: ArchiveEntry | null }>("SELECT public.read_archive($1) AS entry", [slug]);
  return row.entry;
}

export async function archivePaths(pool: Pool) {
  const { rows } = await pool.query<{ slug: string }>("SELECT slug FROM public.archive_catalog ORDER BY slug LIMIT 10000");
  return ["/archive", hallOfFamePath, "/culture/ratios", rewindPath, graveyardPath, ...rows.map(({ slug }) => "/archive/" + slug)];
}

export async function listArchiveRewind(pool: Pool, year: number | null, after?: string | null) {
  const cursor = readArchiveFeedCursor(after, "rewind");
  const { rows } = await pool.query<ArchiveFeedItem & { date: string; detail: string; source: number | null }>(
    "SELECT * FROM public.archive_rewind($1,$2,$3,$4)", [year, ...archiveFeedCursorValues(cursor)],
  );
  return archiveFeedPage(rows);
}

export async function listArchiveGraveyard(pool: Pool, after?: string | null) {
  const cursor = readArchiveFeedCursor(after, "graveyard");
  const { rows } = await pool.query<ArchiveFeedItem & { context: string }>(
    "SELECT * FROM public.archive_graveyard($1,$2,$3)", archiveFeedCursorValues(cursor),
  );
  return archiveFeedPage(rows);
}

export async function listNotableArchive(pool: Pool, limit: HallOfFameLimit) {
  const { rows } = await pool.query<NotableEntry>(
    "SELECT * FROM public.list_notable_archive($1)", [limit],
  );
  return rows;
}

export async function archiveVoteState(pool: Pool, session: string | null, slug: string, revision: number) {
  const { rows: [row] } = await pool.query<{ item: ArchiveVoteState | null }>(
    "SELECT public.archive_vote_state($1,$2,$3) AS item", [session, slug, revision],
  );
  return row.item;
}

export async function staffArchiveList(pool: Pool, session: string, after: string | null) {
  const { rows: [row] } = await pool.query<{ archive: StaffListing[] | null }>(
    "SELECT public.archive_staff($1,NULL,$2,NULL) AS archive", [session, after],
  );
  return row.archive && archivePage(row.archive);
}

export async function staffArchiveEntry(pool: Pool, session: string, slug: string, revision: number | null) {
  const { rows: [row] } = await pool.query<{ archive: StaffArchiveEntry | null }>(
    "SELECT public.archive_review_detail($1,$2,$3) AS archive", [session, slug, revision],
  );
  return row.archive;
}
