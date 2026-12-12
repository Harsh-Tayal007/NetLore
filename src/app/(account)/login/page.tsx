import Link from "next/link";
import { getAuthRuntime, localRegistrationOpen } from "../../../modules/platform/auth/runtime";
import { AuthForm } from "../auth-form";
import { AuthPage } from "../auth-page";

export default async function LoginPage() {
  const settings = getAuthRuntime();
  return (
    <AuthPage title="Sign in">
      {settings ? (
        <>
          <AuthForm mode="login" />
          {await localRegistrationOpen(settings) && <p><Link className="text-accent underline" href="/register">Create a local account</Link></p>}
          {settings.recoveryEnabled && <p><Link className="text-accent underline" href="/forgot-password">Forgot your password?</Link></p>}
        </>
      ) : <p>Authentication is unavailable.</p>}
    </AuthPage>
  );
}
