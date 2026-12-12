"use client";

import { useActionState, type ReactNode } from "react";

export function LostForm({ action, children }: { action: (previous: string, form: FormData) => Promise<string>; children: ReactNode }) {
  const [message, submit, pending] = useActionState(action,"");
  return <form action={submit} className="space-y-2">
    <fieldset className="min-w-0 space-y-3" disabled={pending}>{children}</fieldset>
    <p className={message || pending ? "text-meta text-ink-muted" : "sr-only"} role="status">{pending ? "Saving…" : message}</p>
  </form>;
}
