import Link from "next/link";
import { LostForm } from "../../../components/lost-form";
import { LostCard } from "../../../components/lost-record";
import { Button } from "../../../components/ui/button";
import { Card } from "../../../components/ui/card";
import { Disclosure } from "../../../components/ui/disclosure";
import { EmptyState } from "../../../components/ui/empty-state";
import { Field } from "../../../components/ui/field";
import { PageHeader } from "../../../components/ui/page-header";
import { currentContributor } from "../../../modules/contributors/session";
import { directorySlug } from "../../../modules/directory/input";
import { directoryMetadata } from "../../../modules/directory/pages";
import { lostFilters, lostKinds, lostPath, lostStatuses } from "../../../modules/lost/input";
import { listLost, ownLostRequests } from "../../../modules/lost/repository";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";
import { sendLostRequest } from "../../lost-actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: PageProps<"/lost-and-found">) {
  return directoryMetadata(lostPath, "Lost & Found", "Find published recovery requests, source evidence, and reviewed matches.",
    Object.keys(await searchParams).length > 0);
}

export default async function LostPage({ searchParams }: PageProps<"/lost-and-found">) {
  const query = await searchParams;
  const mine = query.view === "mine";
  const filters = lostFilters.safeParse(Object.fromEntries(Object.keys(lostFilters.shape).map((key) => [key,query[key] || (key==="q" ? "" : undefined)])));
  const filtered = filters.success && Object.values(filters.data).some(Boolean);
  const runtime = getAuthRuntime();
  const session = await currentContributor();
  const page = !mine && filters.success && runtime ? await listLost(runtime.pool,filters.data).catch(() => null) : null;
  const requests = mine && session && await ownLostRequests(session.runtime.pool,session.id).catch(() => null);
  const archive = directorySlug.safeParse(query.archive).data;
  const next = new URLSearchParams();
  if (page?.next && filters.success) {
    for (const [key,value] of Object.entries(filters.data)) if (value) next.set(key,value);
    next.set("after",page.next);
  }
  return <section className="space-y-4">
    <PageHeader title="Lost & Found" description="Ask for help recovering missing websites, posts, services, and relocated resources. Published updates are reviewed by staff." />
    <nav className="fandom-tabs" aria-label="Lost and Found views">
      <Link href={lostPath} aria-current={mine ? undefined : "page"}>Browse requests</Link>
      {session && <Link href={`${lostPath}?view=mine`} prefetch={false} aria-current={mine ? "page" : undefined}>My requests</Link>}
      <Link href="/culture/graveyard">Internet Graveyard</Link>
    </nav>
    {mine ? requests ? requests.length ? <Card><ul className="record-list">
      {requests.map(({ id,title,state }) => <li className="record-row" key={id}>
        {state in lostStatuses ? <Link href={`${lostPath}/${id}`} className="record-title-link">{title}</Link> : <span>{title}</span>}
        <span className="text-meta text-ink-muted">{state in lostStatuses ? lostStatuses[state as keyof typeof lostStatuses] : state==="pending" ? "Awaiting review" : state==="rejected" ? "Rejected" : "Withdrawn"}</span>
      </li>)}
    </ul></Card> : <EmptyState message="You have no Lost & Found requests." />
      : session ? <EmptyState message="Your requests are temporarily unavailable." /> : <Link className="button" href="/login">Sign in to see your requests</Link> : <>
      <form action={lostPath} className="archive-filterbar glass-filterbar" role="search" aria-label="Search Lost and Found">
        <Field label="Search requests"><input className="input" type="search" name="q" maxLength={120} defaultValue={filters.data?.q} /></Field>
        <Field label="Kind"><select className="input" name="kind" defaultValue={filters.data?.kind ?? ""}>
          <option value="">All kinds</option>{Object.entries(lostKinds).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
        </select></Field>
        <Field label="Status"><select className="input" name="status" defaultValue={filters.data?.status ?? ""}>
          <option value="">All statuses</option>{Object.entries(lostStatuses).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
        </select></Field>
        <Field label="Tag"><input className="input" name="tag" maxLength={32} defaultValue={filters.data?.tag} /></Field>
        {archive && <input type="hidden" name="archive" value={archive} />}
        <Button kind="primary" type="submit">Search</Button><Link className="button button--ghost" href={lostPath}>Clear</Link>
      </form>
      {archive && <p className="text-meta">Requests linked to <Link className="record-title-link" href={`/archive/${archive}`}>this Archive entry</Link>.</p>}
      <Disclosure label="Submit a recovery request" open={query.submit==="1" || undefined}>
        {!session ? <Link className="button" href="/login">Sign in to submit</Link> : <LostForm action={sendLostRequest}>
          <p className="text-meta text-ink-muted">Include public evidence only. Do not include personal details, private links, or access tokens. A verified email or staff access is required.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Title"><input className="input" name="title" required minLength={3} maxLength={120} /></Field>
            <Field label="Kind"><select className="input" name="kind">{Object.entries(lostKinds).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
          </div>
          <Field label="What are you looking for?"><textarea className="input" name="description" rows={4} required minLength={12} maxLength={1600} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Original public URL"><input className="input" name="original" type="url" maxLength={2048} /></Field>
            <Field label="Public HTTPS evidence"><input className="input" name="evidence" type="url" maxLength={2048} /></Field>
            <Field label="Approximate date"><input className="input" name="approximate" placeholder="YYYY, YYYY-MM, or YYYY-MM-DD" maxLength={10} /></Field>
            <Field label="Tags, separated by commas"><input className="input" name="tags" maxLength={255} /></Field>
            <Field label="Published Archive slug"><input className="input" name="archive" defaultValue={archive} maxLength={80} /></Field>
          </div>
          <p className="text-meta text-ink-muted">Include an original URL, an evidence link, or an Archive entry. Remove query strings and fragments from URLs.</p>
          <Button kind="primary" type="submit">Send for review</Button>
        </LostForm>}
      </Disclosure>
      {!filters.success ? <EmptyState message="Check your search filters." /> : page ? page.rows.length ? <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="list">
        {page.rows.map((item) => <li className="min-w-0" key={item.id}><LostCard item={item} /></li>)}
      </ul> : <EmptyState message={filtered ? "No published recovery requests match these filters." : "There are no published recovery requests yet."}>
        <Link className="button" href={filtered ? lostPath : `${lostPath}?submit=1`}>
          {filtered ? "Reset request filters" : "Open the recovery request form"}
        </Link>
      </EmptyState> : <EmptyState message="Lost & Found is temporarily unavailable." />}
      {page?.next && <Link href={`${lostPath}?${next}`} className="button" prefetch={false}>Next page</Link>}
    </>}
  </section>;
}
