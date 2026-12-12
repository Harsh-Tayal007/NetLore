import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Button } from "../../../../components/ui/button";
import { Card } from "../../../../components/ui/card";
import { EmptyState } from "../../../../components/ui/empty-state";
import { InfoTip } from "../../../../components/ui/info-tip";
import { PageHeader } from "../../../../components/ui/page-header";
import { currentWatcher } from "../../../../modules/directory/watch-session";
import { readFandomFollows } from "../../../../modules/fandoms/repository";
import { updateFandomFollow } from "../../../fandom-actions";

export default async function FollowedFandoms({ searchParams }: PageProps<"/account/fandoms">) {
  const viewer = await currentWatcher();
  if (!viewer) redirect("/login");
  const query = await searchParams;
  const after = z.uuid().safeParse(query.after).data;
  const page = await readFandomFollows(viewer.db, viewer.userId, after).catch(() => undefined);
  return <section className="space-y-4">
    <PageHeader title="Followed fandoms" description="This list is private to your account." info={<InfoTip topic="fandoms.following" />}
      actions={<Link className="button" href="/fandoms">Browse fandoms</Link>} />
    {query.outcome === "updated" && <p role="status">Following preference saved.</p>}
    {query.outcome === "unavailable" && <p role="status" className="text-bad">The following preference could not be saved.</p>}
    {!page ? <EmptyState message="Followed fandoms are temporarily unavailable." /> : page.rows.length ? <Card>
      <ul className="record-list" role="list">{page.rows.map((row) => <li key={row.communityId} className="record-row">
        <p className="self-center">{row.slug
          ? <Link className="record-title-link" href={"/fandoms/" + row.slug} prefetch={false}>{row.title}</Link> : "Unavailable fandom"}</p>
        <form action={updateFandomFollow}>
          <input type="hidden" name="id" value={row.communityId} /><input type="hidden" name="after" value={after ?? ""} />
          <Button type="submit" kind="ghost" name="choice" value="unfollow">Unfollow</Button>
        </form>
      </li>)}</ul>
    </Card> : <EmptyState message={after ? "No more followed fandoms." : "You have not followed any fandoms."} />}
    {page && (after || page.next) && <nav className="archive-filterbar" aria-label="Followed fandom pages">
      {after && <Link href="/account/fandoms" className="button">First page</Link>}
      {page.next && <Link href={"/account/fandoms?after=" + page.next} className="button">Next page</Link>}
    </nav>}
    <Link href="/account/fandoms/manage" className="record-title-link inline-flex min-h-touch items-center">Moderation assignments</Link>
  </section>;
}
