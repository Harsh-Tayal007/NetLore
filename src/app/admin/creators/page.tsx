import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Card } from "../../../components/ui/card";
import { PageHeader } from "../../../components/ui/page-header";
import { creatorStaff } from "../../../modules/creators/repository";
import { directorySlug } from "../../../modules/directory/input";
import { BatchReviewLink } from "../content-onboarding/review-link";
import { currentStaff } from "../session";
import { canManagePlatform } from "../staff-links";
import { CreatorForm } from "./form";

export default async function CreatorManagement({ searchParams }: PageProps<"/admin/creators">) {
  const staff=await currentStaff();
  if (staff.state!=="ready" || staff.role==="moderator") notFound();
  const params=await searchParams;
  if (params.create==="1") return <section className="staff-content-card space-y-3">
    <PageHeader title="Create creator" actions={<Link href="/admin/creators" className="button">Back to list</Link>} /><Card><CreatorForm /></Card>
  </section>;
  const query=typeof params.q==="string" ? params.q.trim().slice(0,120) : "";
  const state=z.enum(["draft","published","withdrawn"]).safeParse(params.state).data;
  const after=directorySlug.safeParse(params.after).data;
  const result=await creatorStaff<{ count:number; rows:{slug:string;title:string;state:string}[] }>(staff.settings.pool,staff.sessionId,null,query,state,after).catch(()=>null);
  return <section className="staff-content-card space-y-3">
    <PageHeader title="Creator management" actions={<>{canManagePlatform(staff.role) && <BatchReviewLink module="creators" />}
      <Link className="button button--primary" href="/admin/creators?create=1">Create creator</Link></>} />
    <form action="/admin/creators" className="archive-filterbar"><label>Search<input className="input" name="q" maxLength={120} defaultValue={query} /></label>
      <label>State<select className="input" name="state" defaultValue={state??""}><option value="">All</option><option value="draft">Draft</option><option value="published">Published</option><option value="withdrawn">Withdrawn</option></select></label>
      <button className="button">Filter</button></form>
    {!result ? <p>Creator management is temporarily unavailable.</p> : <>
      <p>{result.count} matching creators</p>
      <ul className="record-list">{result.rows.slice(0,25).map((row)=><li key={row.slug} className="record-row">
        <Link className="record-title-link" href={"/admin/creators/"+row.slug}>{row.title}</Link><span className="capitalize">{row.state} · {row.slug}</span>
      </li>)}</ul>
      {result.rows.length>25 && <Link className="button" href={"/admin/creators?" + new URLSearchParams({q:query,state:state??"",after:result.rows[24].slug})}>Next page</Link>}
    </>}
  </section>;
}
