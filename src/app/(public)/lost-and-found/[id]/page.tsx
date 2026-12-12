import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { LostForm } from "../../../../components/lost-form";
import { LostSource, LostStatusBadge, LostTags } from "../../../../components/lost-record";
import { Button } from "../../../../components/ui/button";
import { Card } from "../../../../components/ui/card";
import { EmptyState } from "../../../../components/ui/empty-state";
import { Field } from "../../../../components/ui/field";
import { PageHeader } from "../../../../components/ui/page-header";
import { PublishedShare } from "../../../../components/published-share";
import { currentContributor } from "../../../../modules/contributors/session";
import { lostKinds, lostPath } from "../../../../modules/lost/input";
import { lostAlternatives, readLost } from "../../../../modules/lost/repository";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { sendLostLead } from "../../../lost-actions";
import { sharedRecordMetadata } from "../../../../modules/sharing/metadata";

export const dynamic = "force-dynamic";
const load = cache(async (input: string) => {
  const id = z.uuid().safeParse(input).data;
  if (!id) return null;
  const runtime = getAuthRuntime();
  return runtime ? readLost(runtime.pool,id).catch(() => undefined) : undefined;
});

export async function generateMetadata({ params }: PageProps<"/lost-and-found/[id]">) {
  const item = await load((await params).id);
  if (item === null) notFound();
  return item ? sharedRecordMetadata({ kind:"lost",key:item.id },item.title,item.description)
    : { title:"Recovery request unavailable | NetLore",robots:{ index:false } };
}

export default async function LostDetail({ params }: PageProps<"/lost-and-found/[id]">) {
  const item = await load((await params).id);
  if (item === null) notFound();
  const runtime = getAuthRuntime();
  if (!item || !runtime) return <EmptyState message="This recovery request is temporarily unavailable." />;
  const id = item.id;
  const open = ["searching","possible_match","unresolved"].includes(item.status);
  const [alternatives, session] = await Promise.all([lostAlternatives(runtime.pool,id).catch(() => []),open ? currentContributor() : null]);
  return <article className="archive-workspace space-y-4">
    <Link className="record-title-link" href={lostPath}>Back to Lost & Found</Link>
    <PageHeader title={item.title} description={lostKinds[item.kind]} actions={<><LostStatusBadge status={item.status} />
      <PublishedShare record={{ kind:"lost",key:item.id }} title={item.title} /></>} />
    <Card className="space-y-3">
      <p className="whitespace-pre-wrap wrap-anywhere">{item.description}</p>
      {item.approximate && <p className="text-meta">Approximate date {item.approximate}</p>}
      <LostTags tags={item.tags} />
      <LostSource url={item.original_url} label="Original URL" />
      <LostSource url={item.evidence_url} label="Request evidence" />
      {item.archive_slug && <p>Related Archive entry <Link className="record-title-link" href={`/archive/${item.archive_slug}`}>{item.archive_title}</Link></p>}
    </Card>
    {item.review_note && <Card as="section" className="space-y-2" aria-label="Editorial update">
      <h2 className="text-subhead font-semibold">Editorial update</h2>
      {item.status === "unresolved" && item.lead_evidence && !item.resource_slug && !item.recovered_archive && !item.snapshot_url &&
        <p className="text-meta text-ink-muted">The published record linked in the previous decision is currently unavailable.</p>}
      <p className="whitespace-pre-wrap wrap-anywhere">{item.review_note}</p>
      {item.lead_detail && <p className="whitespace-pre-wrap wrap-anywhere">{item.lead_detail}</p>}
      <LostSource url={item.lead_evidence} label="Reviewed evidence" />
      <LostSource url={item.snapshot_url} label="Reviewed archived version" />
      {item.resource_slug && <p>Published resource <Link className="record-title-link" href={`/resources/${item.resource_slug}`}>{item.resource_title}</Link>
        {item.resource_health && <span className="block text-meta text-ink-muted">Recorded link status {item.resource_health}</span>}</p>}
      {item.recovered_archive && <p>Published Archive record <Link className="record-title-link" href={`/archive/${item.recovered_archive}`}>{item.recovered_archive_title}</Link></p>}
    </Card>}
    {alternatives.length > 0 && <Card as="section" className="space-y-2" aria-label="Documented alternatives">
      <h2 className="text-subhead font-semibold">Documented alternatives</h2>
      <ul className="record-list">{alternatives.map(({ slug,title,reason }) => <li key={`${slug}:${reason}`}>
        <Link href={`/resources/${slug}`} className="record-title-link">{title}</Link><p className="text-meta">{reason}</p>
      </li>)}</ul>
    </Card>}
    {open && <Card as="section" className="space-y-3" aria-label="Suggest a match">
      <h2 className="text-subhead font-semibold">Suggest a match</h2>
      {!session ? <Link href="/login" className="button">Sign in to contribute</Link> : <LostForm action={sendLostLead}>
        <input type="hidden" name="id" value={id} />
        <Field label="Public HTTPS evidence URL"><input className="input" name="evidence" type="url" required maxLength={2048} /></Field>
        <Field label="How does it match the original?"><textarea className="input" name="detail" required rows={3} minLength={12} maxLength={1200} /></Field>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Public archived version URL, if known"><input className="input" name="snapshot" type="url" maxLength={2048} /></Field>
          <Field label="Published Resource slug"><input className="input" name="resource" maxLength={80} /></Field>
          <Field label="Published Archive slug"><input className="input" name="archive" maxLength={80} /></Field>
        </div>
        <p className="text-meta text-ink-muted">Use public links without query strings or fragments. Staff review suggestions before publishing a match.</p>
        <Button kind="primary" type="submit">Send suggestion</Button>
      </LostForm>}
    </Card>}
  </article>;
}
