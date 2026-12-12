"use client";

import { useFormStatus } from "react-dom";
import { Button } from "./ui/button";

export function FandomFollowButton({ followed, title, compact = false }: { followed: boolean; title: string; compact?: boolean }) {
  const { pending } = useFormStatus();
  const label = followed ? "Unfollow" : "Follow";
  return <Button type="submit" kind={compact ? "ghost" : followed ? "default" : "primary"} name="choice" value={followed ? "unfollow" : "follow"}
    aria-label={label + " " + title} aria-busy={pending} disabled={pending}>{pending ? "Saving…" : label}</Button>;
}
