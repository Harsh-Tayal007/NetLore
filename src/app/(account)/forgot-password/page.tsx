import Link from "next/link";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";
import { AuthForm } from "../auth-form";
import { AuthPage } from "../auth-page";

export default function ForgotPasswordPage() {
  return (
    <AuthPage title="Recover your account">
      {getAuthRuntime()?.recoveryEnabled
        ? <AuthForm mode="request" />
        : <p>Password recovery is unavailable.</p>}
      <p><Link className="text-accent underline" href="/login">Back to sign in</Link></p>
    </AuthPage>
  );
}
