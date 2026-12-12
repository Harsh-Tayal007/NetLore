import { Kysely, PostgresDialect, sql, type Generated, type Transaction } from "kysely";
import type { Pool } from "pg";
import type { Availability } from "../modules/directory/monitoring";
import type { MutualTables } from "../modules/mutuals/schema";

export type Database = MutualTables & {
  app_user: { id: string; handle: string; display_name: string; visibility: string };
  private_url: {
    id: Generated<string>; owner_id: string; normalized_url: string; normalized_hash: Generated<Buffer>;
    host: string; created_at: Generated<Date>;
  };
  bookmark: {
    id: Generated<string>; owner_id: string; private_url_id: string; original_url: string;
    title: string | null; note: string | null; saved_at: Generated<Date>; updated_at: Generated<Date>;
  };
  collection: {
    id: Generated<string>; owner_id: string; parent_id: string | null; title: string;
    position: number; created_at: Generated<Date>;
  };
  collection_item: { collection_id: string; bookmark_id: string; owner_id: string; position: number };
  personal_tag: { id: Generated<string>; owner_id: string; name: string; normalized_name: string };
  bookmark_tag: { bookmark_id: string; tag_id: string; owner_id: string };
  import_batch: {
    owner_id: string; id: string; file_hash: Buffer; format: string; duplicate_policy: string;
    state: Generated<"previewed" | "committed">; row_count: number; duplicate_count: number;
    created_at: Generated<Date>; expires_at: Generated<Date>;
  };
  directory_resource: { id: string; slug: string; canonical_url: string; host: string; title: string; description: string; search_text: string; revision: number };
  directory_health: { resource_id: string; revision: number; state: Availability; stale: boolean };
  resource_watch: { user_id: string; resource_id: string; notify_on_change: Generated<boolean>; created_at: Generated<Date> };
  fandom_catalog: { id: string; slug: string; title: string };
  fandom_follow: { user_id: string; community_id: string; created_at: Generated<Date> };
  notification: {
    id: Generated<string>; user_id: string; kind: "availability_changed"; resource_id: string; resource_revision: number;
    state: Availability; created_at: Date; read_at: Date | null; dedupe_key: string;
  };
  directory_score: { resource_id: string; score: number };
  directory_history: { resource_id: string; revision_no: number; published_at: Date; summary: string };
  contributor_profile: { handle: string; display_name: string; bio: string | null };
  contributor_credit: { resource_id: string; revision_no: number; credit_type: "submission" | "review"; awarded_at: Date;
    handle: string; display_name: string; slug: string; title: string };
  directory_category: { id: string; slug: string; name: string; parent_id: string | null };
  directory_resource_category: { resource_id: string; category_id: string };
  directory_claim: { resource_id: string; claim_type: string; value: string; evidence_url: string;
    observed_at: Date; verification_state: "documented" | "uncertain" | "disputed"; search_text: string };
  directory_alternative: { resource_id: string; slug: string; title: string; host: string; reason: string };
};

export type AppDb = Kysely<Database>;

export function createAppDb(pool: Pool): AppDb {
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}

export function withOwner<T>(
  db: AppDb,
  trustedUserId: string,
  work: (transaction: Transaction<Database>) => Promise<T>,
) {
  return db.transaction().execute(async (transaction) => {
    await sql`SELECT set_config('app.user_id', ${trustedUserId}, true)`.execute(transaction);
    return work(transaction);
  });
}
