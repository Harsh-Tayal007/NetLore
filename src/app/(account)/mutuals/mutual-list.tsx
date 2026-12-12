"use client";

import Link from "next/link";
import { useActionState, useState, useSyncExternalStore } from "react";
import { searchMutualContacts } from "../../mutual-actions";
import { Card } from "../../../components/ui/card";
import { SpotlightCard } from "../../../components/ui/spotlight-card";
import { EmptyState } from "../../../components/ui/empty-state";
import { mutualPlatforms, relationshipLabels } from "../../../modules/mutuals/input";
import { platformLabels } from "./workspace";

type SearchState = Awaited<ReturnType<typeof searchMutualContacts>>;
const layoutKey = "netlore-mutuals-layout";
const layoutListeners = new Set<() => void>();
let layoutOverride: "grid" | "list" | null = null;
function subscribeLayout(listener: () => void) {
  layoutListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => { layoutListeners.delete(listener); window.removeEventListener("storage", listener); };
}
function storedLayout() {
  try { return layoutOverride ?? (localStorage.getItem(layoutKey) === "list" ? "list" : "grid"); }
  catch { return layoutOverride ?? "grid"; }
}
function setLayout(value: "grid" | "list") {
  try { localStorage.setItem(layoutKey, value); layoutOverride = null; }
  catch { layoutOverride = value; }
  for (const update of layoutListeners) update();
}

export function MutualList({ initial }: { initial: SearchState }) {
  const [{ data, filters }, search, pending] = useActionState(
    (_: SearchState, form: FormData) => searchMutualContacts(form), initial,
  );
  const [query, setQuery] = useState(initial.filters.query);
  const [circle, setCircle] = useState(initial.filters.circle ?? "");
  const [fandom, setFandom] = useState(initial.filters.fandom ?? "");
  const [platform, setPlatform] = useState(initial.filters.platform ?? "");
  const [tag, setTag] = useState(initial.filters.tag ?? "");
  const [sort, setSort] = useState<string>(initial.filters.sort);
  const [favorite, setFavorite] = useState(initial.filters.favorite);
  const [archived, setArchived] = useState(initial.filters.archived);
  const layout = useSyncExternalStore(subscribeLayout, storedLayout, () => "grid");
  return <>
    {data && <dl className="mutual-metrics">
      {Object.entries({ Contacts: data.stats.contacts, Favorites: data.stats.favorites, "Linked bookmarks": data.stats.bookmarks,
        "Observations this week": data.stats.observations }).map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
    </dl>}
    <SpotlightCard as="section">
      <form action={search} id="mutual-search" className="archive-filterbar">
        <label>Search contacts<input className="input" type="search" name="q" maxLength={120} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <label>Circle<select className="input" name="circle" value={circle} onChange={(event) => setCircle(event.target.value)}>
          <option value="">All</option>{data?.circles.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>
        <label>Fandom<select className="input" name="fandom" value={fandom} onChange={(event) => setFandom(event.target.value)}>
          <option value="">All</option>{data?.fandoms.map((row) => <option key={row.slug} value={row.slug}>{row.title}</option>)}
        </select></label>
        <label>Platform<select className="input" name="platform" value={platform} onChange={(event) => setPlatform(event.target.value)}>
          <option value="">All</option>{mutualPlatforms.map((value) => <option key={value} value={value}>{platformLabels[value]}</option>)}
        </select></label>
        <label>Tag<select className="input" name="tag" value={tag} onChange={(event) => setTag(event.target.value)}>
          <option value="">All</option>{data?.tags.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Sort<select className="input" name="sort" value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="recent">Recently updated</option><option value="added">Recently added</option><option value="name">Name</option>
        </select></label>
        <label className="flex min-h-touch items-center gap-2"><input type="checkbox" name="favorite" value="1" checked={favorite} onChange={(event) => setFavorite(event.target.checked)} /> Favorites</label>
        <label className="flex min-h-touch items-center gap-2"><input type="checkbox" name="archived" value="1" checked={archived} onChange={(event) => setArchived(event.target.checked)} /> Archived</label>
        <button className="button" type="submit" disabled={pending}>{pending ? "Searching…" : "Filter"}</button>
        <button className="button button--ghost" type="submit" name="reset" value="1" disabled={pending} onClick={() => {
          setQuery(""); setCircle(""); setFandom(""); setPlatform(""); setTag(""); setSort("recent"); setFavorite(false); setArchived(false);
        }}>Reset</button>
      </form>
    </SpotlightCard>
    <div className="flex gap-2" aria-label="Contact layout">
      <button className="button" type="button" aria-pressed={layout === "grid"} onClick={() => setLayout("grid")}>Grid</button>
      <button className="button" type="button" aria-pressed={layout === "list"} onClick={() => setLayout("list")}>List</button>
    </div>
    {!data ? <EmptyState message="Mutuals is temporarily unavailable." /> : data.entries.length ? <div className={layout === "grid" ? "grid gap-3 sm:grid-cols-2" : "grid gap-2"}>
      {data.entries.map((contact) => <Card key={contact.id} variant="interactive" className="space-y-2">
        <div className="flex items-center gap-3">
          <span className="mutual-avatar" aria-hidden="true">{[...(contact.nickname || contact.display_name || "")][0]}</span>
          <div className="min-w-0">
            <Link className="record-title-link wrap-anywhere" href={"/mutuals/" + contact.id} prefetch={false}>{contact.nickname || contact.display_name}</Link>
            {contact.handle && <p className="text-meta text-ink-muted wrap-anywhere">{contact.handle}{contact.platform && " · " + contact.platform}</p>}
          </div>
        </div>
        <p className="text-meta text-ink-muted">{relationshipLabels[contact.relationship]}{contact.favorite && " · Favorite"}</p>
        {[...contact.circleNames, ...contact.fandomNames].length > 0 && <p className="text-meta text-ink-muted">{[...contact.circleNames, ...contact.fandomNames].join(" · ")}</p>}
        {contact.recognition && <p className="line-clamp-2">{contact.recognition}</p>}
      </Card>)}
    </div> : <EmptyState message={filters.query || filters.circle || filters.fandom || filters.platform || filters.tag || filters.favorite || filters.after || filters.archived ?
      "No contacts match this page." : "Add a contact to start your private list."} />}
    {(filters.after || data?.next) && <nav className="archive-filterbar" aria-label="Contact pages">
      {filters.after && <button form="mutual-search" className="button" type="submit" disabled={pending}>First page</button>}
      {data?.next && <button form="mutual-search" className="button" type="submit" name="after" value={data.next} disabled={pending}>Next page</button>}
    </nav>}
  </>;
}

