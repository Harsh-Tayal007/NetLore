"use client";

import { useState } from "react";
import { Button, IconButton } from "./button";

export function CopyButton({ value, label, compact = false, asLink = false, text = "Copy" }: {
  value: string; label: string; compact?: boolean; asLink?: boolean; text?: string;
}) {
  const [status, setStatus] = useState("");

  async function copy() {
    try {
      const text = asLink ? new URL(value, window.location.origin).href : value;
      await navigator.clipboard.writeText(text);
      setStatus("Copied.");
    } catch {
      setStatus("Clipboard unavailable.");
    }
  }

  return <span className="inline-flex flex-wrap items-center gap-x-2">
    {compact ? <IconButton icon={status === "Copied." ? "check" : "copy"} onClick={() => void copy()} label={`Copy ${label}`} title={status || `Copy ${label}`} />
      : <Button kind="ghost" onClick={() => void copy()} aria-label={`Copy ${label}`}>{text}</Button>}
    <span role="status" className={compact && status !== "Clipboard unavailable." ? "sr-only" : "text-meta text-ink-muted"}>{status}</span>
  </span>;
}
