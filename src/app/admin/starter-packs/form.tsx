"use client";

import { useActionState, useState } from "react";
import { PublishedRecordPicker } from "../../../components/published-record-picker";
import { packRecordKinds, recordLabels } from "../../../modules/published-records";
import { packBanners, packItemKey, packItemLimit } from "../../../modules/starter-packs/input";
import type { PackItem, PackTag, StaffPack } from "../../../modules/starter-packs/repository";
import { saveStarterPack, searchPackRecords } from "../../starter-pack-actions";
import { DraftSteps, PublicationSteps } from "../content-onboarding/editorial-stepper";
import { StaffSubmit } from "../staff-submit";

export function PackForm({ draft, tags, fandoms }: {
  draft?: StaffPack; tags: PackTag[]; fandoms: { slug: string; title: string }[];
}) {
  const [error, action, pending] = useActionState(saveStarterPack, "");
  const [fields, setFields] = useState({ slug: draft?.slug ?? "", title: draft?.title ?? "",
    description: draft?.description ?? "", banner: draft?.banner ?? "atlas", fandom: draft?.fandom ?? "" });
  const [selectedTags, setTags] = useState(draft?.tags ?? []);
  const [items, setItems] = useState<PackItem[]>(draft?.items ?? []);
  const [announcement, announce] = useState("");
  function move(index: number, offset: number) {
    const next = items.slice();
    const [item] = next.splice(index, 1);
    next.splice(index + offset, 0, item);
    setItems(next);
    announce(`${item.title ?? item.slug} moved to position ${index + offset + 1}.`);
  }
  const details = <>      {draft ? <input type="hidden" name="slug" value={fields.slug} /> : <label className="field">Permanent slug
        <input className="input" name="slug" required maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={fields.slug}
          onChange={(event) => setFields({ ...fields, slug: event.target.value })} />
        <span className="text-meta text-ink-muted">Use lowercase letters, digits, and hyphens.</span>
      </label>}
      <label className="field">Title<input className="input" name="title" required maxLength={100} value={fields.title}
        onChange={(event) => setFields({ ...fields, title: event.target.value })} /></label>
      <label className="field">Description<textarea className="input" name="description" rows={4} required maxLength={1200}
        value={fields.description} onChange={(event) => setFields({ ...fields, description: event.target.value })} /></label>
      <label className="field">Fandom<select className="input" name="fandom" value={fields.fandom}
        onChange={(event) => setFields({ ...fields, fandom: event.target.value })}>
        <option value="">General pack</option>
        {draft?.fandom && !draft.fandom_title && <option value={draft.fandom}>{draft.fandom} · Unavailable</option>}
        {fandoms.map(({ slug, title }) => <option key={slug} value={slug}>{title}</option>)}
      </select></label>
      {tags.length > 0 && <fieldset>
        <legend>Tags · up to 10</legend>
        <div className="fandom-tag-choices">{tags.map(({ slug, name }) => <label key={slug}>
          <input type="checkbox" name="tags" value={slug} checked={selectedTags.includes(slug)}
            disabled={selectedTags.length >= 10 && !selectedTags.includes(slug)}
            onChange={(event) => setTags(event.target.checked ? [...selectedTags,slug] : selectedTags.filter((tag) => tag!==slug))} />{name}
        </label>)}</div>
      </fieldset>}
</>;
  const records = <>      <fieldset className="space-y-2">
        <legend>Curated records · {items.length} of {packItemLimit}</legend>
        <input type="hidden" name="items" value={JSON.stringify(items.map(({ kind,slug }) => ({ kind,slug })))} />
        {items.length > 0 && <ol className="record-list">{items.map((item,index) => <li className="record-row" key={packItemKey(item)}>
          <div className="min-w-0"><p>{index+1}. {item.title ?? item.slug}</p>
            <p className="text-meta text-ink-muted">{recordLabels[item.kind]}{item.title ? "" : " · Unavailable"}</p></div>
          <div className="flex flex-wrap gap-1">
            <button type="button" className="button" aria-label={`Move ${item.title ?? item.slug} up`} disabled={index===0}
              onClick={() => move(index,-1)}>Up</button>
            <button type="button" className="button" aria-label={`Move ${item.title ?? item.slug} down`} disabled={index===items.length-1}
              onClick={() => move(index,1)}>Down</button>
            <button type="button" className="button" aria-label={`Remove ${item.title ?? item.slug}`} onClick={() => {
              setItems(items.filter((_, position) => index!==position)); announce(`${item.title ?? item.slug} removed.`);
            }}>Remove</button>
          </div>
        </li>)}</ol>}
        <p role="status" className="sr-only">{announcement}</p>
        {items.length < packItemLimit && <PublishedRecordPicker kinds={packRecordKinds} search={searchPackRecords} excluded={items}
          add={(kind, record) => {
            setItems((current) => current.length >= packItemLimit || current.some((item) => item.kind===kind && item.slug===record.slug)
              ? current : [...current,{ kind, slug: record.slug, title: record.title, summary: record.summary, account: null }]);
            announce(`${record.title} added.`);
          }} />}
      </fieldset>
</>;
  const appearance = <>      <label className="field">Banner<select className="input" name="banner" value={fields.banner}
        onChange={(event) => setFields({ ...fields, banner: event.target.value as StaffPack["banner"] })}>
        {packBanners.map((banner) => <option key={banner} value={banner}>{banner[0].toUpperCase()+banner.slice(1)}</option>)}
      </select></label>
</>;
  return <form action={action} className="space-y-3">
    <fieldset disabled={pending} className="space-y-3">
      <input type="hidden" name="operation" value={draft ? "edit" : "create"} />
      <input type="hidden" name="head" value={draft?.head ?? ""} />
      {draft ? <>{details}{appearance}{records}</> :
        <DraftSteps disabled={pending} stages={[{ title: "Details", content: details },
          { title: "Records", content: records, valid: items.length > 0 }, { title: "Appearance", content: appearance },
          { title: "Review", content: <p>{items.length ? `${items.length} records selected. Save this starter pack as a draft.` : "Go back to Records and choose a published record."}</p> },
        ]} />}
    </fieldset>
    {error && <p role="alert" className="text-bad">{error}</p>}
    {draft && <StaffSubmit kind="primary" disabled={!items.length}>Save draft</StaffSubmit>}
  </form>;
}

export function PackDecision({ draft, operation }: { draft: StaffPack; operation: "publish" | "withdraw" }) {
  const [error, action, pending] = useActionState(saveStarterPack, "");
  return <form action={action} className="space-y-2">
    <input type="hidden" name="slug" value={draft.slug} /><input type="hidden" name="head" value={draft.head} />
    <input type="hidden" name="current" value={draft.current ?? ""} /><input type="hidden" name="operation" value={operation} />
    {operation === "publish" ? <PublicationSteps pending={pending} description="This Starter Pack and its selection of published records will appear in discovery." submitLabel="Publish Starter Pack" />
      : <><label className="flex gap-2"><input type="checkbox" required />Confirm removing this pack from public views</label>
        <StaffSubmit kind="danger">Withdraw pack</StaffSubmit></>}
    {error && <p role="alert" className="text-bad">{error}</p>}
  </form>;
}
