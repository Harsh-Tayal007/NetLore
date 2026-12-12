import Link from "next/link";
import { Button } from "../../../../components/ui/button";
import { readWatchPreference } from "../../../../modules/directory/watchlist";
import { currentWatcher } from "../../../../modules/directory/watch-session";
import { toggleResourceWatch } from "../../../watch-actions";

const messages: Record<string, string> = {
  watching: "Resource added to your watchlist.",
  removed: "Resource removed from your watchlist.",
  denied: "Sign in to update your watchlist.",
  unavailable: "Your watchlist could not be updated.",
};

export async function WatchControl({ resource, outcome }: { resource: { id: string; slug: string }; outcome?: string }) {
  const viewer = await currentWatcher();
  const message = outcome && Object.hasOwn(messages, outcome) ? messages[outcome] : null;
  if (!viewer) return <div id="watch-resource" className="space-y-2">
    {message && <p role="status">{message}</p>}
    <Link href="/login" prefetch={false} className="button">Sign in to watch</Link>
  </div>;
  const preference = await readWatchPreference(viewer.db, viewer.userId, resource.id).catch(() => undefined);
  return <div id="watch-resource" className="space-y-2">
    {message && <p role="status">{message}</p>}
    {preference === undefined ? <p className="text-meta text-ink-muted">Watchlist is temporarily unavailable.</p>
      : <div className="flex flex-wrap items-center gap-2">
        <form action={toggleResourceWatch}>
          <input type="hidden" name="slug" value={resource.slug} />
          <Button type="submit" name="choice" value={preference === null ? "watch" : "remove"}>
            {preference === null ? "Watch resource" : "Stop watching"}
          </Button>
        </form>
        {preference !== null && <Link href="/account/watchlist" prefetch={false} className="text-link underline">
          {preference ? "Manage watchlist" : "Alerts paused"}
        </Link>}
      </div>}
  </div>;
}
