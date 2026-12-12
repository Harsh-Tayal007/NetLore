import { hallOfFameHref, hallOfFameLimit } from "../../../../modules/archive/rankings";

export function GET(request: Request) {
  const limits = new URL(request.url).searchParams.getAll("limit");
  const limit = hallOfFameLimit(limits.length === 1 ? limits[0] : undefined);
  return new Response(null, { status: 308, headers: { Location: hallOfFameHref(limit) } });
}
