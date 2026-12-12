import type { ComponentProps } from "react";
import type { Availability, ResourceMonitoring } from "../modules/directory/monitoring";
import { Card } from "./ui/card";
import { Disclosure } from "./ui/disclosure";
import { InfoTip } from "./ui/info-tip";
import { SectionHeader } from "./ui/section-header";
import { StatusMark } from "./ui/status-mark";
import { Timeline } from "./ui/timeline";

const marks: Record<Availability, { status: ComponentProps<typeof StatusMark>["status"]; label: string }> = {
  up: { status: "available", label: "Responding" },
  degraded: { status: "review", label: "Response problems" },
  blocked: { status: "review", label: "Access limited" },
  redirected: { status: "review", label: "Redirecting" },
  gone: { status: "unavailable", label: "Not found" },
  unknown: { status: "unknown", label: "Unknown" },
};
const reasonLabels: Record<string, string> = {
  timeout: "Request timed out",
  dns_failed: "Could not resolve the host",
  unreachable: "Could not establish a connection",
  not_observed: "No usable response was recorded",
};

export function AvailabilityMark({ state = "unknown" }: { state?: Availability }) {
  return <StatusMark {...marks[state]} />;
}

export function ResourceAvailability({ monitoring, showBreakdown = false, liveChecks }: {
  monitoring: ResourceMonitoring | undefined; showBreakdown?: boolean; liveChecks?: boolean;
}) {
  const summary = monitoring?.summary;
  const state = summary?.state ?? "unknown";
  const stale = summary?.stale ?? false;
  const history = monitoring?.history ?? [];
  const counts = new Map<Availability, number>();
  if (showBreakdown) for (const { outcome } of history) counts.set(outcome, (counts.get(outcome) ?? 0) + 1);
  const timeline = history.length ? <Timeline items={history.map((row) => ({
    id: row.id, at: row.checked_at.toISOString(), title: marks[row.outcome].label,
    description: <p className="text-meta text-ink-muted">{row.status === null ? reasonLabels[row.reason_code] : `HTTP ${row.status}`}</p>,
  }))} /> : null;
  return <Card as="section" className="space-y-3">
    <SectionHeader title="Availability" action={<InfoTip topic="discover.status-and-evidence" label="availability" />} />
    <div className="flex flex-wrap items-center gap-2">
      {summary ? <AvailabilityMark state={stale ? "unknown" : state} /> :
        <StatusMark status="unknown" label={monitoring ? "Not yet checked" : "Check history unavailable"} />}
      {stale && <StatusMark status="review" label="Last check is stale" />}
      {summary && <span className="text-meta text-ink-muted">
        Checked <time dateTime={summary.last_checked_at.toISOString()}>{summary.last_checked_at.toISOString().slice(0, 10)} UTC</time>
      </span>}
    </div>
    {liveChecks === false && <p className="text-meta text-ink-muted">Live checks are disabled on this deployment. Any results below are recorded observations.</p>}
    {timeline ? <>
      {state === "unknown" && <p className="text-meta text-ink-muted">Recent observations appear below while a status is being established.</p>}
      {showBreakdown ? <>
        <p className="text-meta text-ink-muted">{history.length} recent recorded {history.length === 1 ? "check" : "checks"} for this revision</p>
        <dl className="staff-metric-strip">
          {[...counts].map(([outcome, count]) => <div key={outcome}>
            <dt>{marks[outcome].label}</dt><dd>{count}</dd>
            <meter min={0} max={history.length} value={count} aria-label={`${marks[outcome].label} share of recent checks`} />
          </div>)}
        </dl>
        <Disclosure label="Recorded check history">{timeline}</Disclosure>
      </> : timeline}
    </> : <p className="text-ink-muted">{monitoring ? "No checks have been recorded for this revision." : "Check history is temporarily unavailable."}</p>}
  </Card>;
}
