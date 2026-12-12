import type { ComponentProps, ReactNode } from "react";
import { Card } from "../../components/ui/card";
import { SectionHeader } from "../../components/ui/section-header";
import { StatusMark } from "../../components/ui/status-mark";
import type { ManagementSnapshot } from "../../modules/platform/access";
import { Timeline, type TimelineItem } from "../../components/ui/timeline";
import { isGeneratedHandle } from "../../components/profile-handle";

const outcomes: Record<string, ComponentProps<typeof StatusMark>["status"]> = {
  open: "review", pending: "review", disputed: "review", uncertain: "review",
  published: "available", documented: "available", resolved: "available", approved: "available", accepted: "available",
  rejected: "unavailable", dismissed: "unavailable", revoked: "unavailable", closed: "unavailable",
};

export function WorkflowStatus({ value }: { value: string }) {
  return <StatusMark status={Object.hasOwn(outcomes, value) ? outcomes[value] : "unknown"}
    label={value.charAt(0).toUpperCase() + value.slice(1).replaceAll("_", " ")} />;
}

export function StaffNotice({ children, tone = "info", announce = false }: {
  children: ReactNode; tone?: "info" | "warning"; announce?: boolean;
}) {
  return <div className="staff-notice" data-tone={tone} role={announce ? "status" : undefined}>{children}</div>;
}

export function ServiceHealthRow({ name, description, status, label }: {
  name: string; description?: string; status: ComponentProps<typeof StatusMark>["status"]; label: string;
}) {
  return <div className="service-health-row">
    <dt>{name}{description && <span className="block text-meta text-ink-muted">{description}</span>}</dt>
    <dd><StatusMark status={status} label={label} /></dd>
  </div>;
}

const auditActions: Record<string, { title: string; icon: TimelineItem["icon"] }> = {
  "owner.bootstrap": { title: "Owner assigned", icon: "shield" },
  "role.grant": { title: "Staff role granted", icon: "shield" },
  "role.revoke": { title: "Staff role revoked", icon: "shield" },
  "flag.set": { title: "Setting changed", icon: "settings" },
  "resource.seed": { title: "Resource seeded", icon: "discover" },
  "resource.publish": { title: "Resource revision published", icon: "discover" },
  "resource.review": { title: "Proposal reviewed", icon: "docs" },
  "resource.report_review": { title: "Report reviewed", icon: "flag" },
  "contributor.invite": { title: "Editor invitation changed", icon: "account" },
  "contributor.application": { title: "Application reviewed", icon: "account" },
  "contributor.credit": { title: "Contributor credit revoked", icon: "account" },
  "contributor.suggestion": { title: "Suggestion reviewed", icon: "docs" },
  "rights.review": { title: "Rights request reviewed", icon: "shield" },
  "job.retry": { title: "Background job requeued", icon: "activity" },
  "archive.publish": { title: "Archive revision published", icon: "docs" },
  "archive.reject": { title: "Archive revision rejected", icon: "docs" },
  "archive.hide": { title: "Archive entry withdrawn", icon: "docs" },
  "archive.hide_counts": { title: "Archive ratio counts withdrawn", icon: "docs" },
  "account.delete": { title: "Account deleted", icon: "account" },
};

type AuditEvent = ManagementSnapshot["audit"][number] & { target_type?: string; reason_code?: string };

function auditSource(code: string | undefined) {
  if (code === "staff_request") return "Staff request";
  if (code === "local_operator") return "Local operator";
  if (code === "account_request") return "Account request";
  return undefined;
}

function auditTarget(event: AuditEvent) {
  if (!event.target) return "Removed profile";
  if (event.action === "account.delete" || event.target_type === "account") return "Account record";
  if (isGeneratedHandle(event.target)) return "Generated profile reference";
  if (event.action === "flag.set") return event.target.replaceAll("_", " ");
  return event.target;
}

export function AuditTimeline({ events, preview = false, action }: {
  events?: readonly AuditEvent[]; preview?: boolean; action?: ReactNode;
}) {
  const items = events?.map((event) => {
    const presentation = Object.hasOwn(auditActions, event.action) ? auditActions[event.action]
      : { title: event.publication_reason ? "Record published" : "Audit event" };
    const source = auditSource(event.reason_code);
    return {
      id: event.id, ...presentation, at: event.occurred_at,
      description: preview ? <p className="text-meta text-ink-muted">{event.value.replaceAll("_", " ")}</p> : undefined,
      details: preview ? undefined : <dl className="staff-details">
        <div><dt>Action</dt><dd className="font-mono">{event.action}</dd></div>
        <div><dt>Target</dt><dd>{auditTarget(event)}</dd></div>
        <div><dt>Outcome</dt><dd>{event.value.replaceAll("_", " ")}</dd></div>
        {event.publication_reason && <div><dt>Publication reason</dt><dd>{event.publication_reason}</dd></div>}
        {event.editorial_note && <div><dt>Editorial note</dt><dd className="whitespace-pre-wrap wrap-anywhere">{event.editorial_note}</dd></div>}
        {source && <div><dt>Source</dt><dd>{source}</dd></div>}
      </dl>,
    };
  });
  const id = preview ? "staff-audit-preview" : "staff-audit";
  return <Card as="section" id={id} className="space-y-3" aria-labelledby={`${id}-heading`}>
    <SectionHeader id={`${id}-heading`} title={preview ? "Recent activity" : "Recent audit events"} action={action} />
    {items?.length ? <Timeline items={items} /> : <p className="text-ink-muted">
      {items ? "No audit events yet." : "Audit activity is temporarily unavailable."}
    </p>}
  </Card>;
}
