import { notFound } from "next/navigation";
import { EmptyState } from "../../../../components/ui/empty-state";
import { fandomSlug } from "../../../../modules/fandoms/input";
import { fandomStaff } from "../../../../modules/fandoms/repository";
import { currentStaff } from "../../session";
import { canManagePlatform } from "../../staff-links";
import { FandomManagementRecord } from "../workspace";

export default async function AdminFandom({ params, searchParams }: PageProps<"/admin/fandoms/[slug]">) {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  if (!canManagePlatform(staff.role) && staff.role !== "editor") notFound();
  const slug = fandomSlug.safeParse((await params).slug).data;
  if (!slug) notFound();
  const data = await fandomStaff(staff.settings.pool, staff.sessionId, slug, null, false).catch(() => undefined);
  if (data === null) notFound();
  const query = await searchParams;
  return data ? <FandomManagementRecord data={data} outcome={query.outcome} preview={query.preview === "1"} />
    : <EmptyState message="This fandom could not be loaded." />;
}
