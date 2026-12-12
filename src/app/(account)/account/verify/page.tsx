import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { AuthPage } from "../../auth-page";
import { VerificationForm } from "./verification-form";

export default async function VerifyEmail() {
  const runtime = getAuthRuntime();
  if (!runtime) redirect("/login");
  const active = await runtime.auth.api.getSession({ headers: await headers() }).catch(() => undefined);
  if (active === null) redirect("/login");
  return <AuthPage title="Verify your email" topic="account.email-verification">
    <Link className="text-link underline" href="/account">Account</Link>
    {!active ? <p>Email verification is temporarily unavailable.</p> : active.user.emailVerified ? <p>Your email is verified.</p>
      : runtime.verificationEnabled ? <><p>Send a code to your account’s email address through the local capture inbox.</p><VerificationForm /></>
        : <p>Email verification is unavailable until the local capture inbox is configured.</p>}
  </AuthPage>;
}
