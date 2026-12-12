import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Card } from "../../../../components/ui/card";
import { PageHeader } from "../../../../components/ui/page-header";
import { SectionHeader } from "../../../../components/ui/section-header";
import { platformContext } from "../../../../modules/platform/access";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { MfaForm } from "../../mfa-form";

export default async function SecurityPage() {
  const settings = getAuthRuntime();
  if (!settings) redirect("/login");
  let active;
  let context;
  try {
    active = await settings.auth.api.getSession({ headers: await headers() });
    if (active) context = await platformContext(settings.pool, active.session.id);
  } catch {
    return <PageHeader title="Account security" description="Account security is temporarily unavailable." />;
  }
  if (!active) redirect("/login");

  const canReplace = context?.verified_at && Date.now() - context.verified_at.getTime() < 5 * 60_000;
  return <>
    <PageHeader title="Account security" />
    {active.user.twoFactorEnabled ? <>
      <Card as="section" className="space-y-3" aria-labelledby="verify-authenticator">
      <SectionHeader id="verify-authenticator" title="Verify authenticator" />
      <p>Verify your authenticator before a sensitive account change.</p>
      <MfaForm mode="verify" />
      </Card>
      <Card as="section" variant="subtle" className="space-y-3" aria-labelledby="replace-authenticator">
        <SectionHeader id="replace-authenticator" title="Replace authenticator" />
        {canReplace ? <><p>Remove your current authenticator, then set up and verify a new one.</p><MfaForm mode="replace" /></>
          : <p>Verify your authenticator again, or sign in with a recovery code.</p>}
      </Card>
    </> : <Card as="section" className="space-y-3" aria-labelledby="set-up-authenticator">
      <SectionHeader id="set-up-authenticator" title="Set up an authenticator" />
      <p>Set up an authenticator app and save your recovery codes.</p>
      <MfaForm mode="setup" />
    </Card>}
    {context && context.staff_role !== "member" && <p><Link className="text-accent underline" href="/admin">Open staff console</Link></p>}
    <p><Link className="text-accent underline" href="/account">Back to account</Link></p>
  </>;
}
