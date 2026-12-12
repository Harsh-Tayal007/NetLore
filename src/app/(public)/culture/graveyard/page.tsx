import Link from "next/link";
import { ArchiveCitation } from "../../../../components/archive-citation";
import { ArchiveMasthead } from "../../../../components/archive-masthead";
import { ArchiveNav } from "../../../../components/archive-nav";
import { Card } from "../../../../components/ui/card";
import { EmptyState } from "../../../../components/ui/empty-state";
import { Icon } from "../../../../components/ui/icon";
import { InfoTip } from "../../../../components/ui/info-tip";
import { StatusMark } from "../../../../components/ui/status-mark";
import { archiveFeedHref, graveyardPath } from "../../../../modules/archive/feeds";
import { loadArchiveGraveyard } from "../../../../modules/archive/pages";
import { directoryMetadata } from "../../../../modules/directory/pages";

const title = "Internet Graveyard";
const description = "Find source references editors marked Removed in published archive entries.";

export async function generateMetadata({ searchParams }: PageProps<"/culture/graveyard">) {
  return directoryMetadata(graveyardPath, title, description, (await searchParams).after !== undefined);
}

export default async function ArchiveGraveyard({ searchParams }: PageProps<"/culture/graveyard">) {
  const { after: cursor } = await searchParams;
  const after = typeof cursor === "string" ? cursor : null;
  const page = await loadArchiveGraveyard(after);

  return <section className="archive-workspace space-y-5">
    <ArchiveMasthead title={title} description={description} tone="graveyard" info={<InfoTip topic="archive.graveyard" />} />
    <ArchiveNav current={graveyardPath} />
    {!page ? <EmptyState message="The graveyard is temporarily unavailable." /> : page.items.length ? <ul className="archive-graveyard-list archive-feed" role="list">
        {page.items.map((item) => <li key={item.slug + "-" + item.position}>
          <Card as="article" variant="subtle" className="archive-graveyard-record space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-subhead font-semibold wrap-anywhere">
              <Link className="record-title-link" href={"/archive/" + item.slug + "#archive-source-" + item.position} prefetch={false}>{item.title}</Link>
            </h2>
            <StatusMark status="unknown" label="Source marked removed" />
          </div>
          <p className="wrap-anywhere">{item.context}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-ink-muted">
            <Icon name="archive" size={16} />
            {item.date ? <span>Recorded <time dateTime={item.date}>{item.date}</time></span> : <span>Observation date unknown</span>}
            <ArchiveCitation number={item.position} slug={item.slug} />
            <Link className="record-title-link" href={`/lost-and-found?archive=${item.slug}`} prefetch={false}>View recovery requests</Link>
          </div>
          </Card>
        </li>)}
      </ul> : <EmptyState message="No removed source references to show on this page." />}
    {page && (page.next || after) && <nav className="flex flex-wrap gap-2" aria-label="Graveyard pages">
      {after && <Link className="button" href={graveyardPath}>First page</Link>}
      {page.next && <Link className="button" href={archiveFeedHref(graveyardPath, null, page.next)}>Next page</Link>}
    </nav>}
  </section>;
}
