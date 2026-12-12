import { withOwner, type AppDb } from "./database";

export function readOwnProfile(db: AppDb, trustedUserId: string) {
  return withOwner(db, trustedUserId, (transaction) =>
    transaction.selectFrom("app_user")
      .select(["handle", "display_name as displayName", "visibility"])
      .where("id", "=", trustedUserId)
      .executeTakeFirst(),
  );
}
