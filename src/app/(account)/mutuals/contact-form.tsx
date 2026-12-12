"use client";

import { useActionState, type ReactNode } from "react";
import { saveMutual } from "../../mutual-actions";
import { Button } from "../../../components/ui/button";

export function MutualForm({ children, submit }: { children: ReactNode; submit: string }) {
  const [error, action, pending] = useActionState(saveMutual, "");
  return <form action={action} className="space-y-3" onSubmit={(event) => {
    for (const field of event.currentTarget.elements) {
      if (field instanceof HTMLInputElement) {
        if (field.type === "checkbox") field.defaultChecked = field.checked;
        else field.defaultValue = field.value;
      } else if (field instanceof HTMLTextAreaElement) field.defaultValue = field.value;
      else if (field instanceof HTMLSelectElement) {
        for (const option of field.options) option.defaultSelected = option.selected;
      }
    }
  }}>
    {children}
    {error && <p className="text-bad" role="alert">{error}</p>}
    <Button type="submit" kind="primary" disabled={pending}>{pending ? "Saving…" : submit}</Button>
  </form>;
}

