import Link from "next/link";
import { notFound } from "next/navigation";
import { ArchiveRecord } from "../../../../components/archive-document";
import { ArchiveMasthead } from "../../../../components/archive-masthead";
import { ArchiveNav } from "../../../../components/archive-nav";
import { ArchiveRatio } from "../../../../components/archive-ratio";
import { FandomRecordLinks } from "../../../../components/fandom-record-links";
import { RelatedCommunity } from "../../../../components/related-community";
import { quickSaveHref } from "../../../../components/site-nav";
import { Card } from "../../../../components/ui/card";
import { EmptyState } from "../../../../components/ui/empty-state";
import { InfoTip } from "../../../../components/ui/info-tip";
import { LostStatusBadge } from "../../../../components/lost-record";
import { PublishedShare } from "../../../../components/published-share";
import { SectionHeader } from "../../../../components/ui/section-header";
import { archiveKinds } from "../../../../modules/archive/input";
import { loadArchive, loadRelatedArchive } from "../../../../modules/archive/pages";
import { directoryMetadata } from "../../../../modules/directory/pages";
import { reportHref } from "../../../../modules/moderation/input";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { lostForArchive } from "../../../../modules/lost/repository";
import { sharedRecordMetadata } from "../../../../modules/sharing/metadata";
import { NotableVote } from "../notable-vote";

export async function generateMetadata({ params, searchParams }: PageProps<"/archive/[slug]">) {
  const { slug } = await params;
  const entry = await loadArchive(slug);
  if (entry === null) notFound();
  if (!entry) return directoryMetadata("/archive", "Archive unavailable", "This entry could not be loaded.", true);
  return sharedRecordMetadata({ kind:"archive",key:entry.slug }, entry.document.title, entry.document.summary, (await searchParams).vote !== undefined);
}

export default async function ArchiveDetail({ params, searchParams }: PageProps<"/archive/[slug]">) {
  const entry = await loadArchive((await params).slug);
  if (entry === null) notFound();
  if (!entry) return <EmptyState message="The archive is temporarily unavailable." />;
  const runtime = getAuthRuntime();
  const [related, recovery] = await Promise.all([loadRelatedArchive(entry.slug, entry.kind),
    runtime ? lostForArchive(runtime.pool,entry.slug).catch(() => []) : []]);
  return <article className="archive-workspace space-y-5">
    <ArchiveNav />
    <ArchiveMasthead title={entry.document.title} description={entry.document.summary} tone={entry.kind === "iconic" ? "rank" : entry.kind}
      info={<InfoTip topic="archive.evidence" />} context={<p className="text-meta text-ink-muted">{archiveKinds[entry.kind]} · Published revision {entry.revision}</p>}
      actions={<><PublishedShare record={{ kind:"archive",key:entry.slug }} title={entry.document.title} />
        <Link className="button button--primary" prefetch={false} href={quickSaveHref + "&archive=" + entry.slug}>Save to Library</Link></>} />
    <div className="archive-detail-body space-y-5">
    {entry.ratio && <ArchiveRatio ratio={entry.ratio} />}
    <ArchiveRecord document={entry.document} />
    {(recovery.length > 0 || entry.document.sources.some((source) => source.availability === "removed")) && <Card as="section" className="space-y-2" aria-label="Lost and Found requests">
      <SectionHeader title="Lost & Found" action={<Link className="button" href={`/lost-and-found?archive=${entry.slug}&submit=1`} prefetch={false}>Request help</Link>} />
      {recovery.length > 0 && <ul className="record-list">{recovery.map(({ id,title,status }) => <li key={id} className="record-row">
        <Link className="record-title-link" href={`/lost-and-found/${id}`}>{title}</Link><LostStatusBadge status={status} />
      </li>)}</ul>}
    </Card>}
    <FandomRecordLinks kind="archive" slug={entry.slug} />
    <RelatedCommunity kind="archive" slug={entry.slug} />
    <Link className="record-title-link inline-flex min-h-touch items-center" href={reportHref("archive",entry.slug)} prefetch={false}>Report an issue</Link>
    {entry.kind === "iconic" && <NotableVote slug={entry.slug} revision={entry.revision} outcome={(await searchParams).vote} />}
    {related.length > 0 && <Card as="section" variant="subtle" className="space-y-2" aria-labelledby="archive-related">
      <SectionHeader id="archive-related" title="More entries of this type" />
      <ul className="divide-y divide-rule">{related.map(({ slug, title }) => <li key={slug}>
        <Link className="record-title-link inline-flex min-h-touch items-center" href={`/archive/${slug}`} prefetch={false}>{title}</Link>
      </li>)}</ul>
    </Card>}
    </div>
  </article>;
}
