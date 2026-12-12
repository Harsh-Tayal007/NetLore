import { authUnavailable, handleAuthPost } from "../../../../modules/platform/auth/requests";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";

export const runtime = "nodejs";

export function POST(request: Request) {
  const settings = getAuthRuntime();
  return settings ? handleAuthPost(request, settings.auth, settings) : authUnavailable();
}
