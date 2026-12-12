import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ResourceAvailability } from "../../../../components/resource-availability";
import { Card } from "../../../../components/ui/card";
import { PageHeader } from "../../../../components/ui/page-header";
import { SectionHeader } from "../../../../components/ui/section-header";
import { Timeline } from "../../../../components/ui/timeline";
import { loadPublicResource } from "../../../../modules/directory/pages";
import { readResourceMonitoring, recheckMessage } from "../../../../modules/directory/monitoring";
import { editorialMessage } from "../../../../modules/editorial/messages";
import { requestRevert } from "../../editorial-actions";
import { requestRecheck } from "../../monitor-actions";
import { currentStaff } from "../../session";
import { PlatformConfirmation } from "../../platform-confirmation";
import { StaffNotice } from "../../staff-panels";

export default async function ManageResource({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ outcome?: string; monitor?: string }>;
}) {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  if (staff.role === "moderator") notFound();
  const record = await loadPublicResource((await params).slug);
  if (record === null) notFound();
  if (!record) return <p>The resource could not be loaded.</p>;
  const canManageMonitoring = staff.role === "owner" || staff.role === "admin";
  const [monitoring, recheck, { outcome, monitor }] = await Promise.all([
    readResourceMonitoring(staff.settings.pool, record.id, record.revision).catch(() => undefined),
    canManageMonitoring ? staff.settings.pool.query<{ state: string }>(
      "SELECT public.resource_recheck_status($1,$2,$3) AS state", [staff.sessionId, record.slug, record.revision],
    ).then(({ rows }) => rows[0].state).catch(() => "unavailable") : undefined,
    searchParams,
  ]);
  const message = outcome === "ok" ? "Revert proposal submitted. Two independent reviewers must approve it." : editorialMessage(outcome);
  return <div className="staff-content-card space-y-4">
    <Link href="/admin/resources" className="button button--ghost">Back to resources</Link>
    <PageHeader title={record.title} description={`Current revision ${record.revision}`} actions={<>
      <Link href={`/resources/${record.slug}`} className="button">Public record</Link>
      <Link href={`/discover/submit?resource=${record.slug}`} className="button button--primary">Propose an edit</Link>
    </>} />
    {message && <StaffNotice announce>{message}</StaffNotice>}
    <ResourceAvailability monitoring={monitoring} showBreakdown />
    {canManageMonitoring && <Card as="section" className="space-y-3">
      <SectionHeader title="Manual recheck" />
      {recheckMessage(monitor) && <StaffNotice announce>{recheckMessage(monitor)}</StaffNotice>}
      {recheck === "ready" ? <PlatformConfirmation kind="primary" trigger="Request recheck"
        title="Check the published resource?"
        description="The worker checks the current approved revision through the isolated fetch service."
        fields={{ slug: record.slug, revision: String(record.revision) }} action={requestRecheck} />
        : <p>{recheckMessage(recheck)}</p>}
    </Card>}
    <Card as="section" className="space-y-3">
      <SectionHeader title="Publication history" />
      {record.history.length ? <Timeline items={record.history.map((row) => ({
        id: String(row.revision), title: `Revision ${row.revision}`, icon: "docs", at: row.publishedAt.toISOString(),
        description: <><p>{row.summary}</p>
          {row.revision < record.revision && <PlatformConfirmation kind="primary" trigger={`Propose revert to ${row.revision}`}
            title={`Propose a revert to revision ${row.revision}?`}
            description="This creates a proposal for independent review before any published record changes."
            fields={{ slug: record.slug, target: record.id, key: randomUUID(), base: String(record.revision), revert: String(row.revision) }}
            action={requestRevert} />}
        </>,
      }))} /> : <p>No earlier publication history is available.</p>}
    </Card>
  </div>;
}
