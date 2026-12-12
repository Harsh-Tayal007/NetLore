import { ArchiveCitation, ArchiveSourceLink, archiveSourceId } from "./archive-citation";
import { Card } from "./ui/card";
import { Disclosure } from "./ui/disclosure";
import { EmptyState } from "./ui/empty-state";
import { SectionHeader } from "./ui/section-header";
import { StatusMark } from "./ui/status-mark";
import { Timeline } from "./ui/timeline";
import { archiveDatePrecision } from "../modules/archive/feeds";
import { originStatuses, sourceStatuses, type ArchiveDocument } from "../modules/archive/input";

const originMarks = { unknown: "unknown", disputed: "unavailable", confirmed: "available", probable: "review", earliest_documented: "review" } as const;
const sourceMarks = { unknown: "unknown", available: "available", removed: "unavailable" } as const;

const originContext = {
  unknown: "The published evidence does not establish an origin.",
  earliest_documented: "This is the earliest appearance cited by the entry. Earlier examples may exist.",
  probable: "The cited evidence supports this account with some uncertainty.",
  disputed: "The cited accounts disagree about the origin.",
  confirmed: "Editors marked this origin confirmed by the cited evidence.",
} as const;

export function ArchiveRecord({ document }: { document: ArchiveDocument }) {
  const { origin, sources, events } = document;
  const ordered = events.map((event, index) => ({ ...event, id: String(index) })).sort((first, second) => {
    if (first.date === second.date) return 0;
    if (first.date === null) return 1;
    if (second.date === null) return -1;
    return first.date.localeCompare(second.date);
  });
  return <div className="space-y-6">
    <Card as="section" className="archive-origin space-y-3" data-confidence={origin.status} aria-labelledby="archive-origin">
      <SectionHeader id="archive-origin" title="Origin claim" />
      <StatusMark status={originMarks[origin.status]} label={originStatuses[origin.status]} />
      {origin.justification && <p className="wrap-anywhere">{origin.justification}</p>}
      <p className="text-meta text-ink-muted">{originContext[origin.status]}</p>
      <ArchiveCitation number={origin.source} />
    </Card>
    <section className="space-y-3" aria-labelledby="archive-timeline">
      <SectionHeader id="archive-timeline" title="Timeline" />
      {ordered.length ? <Timeline className="timeline--archive" items={ordered.map((event) => ({
        id: event.id, title: event.detail, at: event.date ?? "", icon: "clock",
        dateLabel: event.date ?? "Date unknown", dateDetail: event.date ? archiveDatePrecision(event.date) : undefined,
        description: <ArchiveCitation number={event.source} />,
      }))} /> : <EmptyState message="This entry has no documented timeline events." />}
    </section>
    <section className="space-y-3" aria-labelledby="archive-sources">
      <SectionHeader id="archive-sources" title="Sources" />
      {sources.length ? <ol className="archive-source-list">
        {sources.map((source, index) => <li key={index} id={archiveSourceId(index + 1)} tabIndex={-1} className="archive-source space-y-2 wrap-anywhere">
          <div className="flex flex-wrap items-center gap-3">
            <ArchiveSourceLink href={source.url} label={`Source ${index + 1} · ${new URL(source.url).hostname}`} />
            <StatusMark status={sourceMarks[source.availability]} label={sourceStatuses[source.availability]} />
          </div>
          <Disclosure label={`Editorial notes for source ${index + 1}`}>
            <p>{source.context}</p>
            <p className="text-meta text-ink-muted">{source.observed ? <>Observed <time dateTime={source.observed}>{source.observed}</time></> : "Observation date unknown"}</p>
          </Disclosure>
        </li>)}
      </ol> : <EmptyState message="This entry has no cited source links." />}
    </section>
  </div>;
}
