import Link from "next/link";
import type { NotableEntry } from "../modules/archive/repository";
import { Card } from "./ui/card";
import { SectionHeader } from "./ui/section-header";

const scoreFormat = new Intl.NumberFormat("en", { signDisplay: "exceptZero" });

function ScoreBar({ score, scale }: { score: number; scale: number }) {
  return <div aria-hidden="true" className="relative h-3 overflow-hidden rounded-full bg-surface-2">
    {score !== 0 && <span className={"absolute inset-y-0 " + (score < 0 ? "right-1/2 bg-bad" : "left-1/2 bg-ok")}
      style={{ width: Math.abs(score) / scale * 50 + "%" }} />}
    <span className="absolute inset-y-0 left-1/2 w-px bg-control-border" />
  </div>;
}

export function HallOfFameCharts({ entries }: { entries: NotableEntry[] }) {
  const scale = Math.max(0, ...entries.map(({ score }) => Math.abs(score)));
  const positive = entries.filter(({ score }) => score > 0).length;
  const negative = entries.filter(({ score }) => score < 0).length;
  const distribution = [
    { label: "Negative", number: negative, color: "bg-bad" },
    { label: "Zero", number: entries.length - negative - positive, color: "bg-control-border" },
    { label: "Positive", number: positive, color: "bg-ok" },
  ];

  return <div className="space-y-5">
    <Card as="section" aria-labelledby="hall-score-heading" className="space-y-3">
      <SectionHeader id="hall-score-heading" title="NetLore vote scores" description="Helpful votes minus Unhelpful votes on each current revision." />
      <div aria-hidden="true" className="ml-6 grid grid-cols-3 border-b border-rule pb-2 font-mono text-meta text-ink-muted">
        <span>{scale > 0 ? scoreFormat.format(-scale) : ""}</span>
        <span className="text-center">0</span>
        <span className="text-end">{scale > 0 ? scoreFormat.format(scale) : ""}</span>
      </div>
      <ol className="archive-ranks" role="list">
        {entries.map(({ slug, title, summary, score }, index) => <li key={slug} className="archive-rank" data-place={index < 3 ? index + 1 : undefined}>
          <span className="archive-rank-number"><span className="sr-only">Rank </span>{index + 1}</span>
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="min-w-0 wrap-anywhere text-subhead font-semibold">
                <Link href={"/archive/" + slug} className="record-title-link" prefetch={false}>{title}</Link>
              </h3>
              <p className="shrink-0 font-mono text-evidence"><span className="sr-only">NetLore vote score </span>{scoreFormat.format(score)}</p>
            </div>
            <p className="wrap-anywhere text-description text-ink-muted">{summary}</p>
            <ScoreBar score={score} scale={scale} />
          </div>
        </li>)}
      </ol>
    </Card>
    <Card as="section" variant="subtle" aria-labelledby="hall-distribution-heading" className="space-y-3">
      <SectionHeader id="hall-distribution-heading" title="Score distribution" description="Entries with negative, zero, or positive scores in this list." />
      <div aria-hidden="true" className="flex h-3 overflow-hidden rounded-full">
        {distribution.filter(({ number }) => number > 0).map(({ label, number, color }) =>
          <span key={label} className={"basis-0 " + color} style={{ flexGrow: number }} />)}
      </div>
      <dl className="grid grid-cols-3 gap-2">
        {distribution.map(({ label, number }) => <div key={label}>
          <dt className="text-meta text-ink-muted">{label}</dt>
          <dd className="font-mono">{number}</dd>
        </div>)}
      </dl>
    </Card>
  </div>;
}
