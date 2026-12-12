import { sql, type Transaction } from "kysely";
import { withOwner, type AppDb, type Database } from "../../db/database";

export type LibraryTransaction = Transaction<Database>;

export function writeLibrary<T>(db: AppDb, owner: string, work: (tx: LibraryTransaction) => Promise<T>) {
  return withOwner(db, owner, async (tx) => {
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`netlore-library:${owner}`}, 0))`.execute(tx);
    return work(tx);
  });
}
