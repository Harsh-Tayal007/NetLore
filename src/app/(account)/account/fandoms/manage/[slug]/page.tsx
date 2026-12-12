import { notFound, redirect } from "next/navigation";
import { EmptyState } from "../../../../../../components/ui/empty-state";
import { currentContributor } from "../../../../../../modules/contributors/session";
import { fandomSlug } from "../../../../../../modules/fandoms/input";
import { fandomStaff } from "../../../../../../modules/fandoms/repository";
import { FandomManagementRecord } from "../../../../../admin/fandoms/workspace";

export default async function AssignedFandom({ params, searchParams }: PageProps<"/account/fandoms/manage/[slug]">) {
  const session = await currentContributor();
  if (!session) redirect("/login");
  const slug = fandomSlug.safeParse((await params).slug).data;
  if (!slug) notFound();
  const data = await fandomStaff(session.runtime.pool, session.id, slug, null, true).catch(() => undefined);
  if (data === null) notFound();
  const query = await searchParams;
  return data ? <FandomManagementRecord data={data} scoped outcome={query.outcome} preview={query.preview === "1"} />
    : <EmptyState message="This assignment is temporarily unavailable." />;
}
