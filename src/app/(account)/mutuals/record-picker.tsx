"use client";

import { useActionState, useState } from "react";
import { Button } from "../../../components/ui/button";
import { changeMutual, searchMutualReferences } from "../../mutual-actions";
import { AttachmentSelect } from "./workspace";

type Kind = "circle" | "fandom" | "bookmark" | "creator";
type Options = Awaited<ReturnType<typeof searchMutualReferences>>;

export function MutualRecordPicker({ id, initial, excluded }: { id: string; initial: Options; excluded: Partial<Record<Kind, string[]>> }) {
  const [options, search, pending] = useActionState((_previous: Options, form: FormData) => searchMutualReferences(String(form.get("q") ?? "")), initial);
  const [query, setQuery] = useState("");
  const groups = options && [
    { kind: "circle", label: "Circle", options: options.circles.map((row) => ({ id: row.id, label: row.name })) },
    { kind: "fandom", label: "Published fandom", options: options.fandoms.map((row) => ({ id: row.slug, label: row.title })) },
    { kind: "creator", label: "Public creator", options: options.creators.map((row) => ({ id: row.slug, label: row.title })) },
    { kind: "bookmark", label: "Your bookmark", options: options.bookmarks.map((row) => ({ id: row.id, label: row.title ?? row.original_url })) },
  ] as const;
  return <>
    <form action={search} className="archive-filterbar">
      <label>Find a fandom, creator, or bookmark<input className="input" type="search" name="q" value={query}
        onChange={(event) => setQuery(event.target.value)} maxLength={120} /></label>
      <Button type="submit" disabled={pending}>{pending ? "Searching…" : "Find records"}</Button>
    </form>
    {groups ? groups.map((group) => {
      const choices = group.options.filter((row) => !excluded[group.kind]?.includes(row.id));
      return choices.length > 0 && <form key={group.kind} className="archive-filterbar" action={changeMutual}>
        <input type="hidden" name="id" value={id} /><input type="hidden" name="kind" value={group.kind} />
        <input type="hidden" name="operation" value="attach" />
        <AttachmentSelect label={group.label} options={choices} />
      </form>;
    }) : <p role="status">Record selection is temporarily unavailable.</p>}
    {options && !options.fandoms.length && !options.creators.length && !options.bookmarks.length &&
      <p role="status" className="text-meta text-ink-muted">No matching fandoms, creators, or bookmarks.</p>}
  </>;
}

