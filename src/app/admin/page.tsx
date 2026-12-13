import Link from "next/link";
import { Card } from "../../components/ui/card";
import { InfoTip } from "../../components/ui/info-tip";
import { PageHeader } from "../../components/ui/page-header";
import { SectionHeader } from "../../components/ui/section-header";
import { StatCard } from "../../components/ui/stat-card";
import type { IconName } from "../../components/ui/icon";
import { EmptyState } from "../../components/ui/empty-state";
import { editorialQueue } from "../../modules/editorial/repository";
import { pendingFandomAssociations } from "../../modules/fandoms/repository";
import { databaseReady } from "../../modules/platform/health";
import { readRightsRequests } from "../../modules/platform/release/rights";
import { platformSnapshot } from "../../modules/platform/access";
import { currentStaff } from "./session";
import { canManagePlatform } from "./staff-links";
import { AuditTimeline, ServiceHealthRow, StaffNotice } from "./staff-panels";

const messages: Record<string, string> = {
  ok: "Change saved and audited.",
  unchanged: "The requested setting is already in place.",
  denied: "You do not have permission for this change.",
  invalid: "Check the submitted fields.",
  not_found: "Profile handle not found.",
  last_owner: "Assign a second owner before removing the final owner.",
  unavailable: "The change could not be saved. Try again later.",
};

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ outcome?: string }> }) {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  const { role, sessionId, settings: { pool } } = staff;
  const manager = canManagePlatform(role);
  const queues = [];
  if (role !== "moderator") queues.push({
    href: "/admin/reviews", label: "Pending Resource proposals", rows: editorialQueue(pool, sessionId, "reviews", "pending", null),
  });
  if (role !== "editor") queues.push({
    href: "/admin/reports", label: "Open reports", rows: editorialQueue(pool, sessionId, "reports", "open", null),
  });
  if (manager) queues.push({
    href: "/admin/rights", label: "Pending rights requests", rows: readRightsRequests(pool, sessionId, true, null),
  });
  const [ready, counts, { outcome }, snapshot, associations] = await Promise.all([
    databaseReady(pool),
    Promise.all(queues.map(async ({ href, label, rows }) => ({ href, label, count: (await rows.catch(() => null))?.length }))),
    searchParams,
    manager ? platformSnapshot(pool, sessionId).catch(() => null) : null,
    role !== "moderator" ? pendingFandomAssociations(pool, sessionId).catch(() => null) : null,
  ]);
  const audit = Array.isArray(snapshot?.audit) ? snapshot.audit.slice(0, 5) : undefined;
  return <section className="space-y-5">
    <PageHeader title="Overview" description="Review queues and system health for the staff console." info={<InfoTip topic="staff.system-status" />} />
    {typeof outcome === "string" && Object.hasOwn(messages, outcome) && <StaffNotice announce tone={outcome === "ok" ? "info" : "warning"}>
      <p>{messages[outcome]}</p>
    </StaffNotice>}
    <section className="space-y-3" aria-labelledby="staff-queues">
      <SectionHeader title="Queues" id="staff-queues" />
      <ul className="stat-grid staff-queue-overview">
        {role !== "moderator" && <li>
          <StatCard title="Pending Fandom links" icon="chat" value={associations?.count}
            hint={associations?.next ? "First 25 fandoms. Open the queue to see more." : undefined}
            action={<Link href="/admin/reviews#pending-associations" className="button button--ghost stat-action">Review links</Link>} />
        </li>}
        {counts.map(({ href, label, count }) => <li key={href}>
          <StatCard title={label} icon={queueIcons[href]} value={count !== undefined && count > 25 ? "25+" : count}
            hint={count !== undefined && count > 25 ? "Open the queue for more records." : undefined}
            info={href === "/admin/reviews" ? <InfoTip topic="staff.review-queue" /> : undefined}
            action={<Link href={href} className="button button--ghost stat-action">Open queue<span className="sr-only"> for {label.toLowerCase()}</span></Link>} />
        </li>)}
      </ul>
    </section>
    <div className="staff-panel-grid">
      <Card as="section" id="system-health" aria-labelledby="staff-health-heading" className="space-y-3">
        <SectionHeader title="System health" id="staff-health-heading"
          action={manager ? <Link href="/admin/operations" className="button button--ghost">View operations</Link> : undefined} />
        <dl className="divide-y divide-rule">
          <ServiceHealthRow name="Staff session" status="available" label="Authorized" />
          <ServiceHealthRow name="Database" status={ready ? "available" : "unavailable"} label={ready ? "Ready" : "Unavailable"} />
          <ServiceHealthRow name="External uptime monitor" status="unknown" label="Unconfigured" />
        </dl>
      </Card>
      {manager && <AuditTimeline events={audit} preview action={<Link className="button button--ghost" href="/admin/settings#staff-audit" prefetch={false}>View audit</Link>} />}
      {!manager && counts.every(({ count }) => count === 0) &&
        (role === "moderator" || (associations?.count === 0 && !associations.next)) &&
        <EmptyState message="Your review queues are clear." />}
    </div>
    {role !== "moderator" && <section className="staff-content-shortcuts" aria-label="Content management">
      <Link href="/admin/resources" className="button button--ghost" prefetch={false}>Manage resources</Link>
      {manager && <Link href="/admin/contributors" className="button button--ghost" prefetch={false}>Manage contributors</Link>}
    </section>}
  </section>;
}

const queueIcons: Record<string, IconName> = { "/admin/reviews": "docs", "/admin/reports": "flag", "/admin/rights": "account" };
