"use client";

import { useRef, useState, useTransition } from "react";
import { recordLabels, type PublishedRecord } from "../modules/published-records";
import { Icon } from "./ui/icon";

export function PublishedRecordPicker<Kind extends keyof typeof recordLabels>({ search, excluded, kinds, add }: {
  search: (kind: Kind, query: string) => Promise<PublishedRecord[]>;
  excluded: { kind: Kind; slug: string | null }[];
  kinds: readonly [Kind, ...Kind[]];
  add?: (kind: Kind, record: PublishedRecord) => void;
}) {
  const [kind, setKind] = useState(kinds[0]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PublishedRecord[] | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();
  const request = useRef(0);
  const excludedSlug = (slug: string) => excluded.some((item) => item.kind === kind && item.slug === slug);
  const matches = add ? results : results?.filter(({ slug }) => !excludedSlug(slug));
  function submitSearch() {
    if (pending || !query.trim()) return;
    const id = ++request.current;
    setSelected("");
    setResults(null);
    setError(false);
    startTransition(async () => {
      try {
        const records = await search(kind, query);
        if (id === request.current) setResults(records);
      } catch {
        if (id === request.current) setError(true);
      }
    });
  }

  return <div className="space-y-2">
    <label className="grid gap-1">Record type<select className="input" name={add ? undefined : "kind"} value={kind} onChange={(event) => {
      request.current++;
      setKind(event.target.value as Kind);
      setResults(null);
      setError(false);
      setSelected("");
    }}>{kinds.map((type) => <option key={type} value={type}>{recordLabels[type]}</option>)}</select></label>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1">Title, slug or category
        <input className="input" type="search" value={query} maxLength={120} onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); submitSearch(); } }} />
      </label>
      <button className="button" type="button" disabled={pending || !query.trim()} onClick={submitSearch}>
        {pending ? "Searching…" : "Find published records"}
      </button>
    </div>
    {error && <p role="status">Search is temporarily unavailable.</p>}
    {matches && (matches.length ? <ul className="record-list" aria-label="Matching published records">{matches.map((row) => <li key={row.slug} className="record-row">
      <button type="button" className="button" aria-pressed={add ? undefined : selected === row.slug}
        disabled={excludedSlug(row.slug)}
        onClick={() => add ? add(kind, row) : setSelected(row.slug)}>
        <Icon name={kind === "archive" ? "archive" : "globe"} /> {row.title}
      </button>
      <div><p className="text-meta text-ink-muted">{row.slug} · {row.source}{row.category && " · " + row.category} · Published</p><p>{row.summary}</p></div>
    </li>)}</ul> : <p role="status">No eligible published records match.</p>)}
    {!add && <label className="grid gap-1">Selected record slug
      <input required name="reference" className="input" maxLength={80} value={selected} onChange={(event) => setSelected(event.target.value)} />
    </label>}
  </div>;
}

