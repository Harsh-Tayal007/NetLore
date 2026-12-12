import type { AppDb } from "../../../db/database";
import { readOwnProfile } from "../../../db/profiles";
import type { createAuth } from "./auth";

export async function readAccount(
  auth: ReturnType<typeof createAuth>,
  db: AppDb,
  headers: Headers,
) {
  const session = await auth.api.getSession({ headers });
  if (!session) return null;
  const profile = await readOwnProfile(db, session.user.id);
  if (!profile) throw new Error("Account profile is unavailable.");
  return profile;
}
