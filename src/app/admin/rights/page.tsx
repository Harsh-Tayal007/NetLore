import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Card } from "../../../components/ui/card";
import { EmptyState } from "../../../components/ui/empty-state";
import { InfoTip } from "../../../components/ui/info-tip";
import { PageHeader } from "../../../components/ui/page-header";
import { contributorMessage } from "../../../modules/contributors/messages";
import { readRightsRequests } from "../../../modules/platform/release/rights";
import { currentStaff } from "../session";
import { RightsDecisionForm } from "./decision-form";
import { StaffNotice, WorkflowStatus } from "../staff-panels";

export default async function AdminRights({ searchParams }: { searchParams: Promise<{ outcome?: string; after?: string }> }) {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  if (staff.role !== "owner" && staff.role !== "admin") notFound();
  const query = await searchParams;
  const after = z.uuid().safeParse(query.after).data ?? null;
  const entries = await readRightsRequests(staff.settings.pool,staff.sessionId,true,after).catch(() => null);
  const message = query.outcome === "hidden" ? "Resource hidden from the public directory." : query.outcome === "restored" ? "Resource restored to the public directory."
    : contributorMessage(query.outcome);
  return <section className="staff-content-card space-y-4">
    <PageHeader title="Rights requests" info={<InfoTip topic="staff.rights-requests" />} />
    {message && <StaffNotice announce>{message}</StaffNotice>}
    {!entries ? <EmptyState message="The queue is temporarily unavailable." /> : entries.length ? <ul className="space-y-3">
      {entries.slice(0,25).map((item) => <li key={item.id}><Card as="article" className="space-y-3 wrap-anywhere">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-section font-semibold">{item.slug} · {item.kind}</h2><WorkflowStatus value={item.state} />
        </header>
        <time dateTime={item.createdAt} className="font-mono text-evidence text-ink-muted">{item.createdAt.slice(0, 10)}</time>
        <p className="whitespace-pre-wrap">{item.details}</p>
        {item.canReview ? <RightsDecisionForm id={item.id} restores={item.kind === "appeal" && item.previousEffect === "hidden"} />
          : <StaffNotice>A different reviewer must decide this request.</StaffNotice>}
      </Card></li>)}
    </ul> : <EmptyState message="No pending requests or appeals." />}
    {entries && entries.length > 25 && <Link className="button" href={`/admin/rights?after=${entries[24].id}`}>Next page</Link>}
  </section>;
}
