import Link from "next/link";
import { ArchiveListingRows } from "../../../components/archive-listing";
import { ArchiveEditions, ArchiveMasthead } from "../../../components/archive-masthead";
import { EmptyState } from "../../../components/ui/empty-state";
import { InfoTip } from "../../../components/ui/info-tip";
import { SectionHeader } from "../../../components/ui/section-header";
import { archiveKind, archiveKinds } from "../../../modules/archive/input";
import { archiveListHref, archivePath, readArchiveKind } from "../../../modules/archive/links";
import { loadArchiveList } from "../../../modules/archive/pages";
import { readDirectoryFilters } from "../../../modules/directory/input";
import { directoryMetadata } from "../../../modules/directory/pages";
import { PublicSearchForm } from "../public-search-form";

const description = "Browse editorial entries about internet culture, with source links and documented timelines.";

export async function generateMetadata({ searchParams }: PageProps<"/archive">) {
  const { q, after, kind } = await searchParams;
  return directoryMetadata(archivePath, "Archive", description, q !== undefined || after !== undefined || kind !== undefined);
}

export default async function Archive({ searchParams }: PageProps<"/archive">) {
  const params = await searchParams;
  const { query, after, invalidQuery } = readDirectoryFilters(params);
  const kind = readArchiveKind(params.kind);
  const page = await loadArchiveList(after ?? null, kind, query);
  const directoryHref = query ? "/discover?" + new URLSearchParams({ q: query }) : "/discover";
  return <section className="archive-workspace space-y-5">
    <ArchiveMasthead title="Internet culture archive" description={description} tone="archive" info={<InfoTip topic="archive.overview" />}>
      <PublicSearchForm key={query} path={archivePath} label="Published archive entries" query={query} invalidQuery={invalidQuery}
        controls={kind && <input type="hidden" name="kind" value={kind} />} />
      <Link href={directoryHref} className="record-title-link inline-flex min-h-touch items-center">
        {query ? "Search the directory for this query" : "Browse the directory"}
      </Link>
    </ArchiveMasthead>
    {!kind && !query && !after && <ArchiveEditions />}
    <section className="space-y-3" aria-labelledby="archive-results">
      <SectionHeader id="archive-results" title="Published entries" />
      <nav className="archive-filterbar" aria-label="Filter archive entries by type">
        <Link href={archiveListHref(query)} className="directory-tab" aria-current={!kind ? "page" : undefined}>All entries</Link>
        {archiveKind.options.map((value) => <Link key={value} href={archiveListHref(query, null, value)} prefetch={false} scroll={false}
          className="directory-tab" aria-current={kind === value ? "page" : undefined}>{archiveKinds[value]}</Link>)}
      </nav>
      {query && <p>Results for <strong className="wrap-anywhere">{query}</strong>. <Link href={archiveListHref("", null, kind)} className="text-link underline">Clear search</Link></p>}
      {!page ? <EmptyState message="The archive is temporarily unavailable." /> : page.items.length
        ? <ArchiveListingRows entries={page.items} /> : <EmptyState message={query
          ? "No published archive entries match this search." : kind || after
            ? "No published archive entries match this view." : "Archive entries will appear here after their sources are reviewed."}>
            <Link className="button" href={query || kind || after ? archivePath : "/docs/archive"}>
              {query || kind || after ? "Browse all archive entries" : "Read the archive guide"}
            </Link>
          </EmptyState>}
      {page && (page.next || after) && <nav className="archive-filterbar" aria-label="Archive pages">
        {after && <Link className="button" href={archiveListHref(query, null, kind)}>First page</Link>}
        {page.next && <Link className="button" href={archiveListHref(query, page.next, kind)}>Next page</Link>}
      </nav>}
    </section>
  </section>;
}
