import Link from "next/link";
import { redirect } from "next/navigation";
import { AvailabilityMark } from "../../../../components/resource-availability";
import { Button } from "../../../../components/ui/button";
import { Card } from "../../../../components/ui/card";
import { EmptyState } from "../../../../components/ui/empty-state";
import { PageHeader } from "../../../../components/ui/page-header";
import { StatusMark } from "../../../../components/ui/status-mark";
import { currentWatcher } from "../../../../modules/directory/watch-session";
import { isNotificationId, listNotifications } from "../../../../modules/directory/watchlist";
import { readNotification } from "../../../watch-actions";
import { readDueReminders } from "../../../../modules/mutuals/reminders";

export default async function Notifications({ searchParams }: { searchParams: Promise<{ before?: string; outcome?: string }> }) {
  const viewer = await currentWatcher();
  if (!viewer) redirect("/login");
  const query = await searchParams;
  const before = typeof query.before === "string" && isNotificationId(query.before) ? query.before : undefined;
  const [page, reminders] = await Promise.all([
    listNotifications(viewer.db, viewer.userId, before).catch(() => undefined),
    readDueReminders(viewer.db, viewer.userId).catch(() => undefined),
  ]);
  return <div className="space-y-4">
    <PageHeader title="Notifications" description="Private reminders and changes to watched resources."
      actions={<Link href="/account/watchlist" prefetch={false} className="button">Watchlist</Link>} />
    {query.outcome === "read" && <p role="status">Notification marked as read.</p>}
    {query.outcome === "unavailable" && <p role="status" className="text-bad">The notification could not be updated.</p>}
    {reminders?.length ? <Card as="section" className="space-y-2">
      <h2 className="font-semibold">Due Mutuals reminders</h2>
      <ul className="record-list">{reminders.map((row) => <li key={row.id} className="record-row">
        <Link className="record-title-link" href={"/mutuals/" + row.contact_id + "#reminders"}>{row.title}</Link>
        <span>{row.nickname || row.display_name}</span>
      </li>)}</ul>
    </Card> : null}
    {!page ? <EmptyState message="Notifications are temporarily unavailable." />
      : page.rows.length ? <ul role="list" className="space-y-3">
        {page.rows.map((row) => <li key={row.id}>
          <Card variant={row.readAt ? "surface" : "raised"} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-row font-semibold wrap-anywhere">
                <Link className="text-link underline" href={`/resources/${row.slug}`}>{row.title}</Link>
              </h2>
              <time className="font-mono text-evidence text-ink-muted" dateTime={row.createdAt.toISOString()}>
                {row.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC
              </time>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span>Availability changed</span><AvailabilityMark state={row.state} />
              {!row.readAt && <StatusMark status="review" label="Unread" />}
            </div>
            {!row.readAt && <form action={readNotification}>
              <input type="hidden" name="id" value={row.id} />
              <input type="hidden" name="before" value={before ?? ""} />
              <Button kind="ghost" type="submit" aria-label={`Mark notification for ${row.title} as read`}>Mark as read</Button>
            </form>}
          </Card>
        </li>)}
      </ul> : <EmptyState message={before ? "No older notifications." : "No notifications yet."} />}
    <div className="flex flex-wrap gap-2">
      {before && <Link href="/account/notifications" className="button">Newest notifications</Link>}
      {page?.next && <Link href={`/account/notifications?before=${page.next}`} className="button">Older notifications</Link>}
    </div>
  </div>;
}
