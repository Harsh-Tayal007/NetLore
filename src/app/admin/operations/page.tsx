import { notFound } from "next/navigation";
import { Card } from "../../../components/ui/card";
import { Disclosure } from "../../../components/ui/disclosure";
import { EmptyState } from "../../../components/ui/empty-state";
import { InfoTip } from "../../../components/ui/info-tip";
import { PageHeader } from "../../../components/ui/page-header";
import { SectionHeader } from "../../../components/ui/section-header";
import { StatusMark } from "../../../components/ui/status-mark";
import { Timeline } from "../../../components/ui/timeline";
import { databaseReady } from "../../../modules/platform/health";
import { readOperations } from "../../../modules/platform/operations";
import { networkToolsConfigured, networkToolsReady } from "../../../modules/tools/network-readiness";
import { PlatformConfirmation } from "../platform-confirmation";
import { currentStaff } from "../session";
import { canManagePlatform } from "../staff-links";
import { ServiceHealthRow, StaffNotice } from "../staff-panels";
import { retryJob } from "./actions";

const messages: Record<string, string> = {
  queued: "Job requeued. The request was recorded in the audit log.",
  changed: "The job has changed. Review its current state before retrying.",
  denied: "You do not have permission to retry this job.",
  disabled: "The isolated fetch service is not ready.",
  unapproved: "This resource revision is not currently approved for monitoring.",
  limited: "A matching job is pending or its cooldown is still active.",
  unavailable: "The retry could not be saved. Try again later.",
};
const jobLabels = { recover_expired_leases: "Recover expired leases", observe_resource: "Observe public resource" };
const workerStatus = {
  recent: { status: "available", label: "Reporting" },
  stale: { status: "review", label: "Heartbeat stale" },
  offline: { status: "unavailable", label: "Offline" },
  stopped: { status: "unknown", label: "Stopped cleanly" },
  failed: { status: "unavailable", label: "Worker failed" },
} as const;
const jobStatus = {
  queued: { status: "unknown", label: "Queued" },
  running: { status: "available", label: "Running" },
  expired: { status: "review", label: "Lease expired" },
  done: { status: "available", label: "Completed" },
  dead: { status: "unavailable", label: "Dead" },
} as const;

function Time({ at }: { at?: string | null }) {
  if (!at) return <span className="text-ink-muted">No record</span>;
  return <time className="font-mono text-evidence" dateTime={at}>{new Date(at).toISOString().slice(0, 16).replace("T", " ")} UTC</time>;
}

export default async function Operations({ searchParams }: { searchParams: Promise<{ outcome?: string }> }) {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  if (!canManagePlatform(staff.role)) notFound();
  const { settings: { pool }, sessionId } = staff;
  const inspectionsConfigured = networkToolsConfigured();
  const [snapshot, dbReady, inspectionsReady, { outcome }] = await Promise.all([
    readOperations(pool, sessionId).catch(() => null),
    databaseReady(pool),
    inspectionsConfigured ? networkToolsReady(pool).catch(() => null) : false,
    searchParams,
  ]);
  const scheduled = process.env.NETLORE_WORKER_MODE === "scheduled";
  const schedule = snapshot?.schedule;
  const nextHour = new Date();
  nextHour.setUTCMinutes(60, 0, 0);
  const reporting = snapshot?.workers.filter(({ state }) => state === "recent") ?? [];
  const worker = reporting[0] ?? snapshot?.workers[0];
  const recentMaintenance = snapshot?.recentJobs.find((job) => job.kind === "recover_expired_leases");
  const queueMetrics = snapshot ? [
    { label: "Queued", count: snapshot.queue.queued }, { label: "Running", count: snapshot.queue.running },
    { label: "Expired leases", count: snapshot.queue.expired, tone: "warning" }, { label: "Dead", count: snapshot.queue.dead, tone: "danger" },
  ] : [];
  const queueTotal = queueMetrics.reduce((total, item) => total + item.count, 0);

  return <section className="space-y-5">
    <PageHeader title="Operations" description="Worker activity, background jobs, and recorded monitoring results."
      info={<InfoTip topic="staff.system-status" />} />
    {typeof outcome === "string" && Object.hasOwn(messages, outcome) && <StaffNotice announce tone={outcome === "queued" ? "info" : "warning"}>{messages[outcome]}</StaffNotice>}
    <Card as="section" variant="raised" className="space-y-3">
      <SectionHeader title="Service health" />
      <dl className="divide-y divide-rule">
        <ServiceHealthRow name="Database readiness" status={dbReady ? "available" : "unavailable"} label={dbReady ? "Readiness check passed" : "Unavailable"} />
        {scheduled ? <ServiceHealthRow name="Scheduled worker" status={schedule?.ready ? "available" : "unavailable"}
          label={!snapshot ? "Unavailable" : !schedule ? "Awaiting first run" : schedule.ready ? "Maintenance current"
            : schedule.running ? "Running · awaiting success" : "Check failed, interrupted or overdue maintenance"} />
        : <ServiceHealthRow name="Persistent worker heartbeat" {...(reporting.length > 1
          ? { status: "review", label: `${reporting.length} workers reported recently` }
          : worker ? workerStatus[worker.state]
            : { status: "unknown", label: snapshot ? "No heartbeat recorded" : "Unavailable" })} />}
        <ServiceHealthRow name="Isolated fetch" status={!scheduled && snapshot?.fetchReady ? "available" : "unknown"}
          label={scheduled ? "Disabled" : snapshot ? snapshot.fetchReady ? "Ready" : "No verified worker" : "Unavailable"} />
        <ServiceHealthRow name="Network tools" status={inspectionsReady ? "available" : "unknown"}
          label={!inspectionsConfigured ? "Disabled" : inspectionsReady === null ? "Unavailable"
            : inspectionsReady ? "Ready" : "Awaiting verified inspection worker"} />
        <ServiceHealthRow name="External uptime monitor" status="unknown" label="Unconfigured" />
      </dl>
      <p className="text-meta text-ink-muted">Readiness checks the minimum schema. Verify all migration checksums with
        <code> npm run {process.env.NODE_ENV === "development" ? "dev:status" : "production:check"}</code> in the operator terminal.</p>
      {!scheduled && reporting.length > 1 && <p className="text-meta text-ink-muted">Multiple workers reported within 90 seconds.
        Check for a pre-upgrade worker before stopping it from its own terminal. A recent heartbeat alone does not identify the lock holder.</p>}
    </Card>
    {!snapshot ? <EmptyState message="Operational data is temporarily unavailable." /> : <>
      <Card as="section" className="space-y-3" aria-labelledby="operations-queue">
        <SectionHeader title="Background queue" id="operations-queue" description="Current jobs by state. Completed jobs appear in recent activity." />
        <dl className="staff-metric-strip">
          {queueMetrics.map(({ label, count, tone }) => <div key={label} data-tone={count ? tone : undefined}>
            <dt>{label}</dt><dd>{count}</dd>
            {queueTotal > 0 && <meter min={0} max={queueTotal} value={count} aria-label={`${label} share of current queue`} />}
          </div>)}
        </dl>
      </Card>
      <div className="staff-panel-grid">
        <Card as="section" className="space-y-3">
          <SectionHeader title="Recorded activity" />
          <dl className="staff-details">
            <div><dt>Oldest queued job</dt><dd><Time at={snapshot.queue.oldestQueuedAt} /></dd></div>
            <div><dt>Last completed job</dt><dd><Time at={snapshot.lastCompletedAt} /></dd></div>
            <div><dt>Last resource check</dt><dd><Time at={snapshot.lastCheckAt} /></dd></div>
            <div><dt>Last successful resource check</dt><dd><Time at={snapshot.lastSuccessAt} /></dd></div>
            <div><dt>Lease recovery in recent jobs</dt><dd>{recentMaintenance
              ? <><StatusMark {...jobStatus[recentMaintenance.state]} /> <Time at={recentMaintenance.queuedAt} /></>
              : <span className="text-ink-muted">No recovery job in this sample</span>}</dd></div>
            <div><dt>Last availability alert delivery</dt><dd>{snapshot.lastDelivery ? <>
              <span>{snapshot.lastDelivery.created} created · </span><Time at={snapshot.lastDelivery.at} />
            </> : <Time />}</dd></div>
          </dl>
        </Card>
        <Card as="section" className="space-y-3">
          {scheduled ? <>
            <SectionHeader title="Hourly maintenance" description="Expected hourly in UTC. Delivery can vary by 15 minutes." />
            <dl className="staff-details">
              <div><dt>Last start</dt><dd><Time at={schedule?.started} /></dd></div>
              <div><dt>Last success</dt><dd><Time at={schedule?.success} /></dd></div>
              <div><dt>Last failure</dt><dd><Time at={schedule?.failure} /></dd></div>
              <div><dt>Next scheduled hour</dt><dd><Time at={nextHour.toISOString()} /></dd></div>
            </dl>
          </> : <>
          <SectionHeader title="Worker instances" description="Up to 12 most recent heartbeats." />
          {snapshot.workers.length ? <ul role="list" className="record-list">
            {snapshot.workers.map((item) => <li className="record-row" key={item.id}>
              <div><code className="wrap-anywhere">{item.id}</code><p className="text-meta text-ink-muted">Version {item.version}</p></div>
              <div><StatusMark {...workerStatus[item.state]} /><p><Time at={item.lastSeenAt} /></p></div>
            </li>)}
          </ul> : <p className="text-ink-muted">No worker heartbeats recorded.</p>}
          </>}
        </Card>
      </div>
      <Card as="section" className="space-y-3">
        <SectionHeader title="Dead jobs" description="Up to 20 most recently exhausted jobs." />
        {snapshot.deadJobs.length ? <>
          <ul role="list" className="record-list">
            {snapshot.deadJobs.map((job) => <li className="record-row" key={job.id}>
              <div className="space-y-1">
                <h3 className="font-medium">{jobLabels[job.kind]}</h3>
                <code className="block text-evidence wrap-anywhere">{job.id}</code>
                <p className="text-meta text-ink-muted">{job.attempts} of {job.maxAttempts} attempts · {job.errorCode === "lease_expired" ? "Lease expired" : "Handler failed"}</p>
              </div>
              <div className="space-y-2">
                <p><Time at={job.finishedAt} /></p>
                {job.kind === "observe_resource" && !snapshot.fetchReady
                  ? <p className="text-meta text-ink-muted">Retry requires the isolated fetch service.</p>
                  : <PlatformConfirmation kind="primary" trigger="Retry job" title="Retry this background job?"
                    description="This returns the dead job to the queue and adds an audit entry. Current approval and cooldown rules still apply."
                    fields={{ id: job.id, finishedAt: job.finishedAt }} action={retryJob} />}
              </div>
            </li>)}
          </ul>
        </> : <p className="text-ink-muted">No dead jobs recorded.</p>}
      </Card>
      <Disclosure label="Recent queue activity">
        <p className="mb-3 text-meta text-ink-muted">Up to 12 recent jobs, ordered by enqueue time.</p>
        {snapshot.recentJobs.length ? <Timeline items={snapshot.recentJobs.map((job) => ({
          id: job.id, title: jobLabels[job.kind], at: job.queuedAt,
          icon: job.state === "done" ? "check" : job.state === "dead" ? "flag" : "activity",
          description: <StatusMark {...jobStatus[job.state]} />,
          details: <><code className="text-evidence wrap-anywhere">{job.id}</code>
            {job.state === "queued" && <p className="text-meta">Eligible <Time at={job.runAt} /></p>}</>,
        }))} /> : <p className="text-ink-muted">No background jobs recorded.</p>}
      </Disclosure>
      <p className="text-meta text-ink-muted">Snapshot taken <Time at={snapshot.measuredAt} /></p>
    </>}
  </section>;
}
