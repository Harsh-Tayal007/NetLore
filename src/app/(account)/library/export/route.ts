import { handleExport } from "../../../../modules/library/transfer-requests";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";

export function GET(request: Request) {
  return handleExport(request, getAuthRuntime());
}
