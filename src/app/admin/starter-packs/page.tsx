import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "../../../components/ui/card";
import { EmptyState } from "../../../components/ui/empty-state";
import { PageHeader } from "../../../components/ui/page-header";
import { directorySlug } from "../../../modules/directory/input";
import { packFandoms, staffPackTags, staffPacks } from "../../../modules/starter-packs/repository";
import { BatchReviewLink } from "../content-onboarding/review-link";
import { currentStaff } from "../session";
import { canManagePlatform } from "../staff-links";
import { PackForm } from "./form";

const path = "/admin/starter-packs";
export default async function StaffPacks({ searchParams }: PageProps<"/admin/starter-packs">) {
  const staff = await currentStaff();
  if (staff.state!=="ready" || staff.role==="moderator") notFound();
  const { pool } = staff.settings;
  const query = await searchParams;
  if (query.create==="1") {
    const options = await Promise.all([staffPackTags(pool,staff.sessionId),packFandoms(pool,true)]).catch(() => null);
    return <section className="space-y-4">
      <Link className="button" href={path}>Back to starter packs</Link>
      <PageHeader title="Create starter pack" />
      {options?.[0] ? <Card><PackForm tags={options[0]} fandoms={options[1]} /></Card>
        : <EmptyState message="Starter pack options are temporarily unavailable." />}
    </section>;
  }
  const after = directorySlug.safeParse(query.after).data;
  const rows = await staffPacks<{ slug: string; title: string; state: string }[]>(pool,staff.sessionId,null,after).catch(() => null);
  return <section className="space-y-4">
    <PageHeader title="Starter packs" actions={<>{canManagePlatform(staff.role) && <BatchReviewLink module="packs" />}
      <Link href={path+"?create=1"} className="button button--primary">Create pack</Link></>} />
    {rows?.length ? <Card><ul className="record-list">{rows.slice(0,24).map(({ slug,title,state }) => <li className="record-row" key={slug}>
      <Link className="record-title-link" href={path+"/"+slug}>{title}</Link><span className="capitalize">{state}</span>
    </li>)}</ul></Card> : <EmptyState message={rows ? "No starter packs on this page." : "Starter packs are temporarily unavailable."} />}
    <nav className="archive-filterbar" aria-label="Staff starter pack pages">
      {after && <Link className="button" href={path}>First page</Link>}
      {rows && rows.length>24 && <Link className="button" href={path+"?after="+rows[23].slug}>Next page</Link>}
    </nav>
  </section>;
}
