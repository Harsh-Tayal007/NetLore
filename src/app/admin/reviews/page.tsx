import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "../../../components/ui/card";
import { fandomSlug } from "../../../modules/fandoms/input";
import { pendingFandomAssociations } from "../../../modules/fandoms/repository";
import { EmptyState } from "../../../components/ui/empty-state";
import { InfoTip } from "../../../components/ui/info-tip";
import { PageHeader } from "../../../components/ui/page-header";
import { editorialMessage } from "../../../modules/editorial/messages";
import { BatchReviewLink } from "../content-onboarding/review-link";
import { currentStaff } from "../session";
import { canManagePlatform } from "../staff-links";
import { StaffNotice } from "../staff-panels";
import { ReviewQueue, reviewFilter, type ReviewQuery } from "./review-queue";

export default async function Reviews({ searchParams }: { searchParams: Promise<ReviewQuery> }) {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  if (staff.role === "moderator") notFound();
  const params = await searchParams;
  const message = editorialMessage(params.outcome);
  const filter = reviewFilter(params);
  const after = fandomSlug.safeParse(params.fandomAfter).data;
  const links = filter.state === "pending"
    ? await pendingFandomAssociations(staff.settings.pool, staff.sessionId, after).catch(() => null) : null;
  const count = links?.count;
  return <div className="space-y-4">
    <PageHeader title="Review queue" info={<InfoTip topic="staff.review-queue" />}
      actions={canManagePlatform(staff.role) && <BatchReviewLink module="resources" />} />
    {message && <StaffNotice announce>{message}</StaffNotice>}
    {filter.state === "pending" && <Card as="section" id="pending-associations" className="space-y-3 scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-subhead font-semibold">Pending Fandom associations{count !== undefined && ` · ${count}`}
          {(after || links?.next) && " on this page"}</h2>
        {canManagePlatform(staff.role) && <Link className="button" href="/admin/content?view=review&module=associations">Review imported links in bulk</Link>}
      </div>
      {!links ? <p role="status">Fandom approvals are temporarily unavailable.</p> : !count
        ? <p>No pending links for these fandoms.</p>
        : <details><summary className="cursor-pointer">Review Resource and Archive links by fandom</summary>
          <ul className="record-list">{links.rows.map((row) => <li key={row.slug} className="record-row">
            <Link className="link wrap-anywhere" href={`/admin/fandoms/${row.slug}#fandom-associations`} prefetch={false}>{row.title}</Link>
            <span className="text-meta">{row.pending} pending · {row.approvable} eligible</span>
          </li>)}</ul></details>}
      {after && <Link className="button" href="/admin/reviews#pending-associations">First fandoms</Link>}
      {links?.next && <Link className="button" href={`/admin/reviews?fandomAfter=${links.next}#pending-associations`}>Next fandoms</Link>}
    </Card>}
    <div className="staff-review-workspace">
      <ReviewQueue staff={staff} filter={filter} />
      <div className="staff-review-placeholder"><EmptyState message="Choose a proposal to compare revisions and review its evidence." /></div>
    </div>
  </div>;
}
