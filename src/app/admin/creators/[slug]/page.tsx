import Link from "next/link";
import { notFound } from "next/navigation";
import { CreatorProfile } from "../../../../components/creator-profile";
import { Card } from "../../../../components/ui/card";
import { Disclosure } from "../../../../components/ui/disclosure";
import { PageHeader } from "../../../../components/ui/page-header";
import { creatorHasUnavailableLinks, creatorStaff,type CreatorDraft } from "../../../../modules/creators/repository";
import { directorySlug } from "../../../../modules/directory/input";
import { currentStaff } from "../../session";
import { CreatorDecision,CreatorForm } from "../form";

export default async function CreatorEditor({params,searchParams}:PageProps<"/admin/creators/[slug]">) {
  const staff=await currentStaff();
  if(staff.state!=="ready" || staff.role==="moderator") notFound();
  const slug=directorySlug.safeParse((await params).slug).data;
  if(!slug) notFound();
  const data=await creatorStaff<CreatorDraft>(staff.settings.pool,staff.sessionId,slug).catch(()=>undefined);
  if(data===null) notFound();
  if(!data) return <p>Creator could not be loaded.</p>;
  const query=await searchParams;
  const path="/admin/creators/"+slug;
  if(query.preview==="1") return <section className="space-y-3">
    <p className="staff-notice">Draft preview · Revision {data.head}</p><Link className="button" href={path}>Return to editor</Link><CreatorProfile entry={data} preview />
  </section>;
  const missingLinks = data.canPublish && await creatorHasUnavailableLinks(staff.settings.pool, data).catch(() => true);
  return <section className="staff-content-card space-y-3">
    <Link href="/admin/creators" className="button">Creator management</Link>
    <PageHeader title={data.title} description={data.state + " · Draft head " + data.head} />
    {query.published==="1" ? <p role="status">Creator published.</p> : query.saved==="1" && <p role="status">Change saved.</p>}
    <div className="archive-filterbar"><Link className="button" href={path+"?preview=1"}>Preview draft</Link>
      {data.state==="published" && <Link className="button" href={"/creators/"+slug}>View public profile</Link>}</div>
    <Card className="space-y-3">
      {data.current!==data.head && !data.canPublish && <p>Check your publishing role and the current editorial policy.</p>}
      {missingLinks && <p>Publish or replace unavailable linked records before publishing this revision.</p>}
      {data.canPublish && !missingLinks && <CreatorDecision data={data} operation="publish" />}
      {data.canWithdraw && data.state==="published" && <Disclosure label="Withdraw"><CreatorDecision data={data} operation="withdraw" /></Disclosure>}
    </Card>
    <Disclosure label="Edit next revision"><CreatorForm data={data} key={data.head} /></Disclosure>
  </section>;
}
