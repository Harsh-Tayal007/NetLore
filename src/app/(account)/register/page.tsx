import Link from "next/link";
import { getAuthRuntime, localRegistrationOpen } from "../../../modules/platform/auth/runtime";
import { AuthForm } from "../auth-form";
import { AuthPage } from "../auth-page";

export default async function RegisterPage() {
  return (
    <AuthPage title="Create an account">
      {await localRegistrationOpen(getAuthRuntime())
        ? <AuthForm mode="register" />
        : <p>Registration is closed.</p>}
      <p><Link className="text-accent underline" href="/login">Sign in</Link></p>
    </AuthPage>
  );
}
