"use client";

import { useState, type FormEvent } from "react";
import { Button } from "../../../../components/ui/button";

export function VerificationForm() {
  const [pending,setPending] = useState(false);
  const [message,setMessage] = useState("");
  const [sent,setSent] = useState(false);

  async function request(send: boolean, code?: FormDataEntryValue | null) {
    if (pending) return;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/auth/email-otp/${send ? "send-verification-otp" : "verify-email"}`,{
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(send ? {} : { code }),
      });
      const result = await response.json();
      if (response.ok && result.verified === true) window.location.replace("/account");
      else if (response.ok && send) {
        setSent(true);
        setMessage("Check the local inbox for your code. It expires in five minutes.");
      } else if (response.status === 429) setMessage("Too many attempts. Wait and try again.");
      else if (response.status === 401) setMessage("Sign in again before verifying your email.");
      else setMessage(send ? "The code could not be sent." : "The code could not be verified. Check the inbox or request a new code.");
    } catch { setMessage("Email verification is temporarily unavailable."); }
    finally { setPending(false); }
  }

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void request(false,new FormData(event.currentTarget).get("code"));
  }

  return <div className="space-y-4">
    <Button kind={sent ? "default" : "primary"} onClick={() => void request(true)} disabled={pending}>{sent ? "Send a new code" : "Send verification code"}</Button>
    {sent && <form method="post" onSubmit={verify} className="max-w-sm space-y-2">
      <label className="grid gap-1">Email verification code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required
        className="min-h-touch rounded-control border border-control-border bg-surface px-3" /></label>
      <Button kind="primary" type="submit" disabled={pending}>Verify email</Button>
    </form>}
    <p role="status">{message}</p>
  </div>;
}
