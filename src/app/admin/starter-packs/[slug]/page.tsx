import Link from "next/link";
import { notFound } from "next/navigation";
import { StarterPackContent } from "../../../../components/starter-pack";
import { Card } from "../../../../components/ui/card";
import { Disclosure } from "../../../../components/ui/disclosure";
import { EmptyState } from "../../../../components/ui/empty-state";
import { PageHeader } from "../../../../components/ui/page-header";
import { directorySlug } from "../../../../modules/directory/input";
import { packFandoms, packHasUnavailableRecords, staffPackTags, staffPacks, type StaffPack } from "../../../../modules/starter-packs/repository";
import { currentStaff } from "../../session";
import { PackDecision, PackForm } from "../form";

export default async function StaffPackPage({ params, searchParams }: PageProps<"/admin/starter-packs/[slug]">) {
  const staff = await currentStaff();
  const slug = directorySlug.safeParse((await params).slug).data;
  if (staff.state!=="ready" || staff.role==="moderator" || !slug) notFound();
  const { pool } = staff.settings;
  const draft = await staffPacks<StaffPack>(pool,staff.sessionId,slug).catch(() => undefined);
  if (draft===null) notFound();
  if (!draft) return <EmptyState message="This draft is temporarily unavailable." />;
  const query = await searchParams;
  const path = "/admin/starter-packs/"+slug;
  const tags = await staffPackTags(pool,staff.sessionId).catch(() => null);
  if (query.preview==="1") return <section className="space-y-4">
    <p className="staff-notice">Draft preview · Revision {draft.head}</p>
    <Link className="button" href={path}>Return to editor</Link>
    <StarterPackContent pack={draft} tags={tags ?? []} preview />
  </section>;
  const fandoms = await packFandoms(pool,true).catch(() => null);
  const unavailable = packHasUnavailableRecords(draft);
  return <section className="space-y-4">
    <Link className="button" href="/admin/starter-packs">All starter packs</Link>
    <PageHeader title={draft.title} description={`Revision ${draft.head} · ${draft.state}`} />
    {query.published==="1" ? <p role="status">Starter Pack published.</p> : query.saved==="1" && <p role="status">Change saved.</p>}
    <div className="archive-filterbar">
      <Link className="button" href={path+"?preview=1"}>Preview draft</Link>
      {draft.state==="published" && <Link className="button" href={"/starter-packs/"+slug}>View published pack</Link>}
    </div>
    <Card className="space-y-3">
      {unavailable && <p role="status">Replace or remove unavailable records or fandoms before publication.</p>}
      {draft.head!==draft.current && !draft.canPublish && <p>Check your publishing role and the current editorial policy.</p>}
      {draft.canPublish && !unavailable && <PackDecision draft={draft} operation="publish" />}
      {draft.canWithdraw && <Disclosure label="Withdraw published pack"><PackDecision draft={draft} operation="withdraw" /></Disclosure>}
    </Card>
    {tags && fandoms ? <Disclosure label="Edit next revision"><PackForm key={draft.head} draft={draft} tags={tags} fandoms={fandoms} /></Disclosure>
      : <EmptyState message="Starter pack options are temporarily unavailable." />}
  </section>;
}
