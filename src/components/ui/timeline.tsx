import type { ReactNode } from "react";
import { Disclosure } from "./disclosure";
import { Icon, type IconName } from "./icon";

export type TimelineItem = {
  id: string;
  title: string;
  at: string;
  dateLabel?: string;
  dateDetail?: string;
  icon?: IconName;
  description?: ReactNode;
  details?: ReactNode;
};

export function Timeline({ items, className = "" }: { items: readonly TimelineItem[]; className?: string }) {
  return <ol className={`timeline ${className}`}>
    {items.map(({ id, title, at, dateLabel, dateDetail, icon, description, details }) => {
      const date = dateLabel === undefined && at ? new Date(at) : undefined;
      const time = date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 16).replace("T", " ") + " UTC" : at;
      return <li key={id} className="timeline-item">
        <span className="timeline-icon" aria-hidden="true"><Icon name={icon ?? "activity"} size={15} /></span>
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="font-medium wrap-anywhere">{title}</span>
            {at ? <span className="inline-flex flex-wrap items-baseline gap-x-2 text-evidence text-ink-muted">
              <time dateTime={at} className="font-mono">{dateLabel ?? time}</time>{dateDetail && <span>{dateDetail}</span>}
            </span>
              : <span className="text-evidence text-ink-muted">{dateLabel}</span>}
          </div>
          {description}
          {details && <Disclosure label="Event details">{details}</Disclosure>}
        </div>
      </li>;
    })}
  </ol>;
}
