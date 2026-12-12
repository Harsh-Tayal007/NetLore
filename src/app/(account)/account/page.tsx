import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isGeneratedHandle } from "../../../components/profile-handle";
import { AppearanceSettings } from "../../../components/theme-toggle";
import { ContributorIdentity } from "../../../components/contributor-identity";
import { CopyButton } from "../../../components/ui/copy-button";
import { Disclosure } from "../../../components/ui/disclosure";
import { InfoTip } from "../../../components/ui/info-tip";
import { PageHeader } from "../../../components/ui/page-header";
import { SectionHeader } from "../../../components/ui/section-header";
import { StatusMark } from "../../../components/ui/status-mark";
import { readAccount } from "../../../modules/platform/auth/account";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";
import { contributorMessage } from "../../../modules/contributors/messages";
import { contributorPrivate } from "../../../modules/contributors/repository";
import { currentContributor } from "../../../modules/contributors/session";
import { changeContributorAccount } from "../../contributor-actions";
import { AuthForm } from "../auth-form";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ outcome?: string }> }) {
  const settings = getAuthRuntime();
  if (!settings) redirect("/login");

  const request = await headers();
  const profile = await readAccount(settings.auth, settings.db, request).catch(() => undefined);
  if (profile === null) redirect("/login");
  const [session, active] = profile ? await Promise.all([
    currentContributor(), settings.auth.api.getSession({ headers: request }).catch(() => undefined),
  ]) : [undefined, undefined];
  const contribution = session && await contributorPrivate(settings.pool, session.id, "account").catch(() => null);
  const outcome = contributorMessage((await searchParams).outcome, "Invitation accepted. You can open the staff console from your account.");
  const generated = profile && isGeneratedHandle(profile.handle);
  const link = "record-title-link inline-flex min-h-touch items-center";
  const row = "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-baseline gap-3 py-3";

  return (
    <>
      <PageHeader title="Account" info={<InfoTip topic="account.overview" />} />
      {profile ? (
        <>
          <ContributorIdentity name={profile.displayName} handle={profile.handle} bio={contribution?.bio}
            label={profile.visibility === "public" ? "Public profile" : "Private profile"} compact>
            <Link href="/account/profile" className="button button--ghost">Edit profile</Link>
          </ContributorIdentity>
          <section className="account-settings-section space-y-2" aria-labelledby="account-profile">
            <SectionHeader id="account-profile" title="Identity" action={profile.visibility === "public"
              ? <Link className={link} href={`/u/${profile.handle}`}>View public profile</Link> : undefined} />
            <dl className="divide-y divide-rule border-y border-rule">
              <div className={row}><dt className="font-medium">Profile handle</dt>
                <dd className="wrap-anywhere">{generated ? "No public username chosen" : <span className="font-mono">@{profile.handle}</span>}</dd>
              </div>
              <div className={row}><dt className="font-medium">Email status</dt><dd>
                <div><StatusMark status={active ? active.user.emailVerified ? "available" : "review" : "unavailable"}
                  label={active ? active.user.emailVerified ? "Verified" : "Unverified" : "Unavailable"} /></div>
                {active && !active.user.emailVerified && <Link href="/account/verify" className={link}>Verify email</Link>}
              </dd></div>
            </dl>
            {generated && <Disclosure label="Role assignment reference">
              <p>Share this reference privately with staff if they need to assign you a role.</p>
              <div className="flex flex-wrap items-center gap-x-2">
                <span className="text-meta">Role assignment identifier</span>
                <CopyButton value={profile.handle} label="role assignment identifier" />
              </div>
            </Disclosure>}
          </section>
          <section id="contributions" tabIndex={-1} className="account-settings-section space-y-2" aria-labelledby="account-contributions">
            <SectionHeader id="account-contributions" title="Contributions" />
            {contribution && !contribution.invites.length && !contribution.application && <p className="text-ink-muted">No invitations or applications.</p>}
            {!contribution && <p className="text-ink-muted">Contribution details are temporarily unavailable.</p>}
            {outcome && <p role="status">{outcome}</p>}
            {contribution?.invites.map((invite) => <section key={invite.id} className="space-y-2 border-y border-rule py-3">
              <h3 className="font-semibold">Editor invitation</h3>
              <p>Accept to join as an editor. Invitation expires <time dateTime={invite.expiresAt}>{invite.expiresAt.slice(0,10)} UTC</time>.</p>
              <form action={changeContributorAccount}>
                <input name="action" type="hidden" value="accept" /><input name="id" type="hidden" value={invite.id} />
                <button className="button" type="submit">Accept editor invitation</button>
              </form>
            </section>)}
            {contribution?.application && <p>Contributor application · {contribution.application}</p>}
          </section>
          <section id="appearance" tabIndex={-1} className="account-settings-section space-y-2" aria-labelledby="account-preferences">
            <SectionHeader id="account-preferences" title="Appearance" />
            <AppearanceSettings />
          </section>
          <section id="session" tabIndex={-1} className="account-settings-section space-y-2" aria-labelledby="account-session">
            <SectionHeader id="account-session" title="Session" />
            <AuthForm mode="logout" />
          </section>
        </>
      ) : <p>Your account is temporarily unavailable.</p>}
    </>
  );
}
