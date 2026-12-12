"use client";

import { useActionState, useState, type FormEvent, type ReactNode } from "react";
import { saveFandomDraft } from "../../fandom-actions";
import { StaffSubmit } from "../staff-submit";
import { DraftSteps } from "../content-onboarding/editorial-stepper";
import { normalizedCommunityName, suggestedCommunitySlug } from "../../../modules/community-names";

export function DraftForm({ children, create, appearance, associations }: {
  children: ReactNode; create?: boolean; appearance?: ReactNode; associations?: ReactNode;
}) {
  const [error, submit, pending] = useActionState(saveFandomDraft, "");
  const [slug, setSlug] = useState("");
  const [manual, setManual] = useState(false);
  function suggest(event: FormEvent<HTMLFormElement>) {
    const field = event.target;
    if (!create || manual || !(field instanceof HTMLInputElement) || field.name !== "title") return;
    setSlug(suggestedCommunitySlug(field.value));
  }
  return <form className="space-y-3" onInput={suggest} onSubmit={(event) => {
    // Preserve uncontrolled inputs when React resets the submitted form.
    const form = event.currentTarget;
    for (const field of Array.from(form.elements)) {
      if (field instanceof HTMLInputElement && field.type === "checkbox") field.defaultChecked = field.checked;
      else if (field instanceof HTMLInputElement && field.type !== "hidden") field.defaultValue = field.value;
      else if (field instanceof HTMLTextAreaElement) field.defaultValue = field.value;
      else if (field instanceof HTMLSelectElement) {
        const selection = Array.from(field.options, (option) => option.selected);
        for (const [index, option] of Array.from(field.options).entries()) option.defaultSelected = selection[index];
      }
    }
  }} action={submit}>
    {create ? <><input name="operation" type="hidden" value="create" /><DraftSteps disabled={pending} stages={[
      { title: "Details", content: <><label className="grid gap-1">Permanent URL slug
        <input className="input" name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80}
          value={slug} onChange={(event) => { setManual(true); setSlug(event.target.value); }} />
      </label>{children}</> },
      { title: "Appearance", content: appearance },
      { title: "Associations", content: <><p>Choose tags now. Attach published Resources and Archive entries from the editor after saving the draft.</p>{associations}</> },
      { title: "Review", content: <p>Save the fandom draft and review its publication settings in Content Studio.</p> },
    ]} submitLabel="Create draft" /></> : <>{children}<StaffSubmit kind="primary">Save draft</StaffSubmit></>}
    {error && <p className="text-bad" role="alert">{error}</p>}
  </form>;
}

export function SearchableTerms({ terms, selected = [], name }: { terms: { slug: string; name: string }[]; selected?: string[]; name?: string }) {
  const [query, setQuery] = useState("");
  const needle = normalizedCommunityName(query);
  return <>
    <label className="grid gap-1">Search terms<input className="input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    <ul className="fandom-tag-choices" role="list">{terms.map((term) => <li key={term.slug}
      hidden={!normalizedCommunityName(term.name).includes(needle) && !term.slug.includes(needle)}>
      {name ? <label><input type="checkbox" name={name} value={term.slug} defaultChecked={selected.includes(term.slug)} />{term.name}</label>
        : <span>{term.name} <span className="text-meta text-ink-muted">({term.slug})</span></span>}
    </li>)}</ul>
  </>;
}
