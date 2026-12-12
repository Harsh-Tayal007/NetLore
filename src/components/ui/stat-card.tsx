import type { ReactNode } from "react";
import { Card } from "./card";
import { Icon, type IconName } from "./icon";
import { Skeleton } from "./skeleton";

export type StatTone = "default" | "success" | "warning" | "danger";

export function StatCard({ title, value, subtitle, icon, info, change, tone = "default", hint, loading = false, action }: {
  title: string;
  value?: string | number | null;
  subtitle?: string;
  icon?: IconName;
  info?: ReactNode;
  change?: { value: string; comparison: string; direction: "positive" | "negative" | "neutral" };
  tone?: StatTone;
  hint?: string;
  loading?: boolean;
  action?: ReactNode;
}) {
  return <Card className="stat-card glass-tile" data-tone={tone}>
    <div className="flex flex-wrap items-center gap-2">
      {icon && <span className="stat-icon"><Icon name={icon} /></span>}
      <h3 className="flex-1 font-medium wrap-anywhere">{title}</h3>
      {info}
    </div>
    {loading ? <div role="status" className="stat-value"><span className="sr-only">Loading {title.toLowerCase()}</span>
      <Skeleton className="block h-8 w-3/5" />
    </div> : <p className={`stat-value ${value == null ? "stat-value--unavailable" : ""}`}>{value ?? "Unavailable"}</p>}
    {subtitle && <p className="text-meta text-ink-muted">{subtitle}</p>}
    {change && !loading && value != null && <p className="text-meta wrap-anywhere">
      <span data-direction={change.direction} className="stat-change">
        {change.direction === "positive" ? "↑ " : change.direction === "negative" ? "↓ " : ""}{change.value}
      </span>{" "}{change.comparison}
    </p>}
    {hint && <p className="text-meta text-ink-muted">{hint}</p>}
    {action}
  </Card>;
}
