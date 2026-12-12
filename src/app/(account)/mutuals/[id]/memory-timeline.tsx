import Link from "next/link";
import { Card } from "../../../../components/ui/card";
import { Button } from "../../../../components/ui/button";
import { Disclosure } from "../../../../components/ui/disclosure";
import { Timeline } from "../../../../components/ui/timeline";
import { changeIdentityObservation } from "../../../mutual-actions";
import type { readMutualHistory } from "../../../../modules/mutuals/repository";

type Memory = Awaited<ReturnType<typeof readMutualHistory>>[number];
type Bookmark = { id: string; title: string | null; original_url: string };
const fields = [
  ["nickname", "Nickname"], ["display_name", "Display name"], ["handle", "Handle"], ["profile_url", "Profile URL"],
  ["avatar_description", "Avatar description"], ["recognition", "Recognition cue"], ["reason", "Reason"], ["observed_on", "Observed date"],
] as const;

function ObservationForm({ contact, item, bookmarks }: { contact: string; item?: Memory; bookmarks: Bookmark[] }) {
  return <form className="grid gap-2" action={changeIdentityObservation}>
    <input type="hidden" name="contact" value={contact} />
    {item && <input type="hidden" name="observation" value={item.id} />}
    {fields.map(([key, label]) => <label key={key} className="grid gap-1">{label}
      <input className="input" name={key} defaultValue={item?.[key] ?? ""} maxLength={key === "profile_url" ? 2048 : key === "observed_on" ? 10 : 500}
        placeholder={key === "observed_on" ? "YYYY, YYYY-MM, or YYYY-MM-DD" : undefined} />
    </label>)}
    {(bookmarks.length > 0 || item?.bookmark_id) && <label className="grid gap-1">Related bookmark
      <select className="input" name="bookmark_id" defaultValue={item?.bookmark_id ?? ""}>
        <option value="">None</option>
        {item?.bookmark_id && !bookmarks.some(({ id }) => id === item.bookmark_id) && <option value={item.bookmark_id}>Previously selected bookmark</option>}
        {bookmarks.map(({ id, title, original_url }) => <option key={id} value={id}>{title ?? original_url}</option>)}
      </select>
    </label>}
    <Button type="submit" name="operation" value={item ? "edit" : "create"}>{item ? "Save correction" : "Record observation"}</Button>
  </form>;
}

export function MemoryTimeline({ contact, identity, currentHandle, items, bookmarks, after }: {
  contact: string; identity: string; currentHandle?: string | null; items: Memory[]; bookmarks: Bookmark[]; after?: string;
}) {
  return <Card as="section" className="space-y-3" id="memory">
    <h2 className="text-section font-display font-semibold">Memory timeline</h2>
    <p>Current identity: <strong>{identity}</strong>{currentHandle && " · " + currentHandle}</p>
    <p className="text-meta text-ink-muted">Profile changes you save can keep a previous snapshot. Observed dates are optional.</p>
    <Disclosure label="Record a previous identity"><ObservationForm contact={contact} bookmarks={bookmarks} /></Disclosure>
    {items.length ? <Timeline items={items.slice(0,25).map((item) => {
      const bookmark = bookmarks.find(({ id }) => id === item.bookmark_id);
      return {
        id: item.id, title: item.handle || item.display_name || item.nickname || "Identity observation",
        at: item.observed_on ?? "", dateLabel: item.observed_on ?? "Observation date unknown",
        description: <div className="space-y-1">
          {item.changed_fields.length > 0 && <p className="text-meta text-ink-muted">Changed: {item.changed_fields.join(", ")}</p>}
          <p className="text-meta text-ink-muted">Recorded {item.recorded_at.toISOString().slice(0,10)} UTC</p>
          <dl>{fields.filter(([key]) => key !== "observed_on" && item[key]).map(([key, label]) => <div key={key} className="wrap-anywhere">
            <dt className="inline font-medium">{label} </dt><dd className="inline">{item[key]}</dd>
          </div>)}</dl>
          {bookmark && <a className="record-title-link" href={bookmark.original_url} rel="noreferrer">{bookmark.title ?? "Related bookmark"}</a>}
        </div>,
        details: <div className="space-y-2"><ObservationForm contact={contact} item={item} bookmarks={bookmarks} />
          <details><summary>Delete this observation</summary><form action={changeIdentityObservation}>
            <input type="hidden" name="contact" value={contact} /><input type="hidden" name="observation" value={item.id} />
            <Button type="submit" kind="danger" name="operation" value="delete">Confirm deletion</Button>
          </form></details>
        </div>,
      };
    })} /> : <p className="text-meta text-ink-muted">No previous identities on this page.</p>}
    <nav className="flex gap-3" aria-label="Memory pages">
      {after && <Link className="button" href={"/mutuals/" + contact + "#memory"}>Most recent</Link>}
      {items.length > 25 && <Link className="button" href={"/mutuals/" + contact + "?memoryAfter=" + items[24].id + "#memory"}>Older observations</Link>}
    </nav>
  </Card>;
}

