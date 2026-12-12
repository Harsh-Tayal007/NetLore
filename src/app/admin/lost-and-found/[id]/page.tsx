import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { LostForm } from "../../../../components/lost-form";
import { LostSource } from "../../../../components/lost-record";
import { Button } from "../../../../components/ui/button";
import { Card } from "../../../../components/ui/card";
import { EmptyState } from "../../../../components/ui/empty-state";
import { Field } from "../../../../components/ui/field";
import { PageHeader } from "../../../../components/ui/page-header";
import { lostDecisions, lostKinds, lostPath, type LostReview } from "../../../../modules/lost/input";
import { lostReviewRecord } from "../../../../modules/lost/repository";
import { decideLost } from "../../../lost-actions";
import { currentStaff } from "../../session";
import { canManagePlatform } from "../../staff-links";

function DecisionForm({ id, version, actions, lead }: { id: string; version: number; actions: LostReview["action"][]; lead?: string }) {
  return <LostForm action={decideLost}>
    <input type="hidden" name="id" value={id} />
    <input type="hidden" name="version" value={version} />
    <input type="hidden" name="lead" value={lead ?? ""} />
    <Field label="Review note"><textarea name="note" className="input" rows={2} required maxLength={600} /></Field>
    <div className="flex flex-wrap gap-2">{actions.map((action) => <Button key={action} type="submit" name="action" value={action}>{lostDecisions[action]}</Button>)}</div>
  </LostForm>;
}

export default async function LostReviewPage({ params }: PageProps<"/admin/lost-and-found/[id]">) {
  const id = z.uuid().safeParse((await params).id).data;
  const staff = await currentStaff();
  if (!id || staff.state!=="ready" || !canManagePlatform(staff.role)) notFound();
  const item = await lostReviewRecord(staff.settings.pool,staff.sessionId,id).catch(() => undefined);
  if (item === null) notFound();
  if (!item) return <EmptyState message="This review is temporarily unavailable." />;
  const actions: LostReview["action"][] = item.state==="pending" ? ["publish","reject"]
    : item.state==="rejected" || item.state==="withdrawn" ? []
    : item.state==="closed" ? ["reopen","withdraw"]
    : [...(item.state==="found" || item.state==="unresolved" ? ["reopen"] as const : []),
      ...(item.state!=="unresolved" ? ["unresolved"] as const : []),"closed","withdraw"];
  const open = ["searching","possible_match","unresolved"].includes(item.state);
  return <section className="space-y-4 max-w-reading">
    <Link className="record-title-link" href={`/admin${lostPath}`}>Back to review queue</Link>
    <PageHeader title={item.title} description={`${lostKinds[item.kind]} · ${item.state.replaceAll("_"," ")} · Revision ${item.version}`} />
    <Card className="space-y-3">
      <p className="whitespace-pre-wrap wrap-anywhere">{item.description}</p>
      {item.approximate && <p>Approximate date {item.approximate}</p>}
      {item.tags.length>0 && <p>{item.tags.join(", ")}</p>}
      <LostSource url={item.original_url} label="Original URL" /><LostSource url={item.evidence_url} label="Request evidence" />
      {item.archive_slug && <Link className="record-title-link" href={`/archive/${item.archive_slug}`}>Referenced Archive entry</Link>}
      {item.review_note && <p className="whitespace-pre-wrap">{item.review_note}</p>}
      {item.own ? <p>An independent owner or admin must review this request.</p> : actions.length>0 && <>
        <p className="text-meta text-ink-muted">Notes on published decisions are public. Leave out personal information.</p>
        <DecisionForm key={item.version} id={id} version={item.version} actions={actions} />
      </>}
    </Card>
    {item.leads.length>0 && <section className="space-y-2" aria-label="Contributed evidence">
      <h2 className="text-subhead font-semibold">Contributed evidence</h2>
      {item.leads.map((lead) => <Card className="space-y-2" key={`${lead.id}:${item.version}`}>
        <p className="whitespace-pre-wrap wrap-anywhere">{lead.detail}</p>
        <LostSource url={lead.evidence_url} label="Evidence" /><LostSource url={lead.snapshot_url} label="Proposed archived version" />
        {lead.resource_slug && <p><Link className="record-title-link" href={`/resources/${lead.resource_slug}`}>Proposed published resource</Link></p>}
        {lead.archive_slug && <p><Link className="record-title-link" href={`/archive/${lead.archive_slug}`}>Proposed Archive record</Link></p>}
        {(item.own || lead.own) ? <p>An independent owner or admin must review this suggestion.</p> : open &&
          <DecisionForm id={id} version={item.version} lead={lead.id}
            actions={lead.state==="accepted" ? ["found"] : ["possible_match","found","reject_lead"]} />}
      </Card>)}
    </section>}
    {item.history.length>0 && <Card as="section" className="space-y-2" aria-label="Review history">
      <h2 className="text-subhead font-semibold">Review history</h2>
      <ul className="record-list">{item.history.map((event,index) => <li className="record-row" key={`${event.at}:${index}`}>
        <span>{lostDecisions[event.action]}</span><time dateTime={event.at}>{event.at.slice(0,10)}</time>
      </li>)}</ul>
    </Card>}
  </section>;
}
