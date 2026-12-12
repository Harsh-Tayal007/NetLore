import Link from "next/link";
import { creditWindows } from "../modules/contributors/contribution-window";
import { Disclosure } from "./ui/disclosure";
import { InfoTip } from "./ui/info-tip";
import { SectionHeader } from "./ui/section-header";

export function ContributionActivity({ path, weeks, days, activity }: {
  path: string; weeks: number; days: string[]; activity: { day: string; count: number }[];
}) {
  const byDay = new Map(activity.map(({ day, count }) => [day, count]));
  const total = activity.reduce((count, item) => count + item.count, 0);
  const dayLabel = (day: string, count: number) => `${day} UTC · ${count} ${count === 1 ? "published credit" : "published credits"}`;
  return <section className="profile-activity space-y-3" aria-labelledby="profile-activity-heading">
    <SectionHeader title="Contribution activity" id="profile-activity-heading" action={<InfoTip topic="contributors.credits" />} />
    <nav className="flex flex-wrap gap-1" aria-label="Contribution date range">
      {creditWindows.map((span) => <Link key={span} className="directory-tab" href={span === 12 ? path : `${path}?weeks=${span}`}
        aria-current={span === weeks ? "page" : undefined} scroll={false}>{span} weeks</Link>)}
    </nav>
    <p className="text-meta text-ink-muted">{total} {total === 1 ? "published credit" : "published credits"} · {days[0]} to {days.at(-1)} UTC</p>
    {total > 0 ? <>
      <div className="contribution-chart-scroll" tabIndex={0} role="region" aria-label="Daily credit calendar">
        <div className="contribution-calendar" aria-hidden="true">
          {days.map((day) => {
            const count = byDay.get(day) ?? 0;
            return <span key={day} data-level={Math.min(count, 4)} title={dayLabel(day, count)} />;
          })}
        </div>
      </div>
      <p className="contribution-scale text-meta text-ink-muted">
        <span className="sr-only">Calendar scale from zero to four or more credits per day.</span>
        <span aria-hidden="true">0</span>{[0, 1, 2, 3, 4].map((level) => <span key={level} aria-hidden="true" data-level={level} />)}
        <span aria-hidden="true">4+</span>
      </p>
      <Disclosure label="Days with published credits">
        <ul className="contribution-dates">{activity.map(({ day, count }) => <li key={day}>{dayLabel(day, count)}</li>)}</ul>
      </Disclosure>
    </> : <p>No public credits were recorded in this period.</p>}
  </section>;
}
