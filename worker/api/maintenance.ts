import { Pool } from "pg";
import { databaseUrl } from "../../src/modules/platform/auth/config";
import { workerRole } from "../queue";
import { scheduledBatch } from "../scheduled";

// The schedule/v1beta private trigger is the security boundary. Never expose
// this handler as an HTTP route. Event headers alone cannot authenticate HTTP.
export async function POST(request: Request) {
  const h = request.headers;
  const tick = new Date(h.get("ce-vssscheduledat") ?? "");
  if (process.env.VERCEL_ENV !== "production" || process.env.NETLORE_WORKER_MODE !== "scheduled"
    || process.env.DATABASE_URL || process.env.MIGRATION_DATABASE_URL || process.env.BETTER_AUTH_SECRET
    || process.env.NETLORE_FETCH_TOKEN || process.env.NETLORE_FETCH_EGRESS_VERIFIED === "1"
    || process.env.NETLORE_NETWORK_TOOLS_ENABLED === "1"
    || request.method !== "POST" || h.get("ce-type") !== "com.vercel.schedule.v1beta"
    || h.get("ce-specversion") !== "1.0" || !h.get("ce-id") || !h.get("ce-source") || !h.get("ce-vssscheduleid")
    || h.get("ce-vssschedulename") !== "maintenance" || h.get("ce-vssschedulesource") !== "static"
    || h.get("ce-vssnamespace") !== "default" || !Number.isFinite(tick.getTime())) {
    return new Response(null, { status: 403 });
  }
  let pool: Pool | undefined;
  try {
    const connectionString = databaseUrl(process.env.WORKER_DATABASE_URL, workerRole);
    if (!new URL(connectionString).hostname.endsWith(".neon.tech")) throw new Error("Invalid target");
    pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 8000,
      statement_timeout: 4000, query_timeout: 5500, application_name: "netlore-scheduled" });
    const result = await scheduledBatch(pool, tick);
    return new Response(null, { status: result === "busy" ? 503 : 200 });
  } catch {
    return new Response(null, { status: 503 });
  } finally {
    await pool?.end();
  }
}
