import { sql } from "kysely";
import type { Pool } from "pg";
import { withOwner, type AppDb } from "../../db/database";
import { writeLibrary } from "../library/transactions";
import { shareKey, type ShareKey } from "./model";
import { shareableCollectionRecords } from "./published";
import type { SharedBookmark } from "./bookmark-snapshots";

export const shareItemLimit = 30;
const selectionLimit = 100;
const shareOwnerLimit = 25;
type SharedRecord = ShareKey & { title: string };

export function selectedShareKeys(values: FormDataEntryValue[]) {
  if (!values.length || values.length > shareItemLimit) return null;
  const keys = values.map((value) => {
    if (typeof value !== "string" || value.length > 90) return null;
    const [kind,key,extra] = value.split(":",3);
    const parsed = extra === undefined ? shareKey(kind,key) : null;
    return parsed ? `${parsed.kind}:${parsed.key}` : null;
  });
  return keys.every((key): key is string => key !== null) && new Set(keys).size === keys.length ? keys : null;
}

export function listCollectionShares(db: AppDb, owner: string) {
  return withOwner(db,owner,async (tx) => (await sql<{ token:string; title:string; collection_id:string }>`
    SELECT token,title,collection_id FROM public.collection_share WHERE owner_id=${owner}
    ORDER BY created_at DESC,token LIMIT ${shareOwnerLimit}`.execute(tx)).rows);
}

export function collectionShareSelection(db: AppDb, owner: string, collection: string, origin: string) {
  return withOwner(db,owner,async (tx) => {
    const folder = await tx.selectFrom("collection").select("title").where("owner_id","=",owner).where("id","=",collection).executeTakeFirst();
    return folder ? { folder,records:await shareableCollectionRecords(tx,owner,collection,origin,selectionLimit) } : null;
  });
}

export function createCollectionShare(db: AppDb, owner: string, input: { collection:string; origin:string; title:string; records:string[] }) {
  return writeLibrary(db,owner,async (tx) => {
    const folder = await tx.selectFrom("collection").select("id").where("owner_id","=",owner).where("id","=",input.collection).executeTakeFirst();
    if (!folder || !input.records.length || input.records.length>shareItemLimit || new Set(input.records).size!==input.records.length) return "invalid";
    const eligible = new Set((await shareableCollectionRecords(tx,owner,input.collection,input.origin,selectionLimit)).map(({ kind,key })=>`${kind}:${key}`));
    if (!input.records.every((record)=>eligible.has(record))) return "invalid";
    const { rows: [active] } = await sql<{ count:number }>`SELECT count(*)::int AS count FROM public.collection_share s WHERE owner_id=${owner}
      AND to_jsonb(s)->>'revoked_at' IS NULL AND coalesce((to_jsonb(s)->>'expires_at')::timestamptz>statement_timestamp(),true)`.execute(tx);
    if (active.count>=shareOwnerLimit) return "limit";
    const { rows: [share] } = await sql<{ token:string }>`INSERT INTO public.collection_share (owner_id,collection_id,title,records)
      VALUES (${owner},${folder.id},${input.title},${input.records}::text[]) RETURNING token`.execute(tx);
    return { token:share.token };
  });
}

export function revokeCollectionShare(db: AppDb, owner: string, token: string) {
  return withOwner(db,owner,async (tx) => (await sql`DELETE FROM public.collection_share WHERE owner_id=${owner} AND token=${token}::uuid`
    .execute(tx)).numAffectedRows===BigInt(1));
}

export async function readCollectionShare(pool: Pick<Pool,"query">, token: string) {
  const { rows: [row] } = await pool.query<{ data:
    { title:string; records:SharedRecord[] } | { title:string; bookmarks:SharedBookmark[]; createdAt:string; updatedAt:string } | null }>(
    "SELECT public.read_collection_share($1) AS data",[token]);
  return row.data;
}
