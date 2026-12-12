import Link from "next/link";
import { RelatedCommunity } from "../../../../components/related-community";
import { PublishedShare } from "../../../../components/published-share";
import { CreatorCards } from "../../../../components/creator-profile";
import { listCreators } from "../../../../modules/creators/repository";
import { classifications } from "../../../../modules/creators/input";
import { notFound } from "next/navigation";
import { FandomIdentity } from "../../../../components/fandom-identity";
import { StarterPackCards } from "../../../../components/starter-pack";
import { isGeneratedHandle } from "../../../../components/profile-handle";
import { z } from "zod";
import { FandomTags } from "../../../../components/fandom-card";
import { FandomFollowForm } from "../../../../components/fandom-follow-form";
import { FandomMasonry } from "../../../../components/fandom-masonry";
import { FandomFeedCard } from "../../../../components/fandom-feed-card";
import { FandomSpoiler } from "../../../../components/fandom-spoiler";
import { Card } from "../../../../components/ui/card";
import { Disclosure } from "../../../../components/ui/disclosure";
import { EmptyState } from "../../../../components/ui/empty-state";
import { InfoTip } from "../../../../components/ui/info-tip";
import { SectionHeader } from "../../../../components/ui/section-header";
import { directoryMetadata } from "../../../../modules/directory/pages";
import { currentFandomViewer, loadFandom } from "../../../../modules/fandoms/pages";
import { fandomFollowed, fandomManagementAccess, loadFandomFeed } from "../../../../modules/fandoms/repository";
import { fandomSection, fandomSectionHref } from "../../../../modules/fandoms/input";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { reportHref } from "../../../../modules/moderation/input";
import { listPacks } from "../../../../modules/starter-packs/repository";
import { sharedRecordMetadata } from "../../../../modules/sharing/metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: PageProps<"/fandoms/[slug]">) {
  const { slug } = await params;
  const entry = await loadFandom(slug);
  if (entry === null) notFound();
  if (!entry) return directoryMetadata("/fandoms", "Fandom unavailable", "This fandom could not be loaded.", true);
  return sharedRecordMetadata({ kind:"fandom",key:entry.slug },entry.title,entry.summary,Object.keys(await searchParams).length > 0);
}

export default async function FandomPage({ params, searchParams }: PageProps<"/fandoms/[slug]">) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const { outcome } = query;
  const view = fandomSection.safeParse(query.view).data ?? "overview";
  const after = view === "overview" ? undefined : z.uuid().safeParse(query.after).data;
  const creatorClass = z.enum(classifications).safeParse(query.classification).data;
  const entry = await loadFandom(slug);
  if (entry === null) notFound();
  if (!entry) return <EmptyState message="This fandom is temporarily unavailable." />;
  const viewer = await currentFandomViewer();
  const runtime = getAuthRuntime();
  const [followed, scope, feed, packs] = await Promise.all([
    viewer && fandomFollowed(viewer.runtime.db, viewer.userId, entry.id).catch(() => undefined),
    viewer && fandomManagementAccess(viewer.runtime.pool, viewer.sessionId, slug).catch(() => null),
    runtime && view !== "creators" ? loadFandomFeed(runtime.pool, slug, view, after).catch(() => undefined) : undefined,
    runtime && view === "overview" ? listPacks(runtime.pool,{ fandom: slug },3).catch(() => undefined) : undefined,
  ]);
  const creators = (view === "creators" || view === "overview") && runtime ? await listCreators(runtime.pool,{ fandom:slug,
    classification: view === "creators" ? creatorClass : undefined,
    after: view === "creators" && typeof query.after==="string" ? query.after.slice(0,80) : undefined }).catch(()=>null) : null;
  return <article className="fandom-workspace space-y-5">
    <Link className="record-title-link inline-flex min-h-touch items-center" href="/fandoms">All fandoms</Link>
    <FandomIdentity title={entry.title} description={entry.summary} label={entry.categoryName} category={entry.category} seed={entry.slug} appearance={entry.appearance}
      info={<InfoTip topic="fandoms.following" />} actions={<><PublishedShare record={{ kind:"fandom",key:entry.slug }} title={entry.title} />
        {viewer ? followed === undefined ? <p className="text-meta">Following is temporarily unavailable.</p> :
        <FandomFollowForm id={entry.id} title={entry.title} followed={!!followed} fields={{ slug, section: view, after }} />
        : <Link className="button" href="/login">Sign in to follow</Link>}</>}>
      <FandomTags entry={entry} />
    </FandomIdentity>
    <nav className="fandom-tabs" aria-label="Community sections">{fandomSection.options.map((section) =>
      <Link key={section} href={fandomSectionHref(slug, section)} aria-current={view === section ? "page" : undefined} className="capitalize">{section}</Link>
    )}</nav>
    {outcome === "updated" && <p role="status">Following preference saved.</p>}
    {outcome === "unavailable" && <p role="status" className="text-bad">The following preference could not be saved.</p>}
    {view === "overview" && <div className="fandom-overview"><section className="space-y-2" aria-label="About this fandom">
      <SectionHeader title="About this fandom" />
      <p className="whitespace-pre-wrap wrap-anywhere">{entry.introduction}</p>
      {entry.authorName && entry.authorHandle && <p className="text-meta text-ink-muted">Edited by{" "}
        <Link href={"/u/" + entry.authorHandle} className="text-link underline">{entry.authorName}</Link>
        {!isGeneratedHandle(entry.authorHandle) && <span> @{entry.authorHandle}</span>}
      </p>}
    </section><Card className="space-y-2">
      <Link className="record-title-link block" href={fandomSectionHref(slug, "resources")}>Resources · {entry.resources.length}</Link>
      <Link className="record-title-link block" href={fandomSectionHref(slug, "archive")}>Archive entries · {entry.archive.length}</Link>
      <Disclosure label="Community options">
        <Link className="record-title-link block" href="/docs/fandoms">Fandom guide</Link>
        <Link className="record-title-link block" href={reportHref("fandom",slug)} prefetch={false}>Report an issue</Link>
        {scope && <Link className="record-title-link block" href={(scope === "staff" ? "/admin/fandoms/" : "/account/fandoms/manage/") + slug}>Manage fandom</Link>}
      </Disclosure>
    </Card></div>}
    {packs && packs.rows.length > 0 && <section className="space-y-3" aria-labelledby="fandom-starter-packs">
      <SectionHeader id="fandom-starter-packs" title="Starter packs"
        action={<Link className="button" href={"/starter-packs?fandom="+slug}>Browse fandom packs</Link>} />
      <StarterPackCards packs={packs.rows} />
    </section>}
    {view === "overview" && creators && creators.rows.length > 0 && <section className="space-y-3" aria-label="Recommended creators">
      <SectionHeader title="Recommended creators" action={<Link className="button" href={fandomSectionHref(slug,"creators")}>All community creators</Link>} />
      <CreatorCards entries={creators.rows.slice(0,3)} />
    </section>}
    {view === "creators" ? <section className="space-y-3" aria-label="Community creators">
      <SectionHeader title="Community creators" action={<Link className="button" href={"/creators?fandom="+slug}>Filter in Creator Directory</Link>} />
      <form action={"/fandoms/"+slug} className="archive-filterbar"><input name="view" type="hidden" value="creators" />
        <label>Classification<select name="classification" className="input" defaultValue={creatorClass ?? ""}>
          <option value="">All</option>{classifications.map((value) => <option key={value}>{value}</option>)}
        </select></label><button className="button">Filter</button>
      </form>
      {creators?.rows.length ? <CreatorCards entries={creators.rows} /> : <EmptyState message={creators ? "No published creators match this view." : "Community creators are temporarily unavailable."} />}
      {creators?.next && <Link className="button" href={fandomSectionHref(slug,"creators",creators.next) + (creatorClass ? "&classification="+creatorClass : "")}>Next page</Link>}
    </section> : <section className="space-y-3" aria-label="Curated records">
      <SectionHeader title={view === "resources" ? "Resources" : view === "archive" ? "Archive entries" : "Community discoveries"}
        action={view === "overview" && feed?.next ? <Link className="button" href={fandomSectionHref(slug, "explore")}>Explore all</Link> : undefined} />
      {!feed ? <EmptyState message="Community records are temporarily unavailable." /> : feed.rows.length
        ? <FandomMasonry>{feed.rows.map((row) => row.spoiler
          ? <FandomSpoiler key={row.id} id={row.id} fandom={slug} />
          : row.card && <FandomFeedCard key={row.id} card={row.card} />)}</FandomMasonry>
        : <EmptyState message="No published records in this view." />}
      {view !== "overview" && feed && (after || feed.next) && <nav className="archive-filterbar" aria-label="Community discovery pages">
        {after && <Link className="button" href={fandomSectionHref(slug, view)}>First page</Link>}
        {feed.next && <Link className="button" href={fandomSectionHref(slug, view, feed.next)}>Next page</Link>}
      </nav>}
    </section>}
    {view === "overview" && <RelatedCommunity kind="fandom" slug={entry.slug} />}
  </article>;
}
