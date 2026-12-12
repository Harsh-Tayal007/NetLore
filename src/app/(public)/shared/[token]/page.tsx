import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Card } from "../../../../components/ui/card";
import { EmptyState } from "../../../../components/ui/empty-state";
import { PageHeader } from "../../../../components/ui/page-header";
import { Brand } from "../../../../components/brand";
import { SharedBookmarkList } from "../../../../components/shared-bookmark-list";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { readCollectionShare } from "../../../../modules/sharing/collections";
import { shareRecordPath,shareTargets } from "../../../../modules/sharing/model";

export const dynamic = "force-dynamic";
export const metadata = { title:"Unlisted collection | NetLore", robots:{ index:false,follow:false } };

export default async function SharedCollection({ params }: PageProps<"/shared/[token]">) {
  const token = z.uuid().safeParse((await params).token).data;
  if (!token) notFound();
  const runtime = getAuthRuntime();
  const snapshot = runtime ? await readCollectionShare(runtime.pool,token).catch(() => undefined) : undefined;
  if (snapshot === null) notFound();
  if (!snapshot) return <EmptyState message="This share is temporarily unavailable." />;
  if ("bookmarks" in snapshot) return <section className="mx-auto max-w-reading space-y-4">
    <Link href="/" className="wordmark" aria-label="NetLore home"><Brand /></Link>
    <PageHeader title={snapshot.title} description={`Unlisted snapshot · ${snapshot.bookmarks.length} ${snapshot.bookmarks.length === 1 ? "bookmark" : "bookmarks"}`} />
    <p className="text-meta text-ink-muted">Snapshot updated <time dateTime={snapshot.updatedAt}>{snapshot.updatedAt.slice(0,10)}</time></p>
    <SharedBookmarkList bookmarks={snapshot.bookmarks} />
  </section>;
  return <section className="space-y-4 max-w-reading">
    <PageHeader title={snapshot.title} description="Unlisted collection of published NetLore records." />
    {snapshot.records.length ? <Card><ul className="record-list">{snapshot.records.map((record) => <li key={`${record.kind}:${record.key}`} className="record-row">
      <Link href={shareRecordPath(record)} prefetch={false} className="record-title-link wrap-anywhere">{record.title}</Link>
      <span className="text-meta text-ink-muted">{shareTargets[record.kind].label}</span>
    </li>)}</ul></Card> : <EmptyState message="The selected records are no longer published." />}
  </section>;
}
