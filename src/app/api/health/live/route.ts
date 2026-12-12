import { healthResponse } from "../../../../modules/platform/health";

export function GET() {
  return healthResponse(true);
}
