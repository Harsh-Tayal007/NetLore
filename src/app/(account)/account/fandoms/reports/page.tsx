import { notFound, redirect } from "next/navigation";
import { currentContributor } from "../../../../../modules/contributors/session";
import { readCommunityQueue } from "../../../../../modules/moderation/repository";
import { ReportWorkspace, reviewFilters } from "../../../../admin/reports/workspace";

export default async function ScopedReports({ searchParams }: PageProps<"/account/fandoms/reports">) {
  const session = await currentContributor();
  if (!session) redirect("/login");
  const query = await searchParams;
  const filters = reviewFilters(query);
  const rows = await readCommunityQueue(session.runtime.pool,session.id,true,filters).catch(() => undefined);
  if (rows===null) notFound();
  return <ReportWorkspace rows={rows ?? null} filters={filters} outcome={query.outcome} scoped />;
}
