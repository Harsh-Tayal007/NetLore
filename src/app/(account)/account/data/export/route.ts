import { getAuthRuntime } from "../../../../../modules/platform/auth/runtime";
import { handleAccountArchive } from "../../../../../modules/platform/release/account-requests";

export function POST(request: Request) {
  return handleAccountArchive(request,getAuthRuntime());
}
