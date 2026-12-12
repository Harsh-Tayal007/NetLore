import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "../../../../components/ui/button";
import { Card } from "../../../../components/ui/card";
import { CollectionPreview } from "../../../../components/ui/collection-preview";
import { EmptyState } from "../../../../components/ui/empty-state";
import { PageHeader } from "../../../../components/ui/page-header";
import { currentWatcher } from "../../../../modules/directory/watch-session";
import { readCircles } from "../../../../modules/mutuals/repository";
import { changeCircle } from "../../../mutual-actions";
import { MutualBack, MutualOutcome, MutualPrivacy } from "../workspace";

export default async function MutualCircles({ searchParams }: PageProps<"/mutuals/circles">) {
  const viewer = await currentWatcher();
  if (!viewer) redirect("/login");
  const circles = await readCircles(viewer.db, viewer.userId).catch(() => null);
  return <section className="space-y-4">
    <MutualBack />
    <PageHeader title="Mutuals circles" />
    <MutualPrivacy />
    <MutualOutcome outcome={(await searchParams).outcome} />
    <Card><form action={changeCircle} className="archive-filterbar">
      <input type="hidden" name="operation" value="add" />
      <label>Circle name<input className="input" name="name" maxLength={120} required /></label>
      <Button type="submit" kind="primary">Create circle</Button>
    </form></Card>
    {!circles ? <EmptyState message="Circles are temporarily unavailable." /> :
      circles.length ? <Card><ul className="record-list">{circles.map(({ id, name, count, preview }) => <li key={id} className="record-row">
        <CollectionPreview label={name} items={preview.map((row) => ({ label: row.name, href: "/mutuals/" + row.id }))}>
          <Link className="record-title-link" href={"/mutuals?circle=" + id}>{name}</Link>
          <p className="text-meta text-ink-muted">{count} {count === 1 ? "contact" : "contacts"}</p>
        </CollectionPreview>
        <details>
          <summary className="cursor-pointer">Remove circle</summary>
          <form action={changeCircle} className="space-y-2">
            <input type="hidden" name="operation" value="delete" /><input type="hidden" name="id" value={id} />
            <p className="text-meta text-ink-muted">Contacts and their other memberships stay in Mutuals.</p>
            <Button type="submit">Confirm removal</Button>
          </form>
        </details>
      </li>)}</ul></Card> : <EmptyState message="No circles yet. Create one to group your contacts." />}
  </section>;
}

