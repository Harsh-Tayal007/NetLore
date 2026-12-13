import Link from "next/link";
import { z } from "zod";
import { Card } from "../../../components/ui/card";
import { SectionHeader } from "../../../components/ui/section-header";
import { editorialQueue } from "../../../modules/editorial/repository";
import { QueueNavigation } from "../queue-navigation";
import type { currentStaff } from "../session";
import { WorkflowStatus } from "../staff-panels";

const states = z.enum(["pending", "published", "rejected"]);
export type ReviewQuery = { state?: string; after?: string; outcome?: string; fandomAfter?: string };
type ReviewFilter = { state: z.infer<typeof states>; after: string | null };

export function reviewFilter(query: ReviewQuery, defaultState?: string): ReviewFilter {
  return {
    state: states.safeParse(query.state).data ?? states.safeParse(defaultState).data ?? "pending",
    after: z.uuid().safeParse(query.after).data ?? null,
  };
}

export function reviewQueueHref(filter: ReviewFilter, id?: string) {
  const params = new URLSearchParams({ state: filter.state });
  if (filter.after) params.set("after", filter.after);
  return `/admin/reviews${id ? `/${id}` : ""}?${params}`;
}

export async function ReviewQueue({ staff, filter, selected }: {
  staff: Extract<Awaited<ReturnType<typeof currentStaff>>, { state: "ready" }>;
  filter: ReviewFilter;
  selected?: string;
}) {
  const rows = await editorialQueue(staff.settings.pool, staff.sessionId, "reviews", filter.state, filter.after).catch(() => null);
  return <Card as="section" aria-labelledby="proposal-queue-heading" className={`space-y-2 ${selected ? "staff-queue-selected" : ""}`}>
    <SectionHeader id="proposal-queue-heading" title="Resource proposals" />
    {selected && <Link className="link" href="/admin/reviews#pending-associations">Pending Fandom associations</Link>}
    <QueueNavigation path="/admin/reviews" selection={filter.state} states={states.options} />
    {rows === null ? <p>The review queue is unavailable.</p> : !rows.length ? <p>No {filter.state} Resource proposals.</p>
      : <ul className="staff-queue-list divide-y divide-rule">
        {rows.slice(0, 25).map((row) => <li key={row.id}>
          <Link href={reviewQueueHref(filter, row.id)} prefetch={false} className="staff-queue-link"
            aria-current={selected === row.id ? "page" : undefined}>
            <span className="font-medium wrap-anywhere">{row.title}</span>
            <span className="flex flex-wrap items-center gap-2 text-meta text-ink-muted">
              <WorkflowStatus value={row.state} />
              <time className="font-mono text-evidence" dateTime={row.createdAt}>{row.createdAt.slice(0, 10)}</time>
            </span>
            {row.highRisk && <span className="text-meta text-ink-muted">{row.approvals} of 2 approvals</span>}
          </Link>
        </li>)}
      </ul>}
    {rows && rows.length > 25 && <QueueNavigation path="/admin/reviews" selection={filter.state} states={states.options} next={rows[24].id} />}
    {filter.after && <Link className="button button--ghost" href={reviewQueueHref({ ...filter, after: null })}>First page</Link>}
  </Card>;
}
