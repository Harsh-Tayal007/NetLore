import Link from "next/link";
import { ArchiveListingRows } from "../../../../components/archive-listing";
import { ArchiveNav } from "../../../../components/archive-nav";
import { ArchiveMasthead } from "../../../../components/archive-masthead";
import { EmptyState } from "../../../../components/ui/empty-state";
import { InfoTip } from "../../../../components/ui/info-tip";
import { loadArchiveList } from "../../../../modules/archive/pages";
import { directorySlug } from "../../../../modules/directory/input";
import { directoryMetadata } from "../../../../modules/directory/pages";

const path = "/culture/ratios";
const description = "Editorial records of post comparisons with source links and dated manual observations.";

export async function generateMetadata({ searchParams }: PageProps<"/culture/ratios">) {
  return directoryMetadata(path, "Ratios", description, (await searchParams).after !== undefined);
}

export default async function Ratios({ searchParams }: PageProps<"/culture/ratios">) {
  const after = directorySlug.safeParse((await searchParams).after);
  const page = await loadArchiveList(after.data ?? null, "ratio");
  return <section className="archive-workspace space-y-5">
    <ArchiveMasthead title="Insane Ratios" description={description} tone="ratio" info={<InfoTip topic="archive.ratios" />} />
    <ArchiveNav current={path} />
    {!page ? <EmptyState message="Ratio entries are temporarily unavailable." /> : page.items.length
      ? <ArchiveListingRows entries={page.items} /> : <EmptyState message="No published ratio entries on this page." />}
    {page && (page.next || after.success) && <nav className="archive-filterbar" aria-label="Ratio pages">
      {after.success && <Link className="button" href={path}>First page</Link>}
      {page.next && <Link className="button" href={path + "?after=" + page.next}>Next page</Link>}
    </nav>}
  </section>;
}
