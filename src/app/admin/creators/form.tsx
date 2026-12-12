"use client";

import { useActionState } from "react";
import { saveCreator } from "../../creator-actions";
import type { CreatorDraft } from "../../../modules/creators/repository";
import { classifications, platforms } from "../../../modules/creators/input";
import { DraftSteps, PublicationSteps } from "../content-onboarding/editorial-stepper";
import { StaffSubmit } from "../staff-submit";

export function CreatorForm({ data }: { data?: CreatorDraft }) {
  const [error,action,pending] = useActionState(saveCreator,"");
  const area = (name: string, label: string, initial?: string) =>
    <label className="grid gap-1">{label}<textarea className="input" name={name} rows={3} defaultValue={initial}
      required={!data && ["summary", "description", "classifications", "accounts", "evidence"].includes(name)} /></label>;
  const identity = <>    {data ? <input name="slug" type="hidden" value={data.slug} /> : <label className="grid gap-1">Permanent slug<input className="input" name="slug" required maxLength={80} /></label>}
    <label className="grid gap-1">Name<input className="input" name="title" required maxLength={100} defaultValue={data?.title} /></label>
    {area("summary","Short introduction",data?.summary)}{area("description","Editorial description",data?.description)}
    {area("aliases","Public aliases (comma-separated)",data?.aliases.join(", "))}
    {area("classifications","Classifications (comma-separated)",data?.classifications.join(", "))}
    <p className="text-meta text-ink-muted">{classifications.join(", ")}</p>
    {area("tags","Tags (comma-separated)",data?.tags.join(", "))}
</>;
  const accounts = <>    {area("accounts","Accounts · platform | HTTPS profile URL | handle | optional YYYY-MM-DD",data?.accounts.map(({ platform,url,handle,observed })=>[platform,url,handle,observed??""].join(" | ")).join("\n"))}
    <p className="text-meta text-ink-muted">One per line. The first is primary. Platforms: {platforms.join(", ")}.</p>
</>;
  const evidence = <>    {area("evidence","Evidence · HTTPS source | editorial context",data?.evidence.map(({ url,note })=>url+" | "+note).join("\n"))}
    {area("links","Associations · fandom, resource or archive | published slug",data?.links.map(({ kind,slug })=>kind+" | "+slug).join("\n"))}
</>;
  return <form action={action} className="space-y-3" onSubmit={(event) => {
    for (const field of Array.from(event.currentTarget.elements)) if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) field.defaultValue=field.value;
  }}>
    <input name="operation" type="hidden" value={data ? "edit" : "create"} />
    <input name="head" type="hidden" value={data?.head ?? ""} />
    {data ? <>{identity}{accounts}{evidence}<StaffSubmit kind="primary">Save draft</StaffSubmit></> :
      <DraftSteps disabled={pending} stages={[
        { title: "Identity", content: identity }, { title: "Accounts", content: accounts },
        { title: "Evidence", content: evidence },
        { title: "Review", content: <p>Save this creator as a draft. The identity, accounts and source links will be checked.</p> },
      ]} />}
    {error && <p className="text-bad" role="alert">{error}</p>}
  </form>;
}

export function CreatorDecision({ data, operation }: { data: CreatorDraft; operation: "publish" | "withdraw" }) {
  const [error,action,pending] = useActionState(saveCreator,"");
  return <form action={action} className="space-y-2">
    <input type="hidden" name="slug" value={data.slug} /><input type="hidden" name="head" value={data.head} />
    <input type="hidden" name="operation" value={operation} />
    {operation === "publish" ? <PublicationSteps pending={pending} description="This Creator profile, its accounts and source references will become public." submitLabel="Publish Creator" />
      : <><label className="flex gap-2"><input type="checkbox" required />Confirm removing this creator from public views</label>
        <StaffSubmit kind="danger">Withdraw creator</StaffSubmit></>}
    {error && <p role="alert" className="text-bad">{error}</p>}
  </form>;
}
