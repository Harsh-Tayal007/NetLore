"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { Button } from "../../../components/ui/button";
import { Field } from "../../../components/ui/field";
import { archiveKinds, originStatuses, ratioRelations, sourceStatuses, type ArchiveDocument } from "../../../modules/archive/input";
import { saveArchiveDraft } from "./actions";

type Props = {
  request: string;
  entry?: { slug: string; kind: keyof typeof archiveKinds; base: number | null; document: ArchiveDocument };
};

function Options({ values }: { values: Record<string, string> }) {
  return Object.entries(values).map(([value, label]) => <option key={value} value={value}>{label}</option>);
}

function SourceSelect({ name, keys, initial, required }: { name: string; keys: string[]; initial?: number | null; required?: boolean }) {
  return <Field label="Cited source">
    <select className="input" name={name} required={required} defaultValue={initial ? "source-" + initial : ""}>
      <option value="">{required ? "Choose a source" : "No source"}</option>
      {keys.map((key, index) => <option key={key} value={key}>Source {index + 1}</option>)}
    </select>
  </Field>;
}

export function ArchiveDraftForm({ request, entry }: Props) {
  const doc = entry?.document;
  const [kind, setKind] = useState(entry?.kind ?? "trend");
  const [includeRatio, setIncludeRatio] = useState(Boolean(doc?.ratio));
  const [sources, setSources] = useState(() => doc?.sources.map((source, index) => ({ key: "source-" + (index + 1), source })) ?? []);
  const [events, setEvents] = useState(() => doc?.events.map((event, index) => ({ key: "event-" + (index + 1), event })) ?? []);
  const counter = useRef(20);
  const [result, submit, pending] = useActionState(saveArchiveDraft, { message: "" });
  const keys = sources.map(({ key }) => key);

  return <form action={submit} onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => submit(data));
  }} className="grid gap-4">
    <input type="hidden" name="request" value={request} />
    <input type="hidden" name="create" value={entry ? "false" : "true"} />
    <input type="hidden" name="base" value={entry?.base ?? ""} />
    {entry ? <>
      <input type="hidden" name="slug" value={entry.slug} />
      <input type="hidden" name="kind" value={entry.kind} />
    </> : <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Slug"><input name="slug" required className="input" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80} /></Field>
      <Field label="Entry type"><select className="input" name="kind" value={kind}
        onChange={(event) => setKind(event.target.value as keyof typeof archiveKinds)}><Options values={archiveKinds} /></select></Field>
    </div>}
    <Field label="Title"><input name="title" required className="input" maxLength={140} defaultValue={doc?.title} /></Field>
    <Field label="Editorial summary"><textarea name="summary" required className="input" rows={4} maxLength={1200} defaultValue={doc?.summary} /></Field>

    <fieldset className="grid gap-3">
      <legend className="mb-2 font-semibold">Sources</legend>
      {sources.map(({ key, source }, index) => <fieldset key={key} className="grid gap-2 border border-rule p-3">
        <legend className="px-1">Source {index + 1}</legend>
        <input type="hidden" name="source-key" value={key} />
        <Field label="Public source URL"><input required type="url" name={"source-url-" + key} maxLength={2048} className="input" defaultValue={source.url} /></Field>
        <Field label="Editorial context"><textarea required className="input" name={"source-context-" + key} rows={2} maxLength={500} defaultValue={source.context} /></Field>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Observed date"><input type="date" className="input" name={"source-date-" + key} defaultValue={source.observed ?? ""} /></Field>
          <Field label="Availability"><select className="input" name={"source-status-" + key} defaultValue={source.availability}><Options values={sourceStatuses} /></select></Field>
        </div>
        <div><Button kind="ghost" aria-label={"Remove source " + (index + 1)} onClick={() => setSources(sources.filter((row) => row.key !== key))}>Remove source</Button></div>
      </fieldset>)}
      <div><Button disabled={sources.length >= 8} onClick={() => {
        const key = "source-" + counter.current++;
        setSources([...sources, { key, source: { url: "", context: "", observed: null, availability: "unknown" } }]);
      }}>Add source</Button></div>
    </fieldset>

    <fieldset className="grid gap-3">
      <legend className="mb-2 font-semibold">Origin claim</legend>
      <Field label="Origin status"><select className="input" name="origin-status" defaultValue={doc?.origin.status ?? "unknown"}><Options values={originStatuses} /></select></Field>
      <Field label="Justification"><textarea className="input" name="origin-note" rows={2} maxLength={500} defaultValue={doc?.origin.justification} /></Field>
      <SourceSelect name="origin-source" keys={keys} initial={doc?.origin.source} />
    </fieldset>

    {kind === "ratio" && <fieldset className="grid gap-3">
      <legend className="mb-2 font-semibold">Manual observation</legend>
      <label className="flex min-h-touch items-center gap-2">
        <input type="checkbox" name="ratio-enabled" checked={includeRatio} onChange={(event) => setIncludeRatio(event.target.checked)} />
        Add a pair of source posts
      </label>
      {includeRatio && <>
        <Field label="Original post URL"><input name="ratio-original" type="url" required maxLength={2048} className="input"
          defaultValue={doc?.ratio?.originalUrl} /></Field>
        <Field label="Compared post URL"><input name="ratio-response" type="url" required maxLength={2048} className="input"
          defaultValue={doc?.ratio?.responseUrl} /></Field>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Relationship"><select name="ratio-relation" className="input" defaultValue={doc?.ratio?.relation}>
            <Options values={ratioRelations} />
          </select></Field>
          <Field label="Date observed (UTC)"><input name="ratio-date" type="date" required className="input"
            defaultValue={doc?.ratio?.observed} /></Field>
          <Field label="Original post likes"><input name="ratio-original-likes" inputMode="numeric" pattern="0|[1-9][0-9]{0,18}"
            maxLength={19} className="input" defaultValue={doc?.ratio?.originalLikes ?? ""} /></Field>
          <Field label="Compared post likes"><input name="ratio-response-likes" inputMode="numeric" pattern="0|[1-9][0-9]{0,18}"
            maxLength={19} className="input" defaultValue={doc?.ratio?.responseLikes ?? ""} /></Field>
        </div>
        <SourceSelect name="ratio-source" required keys={keys} initial={doc?.ratio?.source} />
        <p className="text-meta text-ink-muted">Leave unknown counts blank. Enter figures only when you have permission to record them.</p>
      </>}
    </fieldset>}

    <fieldset className="grid gap-3">
      <legend className="mb-2 font-semibold">Timeline</legend>
      {events.map(({ key, event }, index) => <fieldset key={key} className="grid gap-2 border border-rule p-3">
        <legend className="px-1">Event {index + 1}</legend>
        <input type="hidden" name="event-key" value={key} />
        <Field label="What happened"><textarea required className="input" name={"event-detail-" + key} rows={2} maxLength={500} defaultValue={event.detail} /></Field>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Date precision"><select className="input" name={"event-precision-" + key} defaultValue={event.precision}>
            <Options values={{ unknown: "Unknown", year: "Year", month: "Month", day: "Day" }} />
          </select></Field>
          <Field label="Date (YYYY, YYYY-MM, or YYYY-MM-DD)">
            <input className="input" name={"event-date-" + key} maxLength={10} defaultValue={event.date ?? ""} />
          </Field>
        </div>
        <SourceSelect name={"event-source-" + key} keys={keys} initial={event.source} />
        <div><Button kind="ghost" aria-label={"Remove event " + (index + 1)} onClick={() => setEvents(events.filter((row) => row.key !== key))}>Remove event</Button></div>
      </fieldset>)}
      <div><Button disabled={events.length >= 12} onClick={() => {
        const key = "event-" + counter.current++;
        setEvents([...events, { key, event: { precision: "unknown", date: null, detail: "", source: null } }]);
      }}>Add event</Button></div>
    </fieldset>
    {result.message && <p role="alert" className="text-meta">{result.message}</p>}
    <div><Button kind="primary" type="submit" disabled={pending}>{pending ? "Saving…" : "Save for review"}</Button></div>
  </form>;
}
