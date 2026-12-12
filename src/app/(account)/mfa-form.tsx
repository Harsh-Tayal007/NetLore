"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "../../components/ui/button";
import { Disclosure } from "../../components/ui/disclosure";
import { Field } from "../../components/ui/field";
import { maxPasswordLength } from "../../modules/platform/auth/limits";
import { AuthenticatorQr } from "./authenticator-qr";

type Mode = "challenge" | "setup" | "verify" | "replace";
type Enrollment = { uri: string; key: string; backupCodes: string[] };

export function MfaForm({ mode }: { mode: Mode }) {
  const [enrollment, setEnrollment] = useState<Enrollment>();
  const [backup, setBackup] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const errorId = useId();
  const codeField = useRef<HTMLInputElement>(null);
  const password = mode === "replace" || mode === "setup" && !enrollment;

  useEffect(() => {
    if (enrollment && !pending) codeField.current?.focus();
  }, [enrollment, pending]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const value = new FormData(form).get("value");
    const action = password ? mode === "replace" ? "disable" : "enable" : backup ? "verify-backup-code" : "verify-totp";
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/auth/two-factor/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(password ? { password: value } : { code: value }),
      });
      if (!response.ok) {
        setError(response.status === 429 ? "Too many attempts. Wait a minute and try again."
          : response.status >= 500 ? "Verification is temporarily unavailable."
          : mode === "replace" ? "Verify your second factor again and check your password."
          : password ? "Check your password and try again." : "The code could not be verified.");
        return;
      }
      if (action === "enable") {
        const data = await response.json();
        const uri = new URL(data.totpURI);
        const key = uri.searchParams.get("secret");
        if (uri.protocol !== "otpauth:" || uri.hostname !== "totp" || !key) throw new Error("Invalid setup link.");
        form.reset();
        setEnrollment({ uri: uri.href, key, backupCodes: data.backupCodes });
      } else {
        window.location.replace(mode === "challenge" ? "/account" : "/account/security");
      }
    } catch {
      setError("Could not complete verification. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      {enrollment && <div className="space-y-3 rounded-control border border-rule bg-surface p-4">
        <p>Scan this QR code in Google Authenticator, then verify the six-digit code it shows.</p>
        <AuthenticatorQr uri={enrollment.uri} />
        <Disclosure label="Enter a setup key manually">
          <p className="wrap-anywhere font-mono">{enrollment.key}</p>
        </Disclosure>
        <p>Save the recovery codes somewhere private before continuing. Each can be used once.</p>
        <ul className="grid gap-1 font-mono sm:grid-cols-2">
          {enrollment.backupCodes.map((code) => <li key={code}>{code}</li>)}
        </ul>
      </div>}
      <form method="post" onSubmit={submit} className="max-w-sm space-y-3">
        <Field label={password ? "Password" : backup ? "Recovery code" : "Authenticator code"}>
          <input ref={codeField} key={password ? "password" : backup ? "recovery" : "totp"} name="value" className="input"
            type={password ? "password" : "text"} autoComplete={password ? "current-password" : "one-time-code"}
            inputMode={!password && !backup ? "numeric" : undefined}
            pattern={!password && !backup ? "[0-9]{6}" : undefined}
            maxLength={password ? maxPasswordLength : backup ? 32 : 6} required disabled={pending}
            aria-describedby={error ? errorId : undefined} />
        </Field>
        <Button kind={mode === "replace" ? "danger" : "primary"} type="submit" disabled={pending}>
          {pending ? "Working…" : password ? mode === "replace" ? "Remove authenticator" : "Show setup QR code" : "Verify code"}
        </Button>
        <p id={errorId} role="status" className="text-bad">{error}</p>
      </form>
      {mode === "challenge" && <button type="button" className="button" disabled={pending} onClick={() => {
        setBackup(!backup);
        setError("");
      }}>{backup ? "Use authenticator code" : "Use a recovery code"}</button>}
    </div>
  );
}
