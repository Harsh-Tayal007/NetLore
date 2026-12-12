import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { currentContributor } from "../../../modules/contributors/session";
import { directorySlug } from "../../../modules/directory/input";
import { editorialMessage } from "../../../modules/editorial/messages";
import { reportTargets, stateLabels } from "../../../modules/moderation/input";
import { readOwnReports } from "../../../modules/moderation/repository";
import { readRightsRequests } from "../../../modules/platform/release/rights";
import { appealCommunityReport } from "../../community-actions";
import { requestRightsReview } from "../../release-actions";

export const metadata: Metadata = { title: "Rights requests | NetLore", robots: { index: false, follow: false } };
const field = "min-h-touch rounded-control border border-control-border bg-surface p-2";

export default async function Rights({ searchParams }: PageProps<"/rights">) {
  const query = await searchParams;
  const slug = directorySlug.safeParse(query.resource).data;
  const after = z.uuid().safeParse(query.after).data ?? null;
  const reportsAfter = z.uuid().safeParse(query.reportsAfter).data;
  const session = await currentContributor();
  const [entries,reports] = session ? await Promise.all([
    readRightsRequests(session.runtime.pool,session.id,false,after).catch(() => null),
    readOwnReports(session.runtime.pool,session.id,reportsAfter).catch(() => null),
  ]) : [null,null];
  const message = query.outcome === "ok" ? "Submitted for private review." : editorialMessage(query.outcome);
  const moderationMessage = query.moderation === "ok" ? "Appeal submitted for private review."
    : query.moderation === "duplicate" ? "An appeal has already been filed for this withdrawal." : editorialMessage(query.moderation);
  return <section className="max-w-reading space-y-4">
    <h1 className="text-page font-semibold">Rights requests and appeals</h1>
    {message && <p role="status">{message}</p>}
    {!session ? <p><Link href="/login" className="text-link underline">Sign in</Link> to request removal or appeal an eligible decision.</p> : <>
      <p>Describe the issue and provide only the information staff need to review it. Your submission is private.</p>
      <form action={requestRightsReview} className="space-y-3">
        <label className="grid gap-1">Published resource slug<input name="slug" className={field} defaultValue={slug} maxLength={80} required pattern="[a-z0-9]+(-[a-z0-9]+)*" /></label>
        <label className="grid gap-1">Reason for removal<textarea name="details" className={field} rows={4} maxLength={2000} required /></label>
        <button className="button" type="submit">Request removal</button>
      </form>
      <h2 className="text-section font-semibold">Your requests and related decisions</h2>
      {!entries ? <p>Requests are temporarily unavailable.</p> : entries.length ? <ul className="divide-y divide-rule border-y border-rule">
        {entries.slice(0,25).map((item) => <li key={item.id} className="space-y-2 wrap-anywhere py-3">
          <p><strong>{item.slug}</strong> · {item.kind} · {item.state}{item.effect && item.effect !== "none" ? ` · ${item.effect}` : ""}</p>
          {item.details && <p className="whitespace-pre-wrap">{item.details}</p>}
          {item.reason && <p className="whitespace-pre-wrap">{item.reason}</p>}
          {item.canAppeal && <form action={requestRightsReview} className="space-y-2">
            <input type="hidden" name="previous" value={item.id} />
            <label className="grid gap-1">Appeal details<textarea name="details" className={field} rows={3} maxLength={2000} required /></label>
            <button className="button" type="submit">Submit appeal</button>
          </form>}
        </li>)}
      </ul> : <p>No requests or related decisions yet.</p>}
      {entries && entries.length > 25 && <Link className="button" href={`/rights?after=${entries[24].id}`}>Next page</Link>}
      <section id="community-reports" aria-labelledby="community-reports-title" className="space-y-3">
        <h2 id="community-reports-title" className="text-section font-semibold">Community reports and appeals</h2>
        {moderationMessage && <p role="status">{moderationMessage}</p>}
        {!reports ? <p>Reports are temporarily unavailable.</p> : reports.length ? <ul className="divide-y divide-rule border-y border-rule">
          {reports.slice(0,25).map((item) => <li key={item.id} className="space-y-2 wrap-anywhere py-3">
            <p><strong>{item.slug}</strong> · {reportTargets[item.kind].label} ·{" "}
              {item.appeal && item.state==="resolved" ? "Appeal accepted · Record restored"
                : <>{item.appeal && "Appeal · "}{stateLabels[item.state]}</>}</p>
            {item.details && <p className="whitespace-pre-wrap">{item.details}</p>}
            {item.correction && <p className="whitespace-pre-wrap">Correction requested. {item.correction}</p>}
            {item.decision && <p className="whitespace-pre-wrap">Decision. {item.decision}</p>}
            {item.canAppeal && <form action={appealCommunityReport} className="space-y-2">
              <input type="hidden" name="previous" value={item.id} />
              <label className="grid gap-1">Appeal details<textarea name="details" className={field} rows={3} maxLength={1000} required /></label>
              <button className="button">Appeal withdrawal</button>
            </form>}
          </li>)}
        </ul> : <p>No community reports or related decisions yet.</p>}
        <div className="flex flex-wrap gap-2">
          {reportsAfter && <Link className="button" href="/rights#community-reports">First page</Link>}
          {reports && reports.length > 25 && <Link className="button" href={`/rights?reportsAfter=${reports[24].id}#community-reports`}>Next reports page</Link>}
        </div>
      </section>
    </>}
  </section>;
}
