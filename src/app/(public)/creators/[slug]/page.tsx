import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CreatorProfile } from "../../../../components/creator-profile";
import { RelatedCommunity } from "../../../../components/related-community";
import { PublishedShare } from "../../../../components/published-share";
import { EmptyState } from "../../../../components/ui/empty-state";
import { directoryMetadata } from "../../../../modules/directory/pages";
import { directorySlug } from "../../../../modules/directory/input";
import { readCreator } from "../../../../modules/creators/repository";
import { reportHref } from "../../../../modules/moderation/input";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { sharedRecordMetadata } from "../../../../modules/sharing/metadata";
export const dynamic = "force-dynamic";
const load = cache(async (slug: string) => {
  if (!directorySlug.safeParse(slug).success) return null;
  return getAuthRuntime() ? readCreator(getAuthRuntime()!.pool,slug).catch(() => undefined) : undefined;
});
export async function generateMetadata({ params }: PageProps<"/creators/[slug]">) {
  const entry = await load((await params).slug);
  if (entry === null) notFound();
  return entry ? sharedRecordMetadata({ kind:"creator",key:entry.slug },entry.title,entry.summary) : directoryMetadata("/creators","Creator unavailable","Creator unavailable",true);
}
export default async function CreatorPage({ params }: PageProps<"/creators/[slug]">) {
  const entry = await load((await params).slug);
  if (entry === null) notFound();
  return entry ? <div className="space-y-3">
    <div className="flex flex-wrap gap-2"><Link className="button" href="/creators">Creator Directory</Link>
      <PublishedShare record={{ kind:"creator",key:entry.slug }} title={entry.title} /></div><CreatorProfile entry={entry} />
    <RelatedCommunity kind="creator" slug={entry.slug} />
    <Link className="record-title-link inline-flex min-h-touch items-center" href={reportHref("creator",entry.slug)} prefetch={false}>Report an issue</Link>
  </div>
    : <EmptyState message="This creator is temporarily unavailable." />;
}
