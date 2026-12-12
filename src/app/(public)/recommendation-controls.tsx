"use client";

import Link from "next/link";
import { useActionState } from "react";
import { RecommendationList } from "../../components/recommendation-list";
import { Button, IconButton } from "../../components/ui/button";
import { Disclosure } from "../../components/ui/disclosure";
import type { Recommendation } from "../../modules/recommendations/repository";
import { updateRecommendations } from "../recommendation-actions";

export function RecommendationControls({ records, personalized, hasDismissed }: {
  records: Recommendation[]; personalized: boolean; hasDismissed: boolean;
}) {
  const [message, action, pending] = useActionState(updateRecommendations, "");
  return <form className="space-y-2" action={action}>
    {records.length ? <RecommendationList records={records} controls={({ kind, slug, title }) =>
      <IconButton type="submit" name="recommendation" value={`dismiss:${kind}:${slug}`} icon="close" disabled={pending} label={`Dismiss ${title}`} />
    } /> : <div className="space-y-2">
      <p className="text-ink-muted">{hasDismissed ? "No suggestions to show. You can restore dismissed suggestions below." : "No suggestions to show right now."}</p>
      <Link className="record-title-link inline-flex min-h-touch items-center" href="/discover">Browse resources</Link>
    </div>}
    <Disclosure label="Recommendation preferences">
      <p className="text-meta text-ink-muted">Personalization uses your recent bookmarks, bookmark tags, and followed fandoms. These signals stay private.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="submit" name="recommendation" value={personalized ? "disable" : "enable"} disabled={pending}>
          {personalized ? "Use public suggestions" : "Enable personalized suggestions"}
        </Button>
        {hasDismissed && <Button type="submit" kind="ghost" name="recommendation" value="reset" disabled={pending}>Restore dismissed suggestions</Button>}
      </div>
    </Disclosure>
    <p className={message ? "text-meta text-ink-muted" : "sr-only"} role="status">{message}</p>
  </form>;
}
