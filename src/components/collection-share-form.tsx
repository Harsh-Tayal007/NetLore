"use client";

import { useActionState, type ReactNode } from "react";

export function CollectionShareForm({ action, children }: { action: (message: string, form: FormData) => Promise<string>; children: ReactNode }) {
  const [message, submit, pending] = useActionState(action,"");
  return <form action={submit} className="min-w-0 space-y-2">
    <fieldset className="min-w-0 space-y-2" disabled={pending}>{children}</fieldset>
    <p className={message || pending ? "text-meta text-ink-muted" : "sr-only"} role="status">{pending ? "Saving…" : message}</p>
  </form>;
}
