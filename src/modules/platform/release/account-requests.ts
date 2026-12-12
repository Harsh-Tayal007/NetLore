import { MAX_FILE_BYTES } from "../../library/transfer-data";
import { readLibraryExport, TransferConflict } from "../../library/transfer-repository";
import { writeLibrary } from "../../library/transactions";
import type { getAuthRuntime } from "../auth/runtime";
import { authError, authUnavailable } from "../auth/requests";
import { sql } from "kysely";
import { readWatchArchive } from "../../directory/watchlist";
import { readFandomFollowArchive } from "../../fandoms/repository";
import { readMutualArchive } from "../../mutuals/repository";
import { readRecommendationPreference } from "../../recommendations/repository";

type AuthRuntime = ReturnType<typeof getAuthRuntime>;
type ArchiveFields = Record<string, unknown> & { status: "ok" | "stale" | "denied" | "too_large" };

export async function handleAccountArchive(request: Request, runtime: AuthRuntime) {
  if (!runtime) return authUnavailable();
  if (request.headers.get("origin") !== runtime.origin) return authError(403,"INVALID_ORIGIN","Open the archive form from NetLore.");
  try {
    const active = await runtime.auth.api.getSession({ headers: request.headers });
    if (!active) return authError(401,"LOGIN_REQUIRED","Sign in to export your account.");
    const result = await writeLibrary(runtime.db,active.user.id,async (tx) => {
      const { rows: [row] } = await sql<{ data: ArchiveFields }>`SELECT public.account_archive(${active.session.id}) AS data`.execute(tx);
      const { status, ...fields } = row.data;
      if (status !== "ok") return { status };
      const activity = { ...fields, ...await readWatchArchive(tx, active.user.id), fandomFollows: await readFandomFollowArchive(tx, active.user.id) };
      const mutuals = await readMutualArchive(tx, active.user.id);
      if ([...Object.values(activity), ...Object.values(mutuals)].some((value) => Array.isArray(value) && value.length > 5000)) return { status: "too_large" } as const;
      const recommendations = await readRecommendationPreference(tx, active.user.id);
      return { status, data: { schemaVersion: 1, exportedAt: new Date().toISOString(), ...activity, mutuals, recommendations,
        library: await readLibraryExport(tx,active.user.id,"json") } };
    });
    if (result.status === "denied") return authError(401,"LOGIN_REQUIRED","Sign in to export your account.");
    if (result.status === "stale") return authError(403,"FRESH_MFA_REQUIRED","Verify an authenticator code within five minutes before downloading your account archive.");
    if (result.status === "too_large") return authError(413,"EXPORT_TOO_LARGE","The account exceeds the archive limit. Ask the local operator for help with a full export.");
    const contents = JSON.stringify(result.data);
    if (Buffer.byteLength(contents) > 3 * MAX_FILE_BYTES) return authError(413,"EXPORT_TOO_LARGE","The account exceeds the archive limit. Ask the local operator for help with a full export.");
    return new Response(contents,{ headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "Content-Disposition": 'attachment; filename="netlore-account.json"' } });
  } catch (error) {
    if (error instanceof TransferConflict) return authError(413,"EXPORT_TOO_LARGE","The library exceeds the archive limit. Ask the local operator for help with a full export.");
    return authError(503,"EXPORT_UNAVAILABLE","The account archive is temporarily unavailable.");
  }
}
