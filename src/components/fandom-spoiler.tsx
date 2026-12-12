"use client";

import { useId, useState, useTransition } from "react";
import { revealFandomSpoiler } from "../app/fandom-actions";
import type { FandomFeedCard as FeedCard } from "../modules/fandoms/repository";
import { FandomFeedCard } from "./fandom-feed-card";
import { Button } from "./ui/button";
import { Icon } from "./ui/icon";

export function FandomSpoiler({ fandom, id }: { fandom: string; id: string }) {
  const target = useId();
  const [card, setCard] = useState<FeedCard | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [pending, startTransition] = useTransition();
  return <div className="fandom-spoiler space-y-2">
    <p className="flex items-center gap-2 font-semibold"><Icon name="shield" />Spoiler</p>
    <Button type="button" aria-expanded={!!card} aria-controls={target} disabled={pending} onClick={() => {
      if (card) { setCard(null); return; }
      setUnavailable(false);
      startTransition(async () => {
        const result = await revealFandomSpoiler(fandom, id).catch(() => null);
        setCard(result);
        setUnavailable(!result);
      });
    }}>{pending ? "Loading spoiler…" : card ? "Hide spoiler" : "Reveal spoiler"}</Button>
    {unavailable && <p role="status">This record is temporarily unavailable.</p>}
    <div id={target} hidden={!card}>{card && <FandomFeedCard card={card} />}</div>
  </div>;
}
