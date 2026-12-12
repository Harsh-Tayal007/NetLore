import Link from "next/link";
import { RelatedCommunity } from "../../../../components/related-community";
import { PublishedShare } from "../../../../components/published-share";
import { notFound } from "next/navigation";
import { cache } from "react";
import { StarterPackContent } from "../../../../components/starter-pack";
import { EmptyState } from "../../../../components/ui/empty-state";
import { directorySlug } from "../../../../modules/directory/input";
import { directoryMetadata } from "../../../../modules/directory/pages";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { reportHref } from "../../../../modules/moderation/input";
import { packTags, readPack } from "../../../../modules/starter-packs/repository";
import { sharedRecordMetadata } from "../../../../modules/sharing/metadata";

export const dynamic = "force-dynamic";
const load = cache(async (slug: string) => {
  if (!directorySlug.safeParse(slug).success) return null;
  const runtime = getAuthRuntime();
  return runtime ? readPack(runtime.pool, slug).catch(() => undefined) : undefined;
});

export async function generateMetadata({ params }: PageProps<"/starter-packs/[slug]">) {
  const pack = await load((await params).slug);
  if (pack === null) notFound();
  return pack ? sharedRecordMetadata({ kind:"pack",key:pack.slug },pack.title,pack.description)
    : directoryMetadata("/starter-packs", "Starter pack unavailable", "", true);
}
export default async function StarterPack({ params }: PageProps<"/starter-packs/[slug]">) {
  const pack = await load((await params).slug);
  if (pack === null) notFound();
  const runtime = getAuthRuntime();
  if (!pack || !runtime) return <EmptyState message="This starter pack is temporarily unavailable." />;
  const tags = await packTags(runtime.pool).catch(() => []);
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2"><Link className="record-title-link inline-flex items-center min-h-touch" href="/starter-packs">All starter packs</Link>
      <PublishedShare record={{ kind:"pack",key:pack.slug }} title={pack.title} /></div>
    <StarterPackContent pack={pack} tags={tags} />
    <RelatedCommunity kind="pack" slug={pack.slug} />
    <Link className="record-title-link inline-flex min-h-touch items-center" href={reportHref("pack",pack.slug)} prefetch={false}>Report an issue</Link>
  </div>;
}
