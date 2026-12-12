import { handleImport } from "../../../../../modules/library/transfer-requests";
import { getAuthRuntime } from "../../../../../modules/platform/auth/runtime";

export function POST(request: Request) {
  return handleImport(request, getAuthRuntime());
}
