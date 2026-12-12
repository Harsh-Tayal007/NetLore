"use client";

import { useState } from "react";
import type { SharedBookmark } from "../modules/sharing/bookmark-snapshots";
import { Icon } from "./ui/icon";
import { SearchField } from "./ui/search-field";

export function SharedBookmarkList({ bookmarks }: { bookmarks: SharedBookmark[] }) {
  const [query,setQuery] = useState("");
  const term = query.trim().toLocaleLowerCase();
  const matches = bookmarks.filter((item) => !term || [item.title,item.url,item.folder,...(item.tags ?? [])].some((value) =>
    value?.toLocaleLowerCase().includes(term)));
  return <>
    {bookmarks.length > 8 && <SearchField label="Search this snapshot" maxLength={120} value={query}
      onChange={(event) => setQuery(event.currentTarget.value)} />}
    <ul className="grid gap-2">{matches.map(({url,title,note,tags,folder},index) => <li key={index} className="glass-tile interactive-surface p-3 wrap-anywhere">
      {folder && <p className="text-meta text-ink-muted">{folder}</p>}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{title || new URL(url).hostname}</h2>
          <p className="text-meta text-ink-muted">{url}</p>
        </div>
        <a href={url} rel="noreferrer noopener" referrerPolicy="no-referrer" className="button button--compact">Visit<Icon name="external" size={14} /></a>
      </div>
      {note && <p className="mt-2 whitespace-pre-wrap">{note}</p>}
      {!!tags?.length && <p className="mt-2 text-meta text-ink-muted">{tags.join(" · ")}</p>}
    </li>)}</ul>
    {!matches.length && <p role="status">{term ? "No bookmarks match that search." : "There are no available bookmarks in this snapshot."}</p>}
  </>;
}
