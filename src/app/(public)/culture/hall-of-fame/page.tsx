import Link from "next/link";
import { HallOfFameCharts } from "../../../../components/hall-of-fame-charts";
import { ArchiveNav } from "../../../../components/archive-nav";
import { ArchiveMasthead } from "../../../../components/archive-masthead";
import { EmptyState } from "../../../../components/ui/empty-state";
import { InfoTip } from "../../../../components/ui/info-tip";
import { loadNotableArchive } from "../../../../modules/archive/pages";
import { hallOfFameHref, hallOfFameLimit, hallOfFamePath } from "../../../../modules/archive/rankings";
import { directoryMetadata } from "../../../../modules/directory/pages";

const description = "Published notable posts ranked by NetLore votes on their current editorial revisions.";

export async function generateMetadata({ searchParams }: PageProps<"/culture/hall-of-fame">) {
  return directoryMetadata(hallOfFamePath, "Hall of Fame", description, (await searchParams).limit !== undefined);
}

export default async function HallOfFame({ searchParams }: PageProps<"/culture/hall-of-fame">) {
  const limit = hallOfFameLimit((await searchParams).limit);
  const entries = await loadNotableArchive(limit);
  return <section className="archive-workspace space-y-5">
    <ArchiveMasthead title="Hall of Fame" description={description} tone="rank" info={<InfoTip topic="archive.notable-posts" />} />
    <ArchiveNav current={hallOfFamePath} />
    <nav className="flex gap-2" aria-label="Chart size">
      {([10, 20] as const).map((size) => <Link key={size} href={hallOfFameHref(size)}
        className={limit === size ? "button button--primary" : "button"}
        aria-current={limit === size ? "page" : undefined}>Top {size}</Link>)}
    </nav>
    {!entries ? <EmptyState message="Hall of Fame rankings are temporarily unavailable." /> : entries.length
      ? <HallOfFameCharts entries={entries} /> : <EmptyState message="No published notable posts to rank." />}
  </section>;
}
