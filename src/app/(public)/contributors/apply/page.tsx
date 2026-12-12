import type { Metadata } from "next";
import Link from "next/link";
import { contributorMessage } from "../../../../modules/contributors/messages";
import { applicationsOpen, contributorPrivate } from "../../../../modules/contributors/repository";
import { currentContributor } from "../../../../modules/contributors/session";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { changeContributorAccount } from "../../../contributor-actions";

export const metadata: Metadata = { title: "Contributor application | NetLore", robots: { index: false, follow: false } };
const field = "min-h-touch rounded-control border border-control-border bg-surface p-2";

export default async function Apply({ searchParams }: { searchParams: Promise<{ outcome?: string }> }) {
  const runtime = getAuthRuntime();
  const open = runtime && await applicationsOpen(runtime.pool).catch(() => undefined);
  const session = open ? await currentContributor() : null;
  const account = session && await contributorPrivate(session.runtime.pool,session.id,"account").catch(() => null);
  const status = contributorMessage((await searchParams).outcome, "Application submitted for private review.");
  return <section className="max-w-reading space-y-4">
    <Link href="/contributors" className="text-link underline">Contributors</Link>
    <h1 className="text-page font-semibold">Contributor application</h1>
    {status && <p role="status">{status}</p>}
    {open === undefined || open === null ? <p>Applications are temporarily unavailable.</p>
      : !open ? <p>Contributor applications are closed.</p>
      : !session ? <p><Link href="/login" className="text-link underline">Sign in</Link> to apply.</p>
      : !account ? <p>Your application status is temporarily unavailable.</p>
      : account.application === "pending" ? <p>Someone from the review team will review your application.</p>
      : account.application === "approved" ? <p>Your application was approved.{account.invites.length > 0 && <> Open <Link href="/account" className="text-link underline">Account</Link> to accept your invitation.</>}</p>
      : <form action={changeContributorAccount} className="space-y-3">
        <input name="action" type="hidden" value="apply" />
        {account.application === "declined" && <p>Your previous application was declined.</p>}
        <p>Only the review team can see your application. Include public examples of work you want them to review.</p>
        <label className="grid gap-1">Why you want to contribute<textarea name="motivation" className={field} rows={4} maxLength={1200} required /></label>
        <label className="grid gap-1">Relevant experience<textarea name="expertise" className={field} rows={3} maxLength={600} required /></label>
        {[1,2,3].map((index) => <label key={index} className="grid gap-1">Sample link {index} (optional)<input name="link" type="url" className={field} maxLength={2048} /></label>)}
        <button type="submit" className="button">Submit application</button>
      </form>}
  </section>;
}
