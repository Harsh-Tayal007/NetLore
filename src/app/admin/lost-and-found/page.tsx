import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Card } from "../../../components/ui/card";
import { EmptyState } from "../../../components/ui/empty-state";
import { PageHeader } from "../../../components/ui/page-header";
import { lostKinds, lostPath } from "../../../modules/lost/input";
import { lostQueue } from "../../../modules/lost/repository";
import { currentStaff } from "../session";
import { canManagePlatform } from "../staff-links";

const path = `/admin${lostPath}`;

export default async function LostQueue({ searchParams }: PageProps<"/admin/lost-and-found">) {
  const staff = await currentStaff();
  if (staff.state!=="ready" || !canManagePlatform(staff.role)) notFound();
  const query = await searchParams;
  const pending = query.view !== "all";
  const after = z.uuid().safeParse(query.after).data ?? null;
  const page = await lostQueue(staff.settings.pool,staff.sessionId,after,pending).catch(() => null);
  return <section className="space-y-3">
    <PageHeader title="Lost & Found review" description="Review new requests and evidence from contributors." />
    <nav className="fandom-tabs" aria-label="Review queue views">
      <Link className="directory-tab" href={path} aria-current={pending ? "page" : undefined}>Awaiting review</Link>
      <Link className="directory-tab" href={`${path}?view=all`} aria-current={pending ? undefined : "page"}>All requests</Link>
    </nav>
    {!page ? <EmptyState message="The review queue is temporarily unavailable." /> : page.rows.length ? <Card>
      <ul className="record-list">{page.rows.map(({ id,title,kind,state,pending_leads }) => <li className="record-row" key={id}>
        <div><Link href={`${path}/${id}`} className="record-title-link">{title}</Link><p className="text-meta text-ink-muted">{lostKinds[kind]}</p></div>
        <span className="capitalize">{state.replaceAll("_"," ")} · {pending_leads} pending suggestions</span>
      </li>)}</ul>
    </Card> : <EmptyState message="There are no requests on this page." />}
    {page?.next && <Link href={`${path}?view=${pending ? "pending" : "all"}&after=${page.next}`} className="button">Next page</Link>}
  </section>;
}
