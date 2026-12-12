import Link from "next/link";
import { FandomIdentity, fandomIcon } from "../../../components/fandom-identity";
import { FandomCard } from "../../../components/fandom-card";
import { FandomFilterSheet } from "../../../components/fandom-filter-sheet";
import { FandomFollowForm } from "../../../components/fandom-follow-form";
import { FandomMasonry } from "../../../components/fandom-masonry";
import { Button } from "../../../components/ui/button";
import { z } from "zod";
import { Card } from "../../../components/ui/card";
import { EmptyState } from "../../../components/ui/empty-state";
import { Icon } from "../../../components/ui/icon";
import { InfoTip } from "../../../components/ui/info-tip";
import { SectionHeader } from "../../../components/ui/section-header";
import { directoryMetadata } from "../../../modules/directory/pages";
import { fandomFollowingHref, fandomHref, readFandomFilters } from "../../../modules/fandoms/input";
import { currentFandomViewer } from "../../../modules/fandoms/pages";
import { followedFandomIds, listFandoms, loadFollowedCards } from "../../../modules/fandoms/repository";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";

const description = "Explore curated communities and the published resources and Archive entries they bring together.";
export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: PageProps<"/fandoms">) {
  return directoryMetadata("/fandoms", "Fandoms", description, Object.keys(await searchParams).length > 0);
}

function FilterForm({ filters, tags }: { filters: ReturnType<typeof readFandomFilters>; tags: { slug: string; name: string }[] }) {
  return <form action="/fandoms" role="search" className="fandom-filter-form">
    {filters.category && <input type="hidden" name="category" value={filters.category} />}
    <label className="grid gap-1"><span>Search fandoms</span><input name="q" className="input" type="search" placeholder="Name, alias, or tag"
      maxLength={120} defaultValue={filters.query} aria-invalid={filters.invalidQuery || undefined}
      aria-describedby={filters.invalidQuery ? "fandom-query-error" : undefined} /></label>
    <label className="grid gap-1"><span>Tag</span><select className="input" name="tag" defaultValue={filters.tag ?? ""}>
      <option value="">All tags</option>
      {filters.tag && !tags.some(({ slug }) => slug === filters.tag) && <option value={filters.tag}>{filters.tag}</option>}
      {tags.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
    </select></label>
    <Button kind="primary" type="submit">Apply</Button>
  </form>;
}

function FollowStatus({ outcome }: { outcome: unknown }) {
  if (outcome === "updated") return <p className="fandom-feedback" role="status">Following preference saved.</p>;
  if (outcome === "unavailable") return <p className="fandom-feedback text-bad" role="status">The following preference could not be saved.</p>;
  return null;
}

async function Following({ after }: { after?: string }) {
  const viewer = await currentFandomViewer();
  if (!viewer) return <EmptyState message="Sign in to see the fandoms you follow.">
    <Link className="button button--primary" href="/login">Sign in</Link>
  </EmptyState>;
  const page = await loadFollowedCards(viewer.runtime.db, viewer.userId, after).catch(() => undefined);
  return <section className="space-y-3" aria-label="Followed fandoms">
    <SectionHeader title="Followed fandoms" description="Visible to your account" action={<Link className="button button--ghost" href="/account/fandoms">Manage follows</Link>} />
    {!page ? <EmptyState message="Followed fandoms are temporarily unavailable." /> : page.rows.length ? <FandomMasonry>
      {page.rows.map(({ entry, communityId }) => {
        const action = <FandomFollowForm id={communityId} title={entry?.title ?? "unavailable fandom"} followed compact fields={{ source: "following", after }} />;
        return entry ? <FandomCard key={communityId} entry={entry} actions={action} />
          : <Card className="space-y-3" key={communityId}><h3 className="text-subhead font-semibold">Unavailable fandom</h3>{action}</Card>;
      })}
    </FandomMasonry> : <EmptyState message={after ? "No more followed fandoms." : "You have not followed any fandoms."}>
      <Link className="button" href="/fandoms">Explore fandoms</Link>
    </EmptyState>}
    {page && (after || page.next) && <nav className="archive-filterbar" aria-label="Following pages">
      {after && <Link className="button" href={fandomFollowingHref()}>First page</Link>}
      {page.next && <Link className="button" href={fandomFollowingHref(page.next)}>Next page</Link>}
    </nav>}
  </section>;
}

async function Explore({ filters }: { filters: ReturnType<typeof readFandomFilters> }) {
  const { query, category, tag, after, invalidQuery } = filters;
  const runtime = getAuthRuntime();
  const [page, viewer] = await Promise.all([runtime && listFandoms(runtime.pool, filters).catch(() => undefined), currentFandomViewer()]);
  const followed = viewer && page ? await followedFandomIds(viewer.runtime.db, viewer.userId, page.rows.map(({ id }) => id)).catch(() => null) : null;
  const reset = Boolean(query || category || tag || after || invalidQuery);
  const formKey = [query, category, tag].join("|");
  return <>
    <div className="fandom-discovery-controls">
      <div className="fandom-desktop-filters"><FilterForm key={formKey} filters={filters} tags={page?.tags ?? []} /></div>
      <FandomFilterSheet><FilterForm key={formKey} filters={filters} tags={page?.tags ?? []} /></FandomFilterSheet>
      {reset && <Link href="/fandoms" className="button button--ghost">Reset filters</Link>}
    </div>
    {invalidQuery && <p id="fandom-query-error" className="text-bad" role="status">Enter up to 120 characters.</p>}
    {page && page.categories.length > 0 && <nav className="fandom-category-strip" aria-label="Fandom categories">
      <Link className="directory-tab" href={fandomHref(query, undefined, undefined, tag)} aria-current={!category ? "page" : undefined}>All categories</Link>
      {page.categories.map(({ slug, name }) => <Link key={slug} className="directory-tab" prefetch={false} href={fandomHref(query, slug, undefined, tag)}
        aria-current={category === slug ? "page" : undefined}><Icon name={fandomIcon(slug)} size={15} />{name}</Link>)}
    </nav>}
    {tag && <p className="text-meta">Tag <Link className="fandom-tag record-title-link" href={fandomHref(query, category)} title="Clear tag">
      {page?.tags.find(({ slug }) => slug === tag)?.name ?? tag}<Icon name="close" size={13} /><span className="sr-only"> Clear tag</span>
    </Link></p>}
    <div className="fandom-explore-layout" data-recent={Boolean(page?.recent.length) || undefined}>
      <section className="space-y-3 min-w-0" aria-labelledby="fandoms-heading">
        <SectionHeader id="fandoms-heading" title="Browse fandoms" />
        {query && <p className="text-meta">Results for <strong className="wrap-anywhere">{query}</strong></p>}
        {!page ? <EmptyState message="Fandoms are temporarily unavailable." /> : page.rows.length ? <FandomMasonry compact={page.recent.length > 0}>
          {page.rows.map((entry) => <FandomCard key={entry.slug} entry={entry} query={query} category={category} actions={followed
            ? <FandomFollowForm id={entry.id} title={entry.title} followed={followed.has(entry.id)} compact fields={{ source: "explore", q: query, category, tag, after }} />
            : viewer ? <p className="text-meta">Following is temporarily unavailable.</p> : undefined} />)}
        </FandomMasonry> : <EmptyState message={reset ? "No published fandoms match these filters." : "No fandoms have been published yet."}>
          <Link className="button" href={reset ? "/fandoms" : "/discover"}>{reset ? "Reset fandom filters" : "Browse resources"}</Link>
        </EmptyState>}
        {page && (after || page.next) && <nav className="archive-filterbar" aria-label="Fandom pages">
          {after && <Link className="button" href={fandomHref(query, category, undefined, tag)}>First page</Link>}
          {page.next && <Link className="button" href={fandomHref(query, category, page.next, tag)}>Next page</Link>}
        </nav>}
      </section>
      {page && page.recent.length > 0 && <aside className="fandom-recent space-y-2" aria-label="Recently published fandoms">
        <SectionHeader title="Recently published" />
        <ul className="divide-y divide-rule" role="list">{page.recent.map((entry) => <li key={entry.slug} className="py-2">
          <Link href={"/fandoms/" + entry.slug} className="record-title-link font-semibold" prefetch={false}>{entry.title}</Link>
          {entry.publishedAt && <p className="text-meta text-ink-muted"><time dateTime={new Date(entry.publishedAt).toISOString()}>
            {new Date(entry.publishedAt).toISOString().slice(0, 10)}</time></p>}
        </li>)}</ul>
      </aside>}
    </div>
  </>;
}

export default async function Fandoms({ searchParams }: PageProps<"/fandoms">) {
  const params = await searchParams;
  const following = params.view === "following";
  return <div className="fandom-workspace liquid-workspace space-y-5">
    <FandomIdentity title="Fandoms" description={description} category="communities" info={<InfoTip topic="fandoms.discovery" />} />
    <nav className="fandom-tabs" aria-label="Fandom discovery">
      <Link href="/fandoms" aria-current={!following ? "page" : undefined}>Explore</Link>
      <Link href={fandomFollowingHref()} prefetch={false} aria-current={following ? "page" : undefined}>Following</Link>
    </nav>
    <FollowStatus outcome={params.outcome} />
    {following ? <Following after={z.uuid().safeParse(params.after).data} /> : <Explore filters={readFandomFilters(params)} />}
  </div>;
}
