import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { ContributorIdentity } from "../../../../components/contributor-identity";
import { Card } from "../../../../components/ui/card";
import { InfoTip } from "../../../../components/ui/info-tip";
import { PageHeader } from "../../../../components/ui/page-header";
import { readAccount } from "../../../../modules/platform/auth/account";
import { contributorMessage } from "../../../../modules/contributors/messages";
import { contributorPrivate } from "../../../../modules/contributors/repository";
import { currentContributor } from "../../../../modules/contributors/session";
import { changeContributorAccount } from "../../../contributor-actions";

export default async function EditProfile({ searchParams }: { searchParams: Promise<{ outcome?: string }> }) {
  const session = await currentContributor();
  if (!session) redirect("/login");
  const { auth, db, pool } = session.runtime;
  const [account, contributions] = await Promise.all([readAccount(auth,db,await headers()),contributorPrivate(pool,session.id,"account")]).catch(() => [null,null]);
  const message = contributorMessage((await searchParams).outcome, "Profile settings saved.");
  return <section className="max-w-reading space-y-4">
    <PageHeader title="Public profile settings" info={<InfoTip topic="account.profile-handle" />}
      actions={account?.visibility === "public" ? <Link className="button button--ghost" href={`/u/${account.handle}`}>View public profile</Link> : undefined} />
    {message && <p role="status">{message}</p>}
    {account && contributions ? <>
      <ContributorIdentity compact name={account.displayName} handle={account.handle} bio={contributions.bio}
        label={account.visibility === "public" ? "Current public profile" : "Current private profile"} />
      <Card><form action={changeContributorAccount} className="space-y-3">
      <input name="action" type="hidden" value="profile" />
      <label className="grid gap-1">Profile visibility
        <select name="visibility" defaultValue={account.visibility} className="min-h-touch rounded-control border border-control-border bg-surface px-3">
          <option value="private">Private</option><option value="public">Public</option>
        </select>
      </label>
      <p>Public profiles show your display name, any chosen handle, bio, and credits for published contributions.</p>
      <label className="grid gap-1">Bio (optional)<textarea name="bio" maxLength={500} rows={4} defaultValue={contributions.bio ?? ""}
        className="rounded-control border border-control-border bg-surface p-2" /></label>
      <button className="button button--primary" type="submit">Save profile settings</button>
    </form></Card></> : <p>Profile settings are temporarily unavailable.</p>}
  </section>;
}
