import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "../../../../../components/ui/empty-state";
import { PageHeader } from "../../../../../components/ui/page-header";
import { currentContributor } from "../../../../../modules/contributors/session";
import { fandomSlug } from "../../../../../modules/fandoms/input";
import { fandomStaff } from "../../../../../modules/fandoms/repository";
import { FandomManagementIndex } from "../../../../admin/fandoms/workspace";

export default async function AssignedFandoms({ searchParams }: PageProps<"/account/fandoms/manage">) {
  const session = await currentContributor();
  if (!session) redirect("/login");
  const query = await searchParams;
  const after = fandomSlug.safeParse(query.after).data;
  const { pool } = session.runtime;
  const data = await fandomStaff(pool, session.id, null, after ?? null, true).catch(() => undefined);
  if (data) return <div className="space-y-4">
    <Link className="button" href="/account/fandoms/reports">Assigned community reports</Link>
    <FandomManagementIndex data={data} scoped after={after} outcome={query.outcome} />
  </div>;
  return <section className="space-y-4">
    <PageHeader title="Assigned fandoms" />
    <EmptyState message={data === null ? "You have no fandom moderation assignments." : "Fandom assignments are temporarily unavailable."} />
  </section>;
}
