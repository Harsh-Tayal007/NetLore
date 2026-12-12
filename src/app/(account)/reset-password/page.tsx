import Link from "next/link";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";
import { AuthForm } from "../auth-form";
import { AuthPage } from "../auth-page";

export default function ResetPasswordPage() {
  const enabled = getAuthRuntime()?.recoveryEnabled;
  return (
    <AuthPage title="Set a new password">
      {enabled ? <AuthForm mode="reset" /> : <p>Password recovery is unavailable.</p>}
      <p><Link className="text-accent underline" href={enabled ? "/forgot-password" : "/login"}>
        {enabled ? "Request a new recovery link" : "Back to sign in"}
      </Link></p>
    </AuthPage>
  );
}
