import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Card } from "../../../../components/ui/card";
import { InfoTip } from "../../../../components/ui/info-tip";
import { PageHeader } from "../../../../components/ui/page-header";
import { SectionHeader } from "../../../../components/ui/section-header";
import { Timeline } from "../../../../components/ui/timeline";
import { directoryUrl } from "../../../../modules/directory/input";
import type { Snapshot } from "../../../../modules/editorial/input";
import { editorialMessage, publicationReason } from "../../../../modules/editorial/messages";
import { reviewDetail } from "../../../../modules/editorial/repository";
import { reviewResource } from "../../editorial-actions";
import { currentStaff } from "../../session";
import { StaffNotice, WorkflowStatus } from "../../staff-panels";
import { StaffSubmit } from "../../staff-submit";
import { ReviewDecisionForm } from "../review-decision-form";
import { ReviewQueue, reviewFilter, reviewQueueHref, type ReviewQuery } from "../review-queue";

function EvidenceLink({ url }: { url: string }) {
  const parsed = directoryUrl(url);
  return parsed ? <a href={parsed.href} rel="noreferrer" className="text-link underline">{parsed.href}</a> : <span>{url}</span>;
}

function RecordFields({ record }: { record: Snapshot }) {
  return <dl className="staff-details wrap-anywhere">
    <div><dt className="font-medium">Title</dt><dd>{record.title}</dd></div>
    <div><dt className="font-medium">Canonical URL</dt><dd><EvidenceLink url={record.canonicalUrl} /></dd></div>
    <div><dt className="font-medium">Description</dt><dd>{record.description}</dd></div>
    <div><dt className="font-medium">Categories</dt><dd>{record.categories.join(", ")}</dd></div>
    <div><dt className="font-medium">Claims and evidence</dt><dd>{record.claims.length ? <ul className="space-y-2">
      {record.claims.map((claim, index) => <li key={index} className="staff-evidence">
        <div className="flex flex-wrap items-center gap-2"><strong>{claim.type}</strong><WorkflowStatus value={claim.status} /></div>
        <time className="font-mono text-evidence text-ink-muted" dateTime={claim.observedAt}>{claim.observedAt}</time>
        <p>{claim.value}</p><EvidenceLink url={claim.evidenceUrl} />
      </li>)}
    </ul> : "No evidence claims"}</dd></div>
    <div><dt className="font-medium">Alternatives</dt><dd>{record.alternatives.length ? <ul className="list-disc pl-5">
      {record.alternatives.map(({ slug, reason }) => <li key={slug}>{slug} · {reason}</li>)}
    </ul> : "None"}</dd></div>
  </dl>;
}

function changedFields(before: Snapshot, after: Snapshot) {
  return ([ ["title", "Title"], ["canonicalUrl", "Canonical URL"], ["description", "Description"],
    ["categories", "Categories"], ["claims", "Claims and evidence"], ["alternatives", "Alternatives"] ] as const)
    .filter(([field]) => JSON.stringify(before[field]) !== JSON.stringify(after[field])).map(([, label]) => label);
}

export default async function ProposalReview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<ReviewQuery> }) {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success || staff.role === "moderator") notFound();
  const item = await reviewDetail(staff.settings.pool, staff.sessionId, id.data).catch(() => undefined);
  if (item === null) notFound();
  if (!item) return <p>This proposal could not be loaded.</p>;
  const stale = item.state === "pending" && item.baseRevision !== item.currentRevision;
  const changed = item.base ? changedFields(item.base, item.payload) : [];
  const query = await searchParams;
  const status = editorialMessage(query.outcome);
  const filter = reviewFilter(query, item.state);
  return <div className="staff-review-workspace">
    <ReviewQueue staff={staff} filter={filter} selected={item.id} />
    <div className="min-w-0 space-y-4">
      <div className="staff-review-toolbar">
        <Link href={reviewQueueHref(filter)} className="button button--ghost" prefetch={false}>Back to review queue</Link>
        <WorkflowStatus value={item.state} />
      </div>
      <PageHeader title={`Review ${item.payload.title}`} />
      <Card variant="raised" className="space-y-3">
        <dl className="staff-metadata">
          <div><dt>Proposed by</dt><dd>{item.proposer}</dd></div>
          <div><dt>Base</dt><dd>{item.baseRevision === null ? "New resource" : `Revision ${item.baseRevision}`}</dd></div>
          {item.currentRevision !== null && <div><dt>Current revision</dt><dd>{item.currentRevision}</dd></div>}
          {item.revertRevision !== null && <div><dt>Revert to revision</dt><dd>{item.revertRevision}</dd></div>}
          {item.base && <div><dt>Changed fields</dt><dd>{changed.length ? changed.join(", ") : "None"}</dd></div>}
        </dl>
        {item.highRisk && <StaffNotice tone="warning">Two independent approvals are required.</StaffNotice>}
        {item.canRejectUnchanged
          ? <StaffNotice>This proposal matches its base revision. You can reject it without changing the published resource.</StaffNotice>
          : stale && <StaffNotice tone="warning">The base revision is stale. The proposer must submit a new proposal.</StaffNotice>}
        {!stale && !item.canPublish && item.state === "pending" && item.publicationStatus &&
          <StaffNotice>{publicationReason(item.publicationStatus, item.highRisk)}</StaffNotice>}
        {status && <StaffNotice announce>{status}</StaffNotice>}
      </Card>
      <div className={`staff-comparison${item.base ? " staff-comparison--paired" : ""}`}>
        {item.base && <Card as="section" variant="subtle" className="space-y-3"><SectionHeader title="Base revision" /><RecordFields record={item.base} /></Card>}
        <Card as="section" className="space-y-3"><SectionHeader title="Proposed revision" /><RecordFields record={item.payload} /></Card>
      </div>
      {(item.canReview || item.canPublish || item.canRejectUnchanged) && <Card as="section" className="space-y-3">
        <SectionHeader title="Review decision" action={<InfoTip topic="staff.review-queue" />} />
        {item.canReview && !stale && <form action={reviewResource}>
          <input type="hidden" name="id" value={item.id} /><input type="hidden" name="base" value={item.baseRevision ?? ""} /><input type="hidden" name="reason" value="" />
          <StaffSubmit name="decision" value={item.assignedToMe ? "release" : "claim"}>{item.assignedToMe ? "Release proposal" : "Claim proposal"}</StaffSubmit>
        </form>}
        <ReviewDecisionForm id={item.id} base={item.baseRevision} stale={stale} canPublish={item.canPublish} canReject={item.canReview || !!item.canRejectUnchanged}
          highRisk={item.highRisk} reasonRequired={item.reasonRequired} />
      </Card>}
      {!item.canReview && !item.canPublish && !item.canRejectUnchanged && !item.publicationStatus && item.state === "pending" && <StaffNotice>
        {item.assigned && !item.assignedToMe ? "Another reviewer has claimed this item." : "Check the publishing policy and the permissions for this proposal."}
      </StaffNotice>}
      {item.decisions.length > 0 && <Card as="section" className="space-y-3">
        <SectionHeader title="Review history" />
        <Timeline items={item.decisions.map((row) => ({
          id: row.reviewer, title: row.decision === "approve" ? "Approval recorded" : "Rejection recorded",
          icon: "shield", at: row.at, description: <p className="text-meta text-ink-muted">{row.reviewer}</p>,
          details: <p className="whitespace-pre-wrap">{row.reason}</p>,
        }))} />
      </Card>}
    </div>
  </div>;
}
