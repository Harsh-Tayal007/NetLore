import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "../../../../components/ui/card";
import { PageHeader } from "../../../../components/ui/page-header";
import { SectionHeader } from "../../../../components/ui/section-header";
import { contributorMessage } from "../../../../modules/contributors/messages";
import { currentContributor } from "../../../../modules/contributors/session";
import { platformContext } from "../../../../modules/platform/access";
import { deleteAccount } from "../../../release-actions";

export default async function AccountData({ searchParams }: { searchParams: Promise<{ outcome?: string }> }) {
  const session = await currentContributor();
  if (!session) redirect("/login");
  const context = await platformContext(session.runtime.pool,session.id).catch(() => undefined);
  const fresh = context?.mfa_method === "totp" && !!context.verified_at && Date.now() - context.verified_at.getTime() < 300_000;
  const { outcome } = await searchParams;
  const message = outcome === "last_owner" ? "Assign another owner before deleting the final owner account." : contributorMessage(outcome);
  return <div className="max-w-reading space-y-5">
    <Link className="text-link underline" href="/account">Account</Link>
    <PageHeader title="Account data" />
    {message && <p role="status">{message}</p>}
    {!fresh && <p><Link className="text-link underline" href="/account/security">Verify your authenticator</Link> within five minutes of exporting or deleting your account.</p>}
    <Card as="section" className="space-y-2" aria-labelledby="export-account-data">
      <SectionHeader id="export-account-data" title="Download your account archive" />
      <p>The JSON file contains your profile, library, and activity in NetLore. Store it privately.</p>
      <form action="/account/data/export" method="post">
        <button className="button disabled:opacity-60" type="submit" disabled={!fresh}>Download account archive</button>
      </form>
    </Card>
    <Card as="section" variant="subtle" className="space-y-2" aria-labelledby="delete-account">
      <SectionHeader id="delete-account" title="Delete your account" />
      <p>Deletion is permanent. It removes your sign-in and private library and signs you out on every device. Published editorial history and restricted audit records can remain.</p>
      <form action={deleteAccount} className="max-w-sm space-y-3">
        <fieldset className="space-y-2" disabled={!fresh}>
          <label className="grid gap-1">Type DELETE to confirm<input name="confirmation" autoComplete="off" required pattern="DELETE" maxLength={6}
            className="min-h-touch rounded-control border border-control-border bg-surface px-3" /></label>
          <button className="button disabled:opacity-60" type="submit">Permanently delete account</button>
        </fieldset>
      </form>
    </Card>
  </div>;
}
