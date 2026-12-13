import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { databaseReady, healthResponse } from "../../../../modules/platform/health";

export const runtime = "nodejs";

export async function GET() {
  try {
    const required = process.env.NETLORE_REQUIRE_WORKER === "1" || process.env.NETLORE_WORKER_MODE === "scheduled";
    return healthResponse(await databaseReady(getAuthRuntime()?.pool ?? null, required));
  } catch {
    return healthResponse(false);
  }
}
