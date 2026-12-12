import type { Metadata } from "next";
import Link from "next/link";
import { contributorMessage } from "../../../modules/contributors/messages";
import { contributorPrivate } from "../../../modules/contributors/repository";
import { currentContributor } from "../../../modules/contributors/session";
import { changeContributorAccount } from "../../contributor-actions";

export const metadata: Metadata = { title: "Suggestions | NetLore", robots: { index: false, follow: false } };
const field = "min-h-touch rounded-control border border-control-border bg-surface p-2";

export default async function Suggestions({ searchParams }: { searchParams: Promise<{ outcome?: string }> }) {
  const session = await currentContributor();
  const rows = session && await contributorPrivate(session.runtime.pool,session.id,"suggestions").catch(() => null);
  const status = contributorMessage((await searchParams).outcome, "Suggestion sent for private review.");
  return <section className="max-w-reading space-y-4">
    <h1 className="text-page font-semibold">Suggestions</h1>
    {status && <p role="status">{status}</p>}
    {!session ? <p><Link href="/login" className="text-link underline">Sign in</Link> to suggest an improvement.</p>
      : rows === null ? <p>Suggestions are temporarily unavailable.</p>
      : <>
        <p>Suggestions and staff replies are visible to you and the review team.</p>
        <form action={changeContributorAccount} className="space-y-3">
          <input name="action" type="hidden" value="suggest" />
          <label className="grid gap-1">Title<input name="title" className={field} maxLength={140} required /></label>
          <label className="grid gap-1">Suggestion<textarea name="body" className={field} rows={4} maxLength={2000} required /></label>
          <button type="submit" className="button">Send suggestion</button>
        </form>
        <h2 className="text-section font-semibold">Your recent suggestions</h2>
        {rows.length ? <ul className="divide-y divide-rule border-y border-rule">
          {rows.map((row) => <li key={row.id} className="space-y-1 wrap-anywhere py-3">
            <h3 className="font-medium">{row.title}</h3><p className="whitespace-pre-wrap">{row.body}</p>
            <p className="capitalize">{row.state}</p>
            {row.response && <div><p className="font-medium">Staff response</p><p className="whitespace-pre-wrap">{row.response}</p></div>}
          </li>)}
        </ul> : <p>You haven’t sent a suggestion yet.</p>}
      </>}
  </section>;
}
