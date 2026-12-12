import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { databaseReady, healthResponse } from "../../../../modules/platform/health";

export const runtime = "nodejs";

export async function GET() {
  try {
    return healthResponse(await databaseReady(getAuthRuntime()?.pool ?? null, process.env.NETLORE_REQUIRE_WORKER === "1"));
  } catch {
    return healthResponse(false);
  }
}
