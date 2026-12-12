"use client";

import { useFormStatus } from "react-dom";
import { Button } from "../../../components/ui/button";

export function ArchiveVoteButtons({ vote }: { vote: -1 | 0 | 1 }) {
  const { pending } = useFormStatus();
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      <Button disabled={pending} aria-pressed={vote === 1} name="vote" type="submit" value="1">Helpful</Button>
      <Button disabled={pending} aria-pressed={vote === -1} name="vote" type="submit" value="-1">Unhelpful</Button>
      {vote !== 0 && <Button kind="ghost" disabled={pending} name="vote" type="submit" value="0">Remove vote</Button>}
    </div>
    <p role="status" className={pending ? "text-meta text-ink-muted" : "sr-only"}>{pending ? "Saving vote…" : ""}</p>
  </div>;
}
