import Link from "next/link";
import { z } from "zod";
import { Card } from "../../../components/ui/card";
import { Disclosure } from "../../../components/ui/disclosure";
import { EmptyState } from "../../../components/ui/empty-state";
import { PageHeader } from "../../../components/ui/page-header";
import { directorySlug } from "../../../modules/directory/input";
import { editorialMessage } from "../../../modules/editorial/messages";
import { evidenceLink, reportDecisions, reportKinds, reportReasons, reportStates, reportTargets, stateLabels } from "../../../modules/moderation/input";
import type { QueueReport, ReportFilters } from "../../../modules/moderation/repository";
import { decideCommunityReport } from "../../community-actions";
import { StaffNotice } from "../staff-panels";
import { StaffSubmit } from "../staff-submit";

export function reviewFilters(query: Record<string,string | string[] | undefined>): ReportFilters {
  return { state: query.state==="all" ? undefined : reportStates.safeParse(query.state).data ?? "open",
    kind: reportKinds.safeParse(query.kind).data, fandom: directorySlug.safeParse(query.fandom).data,
    assignment: z.enum(["mine","unassigned"]).safeParse(query.assignment).data, after: z.uuid().safeParse(query.after).data };
}

function CaseFields({ report, scoped }: { report: QueueReport; scoped: boolean }) {
  return <><input type="hidden" name="id" value={report.id} /><input type="hidden" name="version" value={report.version} />
    {scoped && <input type="hidden" name="scoped" value="1" />}</>;
}

function CaseActions({ report, scoped }: { report: QueueReport; scoped: boolean }) {
  if (!report.canAct) return null;
  const canDecide = !report.assignee || report.mine || report.canAssign;
  return <div className="space-y-2">
    <div className="archive-filterbar">
      {canDecide && <form action={decideCommunityReport}>
        <CaseFields report={report} scoped={scoped} />
        <StaffSubmit name="action" value={report.mine ? "release" : "claim"}>{report.mine ? "Release" : "Claim"}</StaffSubmit>
      </form>}
      {report.canAssign && <form action={decideCommunityReport} className="archive-filterbar">
        <CaseFields report={report} scoped={scoped} />
        <label className="field">Assign to profile handle<input className="input" name="assignee" maxLength={80} required /></label>
        <StaffSubmit name="action" value="assign">Assign</StaffSubmit>
        {report.assignee && !report.mine && <StaffSubmit name="action" value="release" formNoValidate>Release assignment</StaffSubmit>}
      </form>}
    </div>
    {canDecide && <Disclosure label={report.previous ? "Review appeal" : "Record a decision"}>
      <form action={decideCommunityReport} className="space-y-3">
        <CaseFields report={report} scoped={scoped} />
        <label className="field">Decision note<textarea className="input" name="note" required maxLength={500} rows={3} />
          <span className="text-meta text-ink-muted">Visible to the reporter and the affected author where applicable.</span>
        </label>
        <div className="flex flex-wrap gap-2">
          {report.previous ? <StaffSubmit kind="primary" name="action" value="restore">Accept appeal and restore</StaffSubmit> : <>
            {!report.correction && <StaffSubmit name="action" value="correction">Request correction</StaffSubmit>}
            <StaffSubmit kind="primary" name="action" value="resolved">Resolve</StaffSubmit>
            {report.canWithdraw && <StaffSubmit kind="danger" name="action" value="withdraw">Withdraw reported revision</StaffSubmit>}
          </>}
          <StaffSubmit name="action" value="dismissed">{report.previous ? "Decline appeal" : "Dismiss"}</StaffSubmit>
        </div>
      </form>
    </Disclosure>}
  </div>;
}

export function ReportWorkspace({ rows, filters, outcome, scoped = false, manager = false }: {
  rows: QueueReport[] | null; filters: ReportFilters; outcome: unknown; scoped?: boolean; manager?: boolean;
}) {
  const path = scoped ? "/account/fandoms/reports" : "/admin/reports";
  const url = (cursor?: string) => {
    const params = new URLSearchParams();
    for (const [key,value] of Object.entries({ ...filters,state: filters.state ?? "all",after: cursor })) if (value) params.set(key,value);
    return path+"?"+params;
  };
  const message = outcome==="unchanged" ? "The assignment is already up to date." : editorialMessage(outcome);
  return <section className="space-y-4">
    <PageHeader title={scoped ? "Assigned community reports" : "Moderation queue"}
      description={scoped ? "Review reports filed in your assigned fandoms." : "Review reports across the published catalogues."}
      actions={manager ? <Link className="button" href="/admin/rights">Resource rights requests</Link> : undefined} />
    {message && <StaffNotice announce>{message}</StaffNotice>}
    <form action={path} className="archive-filterbar glass-filterbar" aria-label="Filter reports">
      <label>State<select className="input" name="state" defaultValue={filters.state ?? "all"}>
        {Object.entries(stateLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
        <option value="all">All states</option>
      </select></label>
      <label>Record type<select className="input" name="kind" defaultValue={filters.kind ?? ""}>
        <option value="">All record types</option>
        {reportKinds.options.map((kind) => <option key={kind} value={kind}>{reportTargets[kind].label}</option>)}
      </select></label>
      <label>Fandom slug<input className="input" name="fandom" defaultValue={filters.fandom} maxLength={80} /></label>
      <label>Assignment<select className="input" name="assignment" defaultValue={filters.assignment ?? ""}>
        <option value="">All assignments</option><option value="mine">Assigned to me</option><option value="unassigned">Unassigned</option>
      </select></label>
      <button className="button">Apply filters</button>
    </form>
    {!rows ? <EmptyState message={scoped ? "Assigned reports are unavailable." : "The moderation queue is unavailable."} />
      : !rows.length ? <EmptyState message="No reports match these filters." /> : <ul className="space-y-3">
        {rows.slice(0,25).map((report) => {
          const target = reportTargets[report.kind];
          const evidence = report.evidence && evidenceLink(report.evidence);
          const publicLink = target.publicPath+report.slug;
          const correctionLink = scoped ? report.kind==="fandom" ? "/account/fandoms/manage/"+report.slug : null
            : manager ? target.staffPath+report.slug : null;
          return <li key={report.id}><Card as="article" className="space-y-2 wrap-anywhere">
            <header className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-meta text-ink-muted">{target.label}{report.fandom && " · "+report.fandom}{report.previous && " · Appeal"}</p>
                <h2 className="font-semibold">{report.title
                  ? <Link className="record-title-link" href={publicLink}>{report.title}</Link> : report.slug}</h2>
              </div>
              <p className="text-meta text-ink-muted">{report.previous && report.state==="resolved" ? "Restored" : stateLabels[report.state]} · {report.assignee ?? "Unassigned"}</p>
            </header>
            <p className="text-meta text-ink-muted">{reportReasons[report.reason as keyof typeof reportReasons] ?? "Withdrawal appeal"} ·{" "}
              <time dateTime={report.createdAt}>{report.createdAt.slice(0,10)}</time></p>
            {report.details && <p className="whitespace-pre-wrap">{report.details}</p>}
            {evidence && <a className="text-link underline" href={evidence} rel="noreferrer">Open supplied evidence</a>}
            {report.correction && <p className="whitespace-pre-wrap">Correction requested. {report.correction}</p>}
            {report.decision && <p className="whitespace-pre-wrap">Decision. {report.decision}</p>}
            {correctionLink && !report.previous && <Link className="text-link underline inline-flex min-h-touch items-center" href={correctionLink}>Open editorial record</Link>}
            <CaseActions report={report} scoped={scoped} />
            {report.history.length > 0 && <Disclosure label="Moderation history">
              <ol className="record-list">{report.history.map(({ action,at,actor },i) => <li className="record-row" key={at+i}>
                <span>{reportDecisions[action as keyof typeof reportDecisions] ?? "Appeal submitted"}{actor && " · "+actor}</span>
                <time dateTime={at} className="text-meta text-ink-muted">{at.slice(0,16).replace("T"," ")} UTC</time>
              </li>)}</ol>
            </Disclosure>}
          </Card></li>;
        })}
      </ul>}
    {!!(filters.after || (rows && rows.length>25)) && <nav className="archive-filterbar" aria-label="Report pages">
      {filters.after && <Link className="button" href={url()}>First page</Link>}
      {rows && rows.length>25 && <Link className="button" href={url(rows[24].id)}>Next page</Link>}
    </nav>}
  </section>;
}
