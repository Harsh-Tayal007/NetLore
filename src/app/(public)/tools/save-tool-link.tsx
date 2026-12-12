"use client";

import { useState,useTransition } from "react";
import Link from "next/link";
import { Button } from "../../../components/ui/button";
import { toolUrl } from "../../../modules/tools/local-links";
import { storeBookmark } from "../../(account)/library/actions";

export function SaveToolLink({ value, signedIn }: { value: string; signedIn: boolean }) {
  const [pending,startTransition] = useTransition();
  const [message,setMessage] = useState("");
  const link = toolUrl(value);
  if (!link) return null;
  if (!signedIn) return <Link className="button" href="/login" prefetch={false}>Sign in to save</Link>;
  return <span className="inline-flex max-w-full flex-wrap items-center gap-2">
    <Button disabled={pending || message === "Saved to Library."} onClick={() => {
      setMessage("");
      startTransition(async () => {
        const form = new FormData();
        form.set("url",link);
        form.set("title","");
        form.set("note","");
        try {
          const result = await storeBookmark(form);
          setMessage(result.ok ? "Saved to Library." : result.message);
        } catch { setMessage("The link could not be saved. Try again."); }
      });
    }}>{pending ? "Saving…" : "Save to Library"}</Button>
    <span role="status" className={message ? "text-meta text-ink-muted" : "sr-only"}>{message}</span>
  </span>;
}
