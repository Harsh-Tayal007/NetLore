import Link from "next/link";
import { ArchiveCitation } from "../../../../components/archive-citation";
import { ArchiveMasthead } from "../../../../components/archive-masthead";
import { ArchiveNav } from "../../../../components/archive-nav";
import { Button } from "../../../../components/ui/button";
import { RewindYearRail } from "../../../../components/rewind-year-rail";
import { EmptyState } from "../../../../components/ui/empty-state";
import { Field } from "../../../../components/ui/field";
import { InfoTip } from "../../../../components/ui/info-tip";
import { Timeline } from "../../../../components/ui/timeline";
import { archiveDatePrecision, archiveFeedHref, groupRewindPeriods, readRewindYear, rewindPath } from "../../../../modules/archive/feeds";
import { loadArchiveRewind } from "../../../../modules/archive/pages";
import { directoryMetadata } from "../../../../modules/directory/pages";

const title = "Internet Rewind";
const description = "Browse dated events from published archive entries, newest first.";
const monthFormat = new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" });
function periodLabel(period: string) {
  return period.length === 4 ? `${period} · year only` : `${monthFormat.format(new Date(`${period}-01T00:00:00Z`))} ${period.slice(0, 4)}`;
}

export async function generateMetadata({ searchParams }: PageProps<"/culture/rewind">) {
  const { year, after } = await searchParams;
  return directoryMetadata(rewindPath, title, description, year !== undefined || after !== undefined);
}

export default async function ArchiveRewind({ searchParams }: PageProps<"/culture/rewind">) {
  const params = await searchParams;
  const { year, invalid } = readRewindYear(params.year);
  const after = typeof params.after === "string" ? params.after : null;
  const page = await loadArchiveRewind(year, after);
  const firstPage = archiveFeedHref(rewindPath, year);
  const periods = groupRewindPeriods(page?.items ?? []);
  const years = Map.groupBy(periods, ({ period }) => period.slice(0,4));

  return <section className="archive-workspace space-y-5">
    <ArchiveMasthead title={title} description={description} tone="rewind" info={<InfoTip topic="archive.rewind" />} />
    <ArchiveNav current={rewindPath} />
    <form key={year} method="get" action={rewindPath} className="archive-filterbar archive-year-form" aria-label="Filter events by year">
      <Field label="Year">
        <input name="year" className="input max-w-36" type="text" inputMode="numeric" maxLength={4} pattern="[0-9]{4}"
          defaultValue={year === null ? "" : String(year).padStart(4, "0")} placeholder="All years"
          aria-invalid={invalid || undefined} aria-describedby={invalid ? "rewind-year-error" : undefined} />
      </Field>
      <Button kind="primary" type="submit">Filter</Button>
      {year !== null && <Link className="button" href={rewindPath}>All years</Link>}
    </form>
    {invalid && <p id="rewind-year-error" role="status" className="text-meta">Enter a four-digit year from 0001 to 9999.</p>}
    {year !== null && <nav className="archive-filterbar" aria-label="Browse nearby years">
      {year > 1 && <Link className="directory-tab" href={archiveFeedHref(rewindPath, year - 1)}>Earlier year</Link>}
      {year < 9999 && <Link className="directory-tab" href={archiveFeedHref(rewindPath, year + 1)}>Later year</Link>}
    </nav>}
    {!page ? <EmptyState message="The rewind timeline is temporarily unavailable." /> : periods.length ? <div className="rewind-layout">
      <RewindYearRail years={[...years.keys()]} />
      <div className="rewind-chronology space-y-5">
      {[...years].map(([year,entries]) => <section key={year} id={`rewind-${year}`} tabIndex={-1} aria-labelledby={`rewind-year-${year}`} className="rewind-year">
        <h2 className="rewind-year-title" id={`rewind-year-${year}`}>{year}</h2>
        {entries.map(({ period,events }) => <div className="rewind-period" key={period} id={period === year ? undefined : `rewind-${period}`}>
          <h3 className="text-meta font-semibold text-ink-muted">{periodLabel(period)}</h3>
          <Timeline className="timeline--archive" items={events.map((item) => ({
            id: `${item.slug}-${item.position}`, title: item.detail, icon: "clock", at: item.date,
            dateLabel: item.date, dateDetail: archiveDatePrecision(item.date),
            description: <p className="flex flex-wrap gap-x-4 gap-y-1 text-meta">
              <Link className="record-title-link wrap-anywhere" href={`/archive/${item.slug}`} prefetch={false}>{item.title}</Link>
              <ArchiveCitation number={item.source} slug={item.slug} />
            </p>,
          }))} />
        </div>)}
      </section>)}
      </div>
    </div> : <EmptyState message={year === null ? "No dated archive events to show on this page." : "No dated archive events to show for this year."} />}
    {page && (page.next || after) && <nav className="flex flex-wrap gap-2" aria-label="Rewind pages">
      {after && <Link className="button" href={firstPage}>First page</Link>}
      {page.next && <Link className="button" href={archiveFeedHref(rewindPath, year, page.next)}>Older events</Link>}
    </nav>}
  </section>;
}
