import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Button } from "../../../../components/ui/button";
import { Card } from "../../../../components/ui/card";
import { EmptyState } from "../../../../components/ui/empty-state";
import { PageHeader } from "../../../../components/ui/page-header";
import { StatusMark } from "../../../../components/ui/status-mark";
import { currentWatcher } from "../../../../modules/directory/watch-session";
import { listWatches } from "../../../../modules/directory/watchlist";
import { updateWatchlist } from "../../../watch-actions";

export default async function Watchlist({ searchParams }: { searchParams: Promise<{ after?: string; outcome?: string }> }) {
  const viewer = await currentWatcher();
  if (!viewer) redirect("/login");
  const query = await searchParams;
  const after = z.uuid().safeParse(query.after).data;
  const page = await listWatches(viewer.db, viewer.userId, after).catch(() => undefined);
  return <div className="space-y-4">
    <PageHeader title="Watchlist" description="Follow published resources and choose which availability changes reach your inbox."
      actions={<Link href="/account/notifications" prefetch={false} className="button">Notifications</Link>} />
    {query.outcome === "updated" && <p role="status">Watchlist updated.</p>}
    {query.outcome === "unavailable" && <p role="status" className="text-bad">The watchlist change could not be saved.</p>}
    {!page ? <EmptyState message="Your watchlist is temporarily unavailable." />
      : page.rows.length ? <ul role="list" className="space-y-3">
        {page.rows.map((row) => <li key={row.resourceId}>
          <Card className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="text-row font-semibold wrap-anywhere">
                {row.slug ? <Link href={`/resources/${row.slug}`} className="text-link underline">{row.title}</Link> : "Unavailable resource"}
              </h2>
              <StatusMark status={row.slug && row.notifyOnChange ? "available" : "unknown"}
                label={row.slug ? row.notifyOnChange ? "Alerts on" : "Alerts paused" : "Unavailable"} />
            </div>
            <form action={updateWatchlist} className="flex flex-wrap gap-2">
              <input type="hidden" name="resourceId" value={row.resourceId} />
              <input type="hidden" name="after" value={after ?? ""} />
              {row.slug && <Button type="submit" name="choice" value={row.notifyOnChange ? "pause" : "enable"}>
                {row.notifyOnChange ? "Pause alerts" : "Resume alerts"}
              </Button>}
              <Button type="submit" kind="ghost" name="choice" value="remove">Remove watch</Button>
            </form>
          </Card>
        </li>)}
      </ul> : <EmptyState message={after ? "No more watched resources." : "Your watchlist is empty."}>
        <Link href="/discover" className="button">Browse resources</Link>
      </EmptyState>}
    <div className="flex flex-wrap gap-2">
      {after && <Link href="/account/watchlist" className="button">First page</Link>}
      {page?.next && <Link href={`/account/watchlist?after=${page.next}`} className="button">Next page</Link>}
    </div>
  </div>;
}
