"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { InfoTip } from "../../components/ui/info-tip";
import { maxNameLength, maxPasswordLength, minPasswordLength } from "../../modules/platform/auth/limits";

const modes = {
  login: { action: "sign-in/email", label: "Sign in" },
  register: { action: "sign-up/email", label: "Create account" },
  request: { action: "request-password-reset", label: "Send recovery link" },
  reset: { action: "reset-password", label: "Set new password" },
  logout: { action: "sign-out", label: "Sign out" },
} as const;
type Mode = keyof typeof modes;

const field = "input text-base";

function rejection(mode: Mode, status: number) {
  if (status === 429) return "Too many attempts. Wait a minute and try again.";
  if (status >= 500) return "Authentication is temporarily unavailable.";
  if (mode === "login") return "Check your email and password.";
  if (mode === "register" && status === 422) {
    return "Check the form and use a different email for each NetLore account.";
  }
  if (mode === "register") return "Could not create the account. Check the form and try again.";
  if (mode === "reset") return "This recovery link could not be used. Request a new link.";
  return "The request could not be completed. Try again.";
}

export function AuthForm({ mode, formClassName = "space-y-4", renderSubmit }: {
  mode: Mode; formClassName?: string; renderSubmit?: (label: string, disabled: boolean) => ReactNode;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [complete, setComplete] = useState(false);
  const passwordId = useId();
  const { action, label } = modes[mode];
  const hasEmail = mode === "login" || mode === "register" || mode === "request";
  const hasPassword = mode === "login" || mode === "register" || mode === "reset";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const password = form.get("password");
    let body: Record<string, FormDataEntryValue | null> = {};
    if (hasEmail) body.email = form.get("email");
    if (mode === "login" || mode === "register") body.password = password;
    if (mode === "register") body.name = form.get("name");
    if (mode === "reset") {
      const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
      if (!token) {
        setMessage("Open the link from your recovery email to set a new password.");
        return;
      }
      body = { token, newPassword: password };
    }

    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/auth/${action}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        setMessage(error?.code === "INVALID_ORIGIN" ? "Open NetLore at its configured address, then try again." : rejection(mode, response.status));
      } else if (mode === "request") {
        setComplete(true);
        setMessage("If an account exists for this address, a link will arrive in the local inbox.");
      } else if (mode === "login" && (await response.json()).mfaRequired === true) {
        window.location.replace("/login/mfa");
      } else {
        window.location.replace(mode === "logout" ? "/" : mode === "reset" ? "/login" : "/account");
      }
    } catch {
      setMessage("Could not reach NetLore. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={formClassName} method="post" onSubmit={submit}>
      <fieldset className="space-y-4" disabled={pending || complete}>
        {mode === "register" && (
          <label className="block space-y-1">
            <span className="block font-medium">Display name</span>
            <input className={field} name="name" autoComplete="name" maxLength={maxNameLength} required />
          </label>
        )}
        {hasEmail && (
          <label className="block space-y-1">
            <span className="block font-medium">Email</span>
            <input className={field} name="email" type="email" autoComplete="email" maxLength={254} required />
          </label>
        )}
        {hasPassword && (
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <label htmlFor={passwordId} className="font-medium">{mode === "reset" ? "New password" : "Password"}</label>
              {mode !== "login" && <InfoTip topic="account.security" label="account security" />}
            </div>
            <input id={passwordId} className={field} name="password" type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              aria-describedby={mode === "login" ? undefined : `${passwordId}-hint`}
              minLength={mode === "login" ? undefined : minPasswordLength}
              maxLength={maxPasswordLength} required />
            {mode !== "login" && <p id={`${passwordId}-hint`} className="text-meta text-ink-muted">At least {minPasswordLength} characters.</p>}
          </div>
        )}
        {renderSubmit ? renderSubmit(pending ? "Working…" : label, pending || complete) : (
          <Button kind={mode === "logout" ? "ghost" : "primary"} type="submit">{pending ? "Working…" : label}</Button>
        )}
      </fieldset>
      <p aria-live="polite" className={complete ? "text-ink" : "text-bad"}>{message}</p>
    </form>
  );
}
