import { withOwner } from "../../../../../db/database";
import { readMutualArchive } from "../../../../../modules/mutuals/repository";
import { mutualTransferBytes, parseMutualTransfer } from "../../../../../modules/mutuals/transfer";
import { platformContext } from "../../../../../modules/platform/access";
import { getAuthRuntime } from "../../../../../modules/platform/auth/runtime";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
const issue = (body: string, status: number) => new Response(body, { status, headers });

export async function POST(request: Request) {
  try {
    const app = getAuthRuntime();
    if (!app) return issue("Mutuals export is temporarily unavailable.", 503);
    if (request.headers.get("origin") !== app.origin) return issue("Open the form from NetLore.",403);
    const active = await app.auth.api.getSession({ headers: request.headers });
    if (!active) return issue("Sign in to export Mutuals.",401);
    const proof = await platformContext(app.pool, active.session.id);
    if (proof?.mfa_method !== "totp" || !proof.verified_at || Date.now() - proof.verified_at.getTime() >= 300_000)
      return issue("Verify your authenticator from Account security before downloading.",403);
    const data = await withOwner(app.db, active.user.id, (tx) => readMutualArchive(tx, active.user.id));
    const contents = JSON.stringify({ schemaVersion: 1, ...data });
    if (Buffer.byteLength(contents) > mutualTransferBytes) return issue("Use the full account archive for larger workspaces.", 413);
    try { parseMutualTransfer(contents); }
    catch { return issue("Use the full account archive for records outside the portable import limits.", 413); }
    return new Response(contents, { headers: { ...headers, "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="netlore-mutuals.json"' } });
  } catch { return issue("Mutuals export is temporarily unavailable.",503); }
}
