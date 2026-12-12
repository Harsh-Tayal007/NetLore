import Link from "next/link";
import { MfaForm } from "../../mfa-form";
import { AuthPage } from "../../auth-page";

export default function MfaChallengePage() {
  return <AuthPage title="Verify your sign-in" topic="account.security">
    <MfaForm mode="challenge" />
    <Link className="text-accent underline" href="/login">Start sign-in again</Link>
  </AuthPage>;
}
