import Link from "next/link";
import type { ReactNode } from "react";
import { reportTargets } from "../modules/moderation/input";
import type { Recommendation } from "../modules/recommendations/repository";

export function RecommendationList({ records, controls }: { records: Recommendation[]; controls?: (record: Recommendation) => ReactNode }) {
  return <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" role="list">
    {records.map((record) => <li className="glass-tile interactive-surface flex min-w-0 items-start gap-1 p-2" key={`${record.kind}:${record.slug}`}>
      <div className="min-w-0 flex-1 space-y-1">
        <span className="text-meta text-ink-muted">{reportTargets[record.kind].label}</span>
        <Link className="record-title-link block wrap-anywhere font-medium" prefetch={false}
          href={reportTargets[record.kind].publicPath + record.slug}>{record.title}</Link>
        <p className="text-meta text-ink-muted">{record.reason}</p>
      </div>
      {controls?.(record)}
    </li>)}
  </ul>;
}
