import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "../../../components/ui/card";
import { EmptyState } from "../../../components/ui/empty-state";
import { PageHeader } from "../../../components/ui/page-header";
import { currentContributor } from "../../../modules/contributors/session";
import { editorialMessage } from "../../../modules/editorial/messages";
import { reportReasons, reportTarget, reportTargets } from "../../../modules/moderation/input";
import { reportOptions } from "../../../modules/moderation/repository";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";
import { submitCommunityReport } from "../../community-actions";

export const metadata: Metadata = { title: "Report a record | NetLore", robots: { index: false, follow: false } };

export default async function ReportPage({ searchParams }: PageProps<"/report">) {
  const query = await searchParams;
  const target = reportTarget.safeParse(query).data;
  if (!target) notFound();
  const { kind, slug } = target;
  const runtime = getAuthRuntime();
  const record = runtime ? await reportOptions(runtime.pool,kind,slug).catch(() => undefined) : undefined;
  if (record===null) notFound();
  if (!record) return <EmptyState message="Reporting is temporarily unavailable." />;
  const session = await currentContributor();
  const message = query.outcome==="ok" ? "Report submitted for private review."
    : query.outcome==="duplicate" ? "You already have an open report for this record in that context."
    : query.outcome==="invalid" ? "Check the reason, review context and evidence URL." : editorialMessage(query.outcome);
  const bound = kind==="fandom" || kind==="pack";
  return <div className="mx-auto max-w-reading space-y-4">
    <Link className="record-title-link inline-flex min-h-touch items-center" href={reportTargets[kind].publicPath+slug}>Back to {record.title}</Link>
    <PageHeader title="Report an issue" description={record.title} />
    {message && <p role="status">{message}</p>}
    {query.outcome==="ok" ? <Link className="button" href="/rights#community-reports">View your reports</Link>
      : !session ? <p><Link className="text-link underline" href="/login">Sign in</Link> to file a report.</p>
      : <Card><form action={submitCommunityReport} className="space-y-3">
        <input type="hidden" name="kind" value={kind} /><input type="hidden" name="slug" value={slug} />
        <label className="field">Reason<select className="input" name="reason" required>
          <option value="">Choose a reason</option>
          {Object.entries(reportReasons).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {bound && record.contexts.length > 0 && <p className="text-meta text-ink-muted">Review context · {record.contexts[0].title}</p>}
        {!bound && record.contexts.length > 0 && <label className="field">Review context
          <select className="input" name="fandom" defaultValue=""><option value="">Site staff</option>
            {record.contexts.map(({ fandom,title }) => <option key={fandom} value={fandom}>{title} moderators</option>)}
          </select></label>}
        <label className="field">Details for reviewers<textarea className="input" name="details" maxLength={1000} rows={4} />
          <span className="text-meta text-ink-muted">Optional. Include only information needed to review the public record.</span>
        </label>
        <label className="field">Public evidence URL<input className="input" name="evidence" type="url" maxLength={2048}
          aria-describedby="report-evidence-hint" />
          <span id="report-evidence-hint" className="text-meta text-ink-muted">Optional HTTPS URL. Use a link with no query parameters or fragment.</span>
        </label>
        <button className="button button--primary">Send report</button>
      </form></Card>}
  </div>;
}
