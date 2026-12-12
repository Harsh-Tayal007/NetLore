import { notFound } from "next/navigation";
import { readCommunityQueue } from "../../../modules/moderation/repository";
import { currentStaff } from "../session";
import { ReportWorkspace, reviewFilters } from "./workspace";

export default async function Reports({ searchParams }: PageProps<"/admin/reports">) {
  const staff = await currentStaff();
  if (staff.state !== "ready" || staff.role === "editor") notFound();
  const query = await searchParams;
  const filters = reviewFilters(query);
  const rows = await readCommunityQueue(staff.settings.pool,staff.sessionId,false,filters).catch(() => null);
  return <ReportWorkspace rows={rows} filters={filters} outcome={query.outcome} manager={staff.role==="owner" || staff.role==="admin"} />;
}
