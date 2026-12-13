"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { WorkflowSteps } from "../../../../components/ui/workflow-steps";
import { editorialMessage } from "../../../../modules/editorial/messages";
import { submitProposal } from "../../editorial-actions";

const field = "min-h-touch w-full rounded-control border border-control-border bg-surface px-3";
const blankClaim = { type: "", value: "", evidenceUrl: "", observedAt: "", status: "documented" };
const blankAlternative = { slug: "", reason: "" };
const labels = ["Resource details", "Source evidence", "Alternatives and submit"];
type Draft = {
  id: string; revision: number; slug: string; title: string; canonicalUrl: string; description: string; categories: string;
  claims: typeof blankClaim[]; alternatives: typeof blankAlternative[];
};

// Keep the clicked navigation button from becoming a submitter during the same click.
export function ProposalStepAction({ step, pending, move }: { step: number; pending: boolean; move: (next: number) => void }) {
  if (step === labels.length - 1) {
    return <button key="submit" className="button button--primary" type="submit">{pending ? "Submitting…" : "Submit for review"}</button>;
  }
  return <button key="continue" className="button button--primary" type="button" onClick={(event) => {
    event.preventDefault();
    move(step + 1);
  }}>Continue</button>;
}

export function ProposalForm({ record, requestKey, categorySlugs }: { record: Draft | null; requestKey: string; categorySlugs: string[] }) {
  const [state, action, pending] = useActionState(submitProposal, { outcome: "" });
  const [key] = useState(requestKey);
  const [draft, setDraft] = useState(record ?? { id: "", revision: 0, slug: "", title: "", canonicalUrl: "", description: "", categories: "", claims: [blankClaim], alternatives: [] });
  const [position, setPosition] = useState({ step: 0, state });
  const step = state.issue && state !== position.state ? state.issue.step : position.step;
  const [moved, setMoved] = useState(false);
  const activeStep = useRef<HTMLDivElement>(null);
  const stepTitle = useRef<HTMLHeadingElement>(null);
  const claims = draft.claims.length ? draft.claims : [blankClaim];
  useEffect(() => { if (moved || state.issue) stepTitle.current?.focus(); }, [moved, step, state.issue]);
  function move(next: number) {
    if (next > step) {
      const controls = activeStep.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, textarea, select");
      for (const control of controls ?? []) {
        if (!control.reportValidity()) return;
      }
    }
    setMoved(true);
    setPosition({ step: next, state });
  }
  function changeClaim(index: number, key: keyof typeof blankClaim, value: string) {
    setDraft({ ...draft, claims: claims.map((claim, i) => i === index ? { ...claim, [key]: value } : claim) });
  }
  function changeAlternative(index: number, key: keyof typeof blankAlternative, value: string) {
    setDraft({ ...draft, alternatives: draft.alternatives.map((item, i) => i === index ? { ...item, [key]: value } : item) });
  }

  if (state.outcome === "ok") return <p role="status">Proposal submitted for review.</p>;
  return <form action={action} className="space-y-4" onSubmit={(event) => {
    if (step < labels.length - 1) { event.preventDefault(); move(step + 1); }
  }} onInvalidCapture={(event) => {
    const section = (event.target as HTMLElement).closest<HTMLElement>("[data-proposal-step]");
    const targetStep = Number(section?.dataset.proposalStep);
    if (Number.isInteger(targetStep) && targetStep !== step) {
      event.preventDefault();
      setMoved(true);
      setPosition({ step: targetStep, state });
    }
  }}>
    <input type="hidden" name="target" value={draft.id} />
    <input type="hidden" name="base" value={draft.revision || ""} />
    <input type="hidden" name="key" value={key} />
    <WorkflowSteps labels={labels} current={step} />
    <h2 ref={stepTitle} className="font-display text-section font-semibold" tabIndex={-1}>{labels[step]}</h2>
    {state.outcome && <p role="alert">{state.issue?.message ?? editorialMessage(state.outcome)}</p>}
    <fieldset disabled={pending} className="grid gap-3">
      <div ref={step === 0 ? activeStep : undefined} data-proposal-step={0} className={step === 0 ? "grid gap-3" : "hidden"}>
      <label className="grid gap-1">Title<input name="title" className={field} required maxLength={140} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
      <label className="grid gap-1">Resource slug<input name="slug" className={field} readOnly={!!record} pattern="[a-z0-9]+(-[a-z0-9]+)*" required maxLength={80}
        value={draft.slug} onChange={(event) => setDraft({ ...draft, slug: event.target.value })} /></label>
      <label className="grid gap-1">Canonical URL<input name="url" type="url" className={field} required maxLength={2048} value={draft.canonicalUrl}
        onChange={(event) => setDraft({ ...draft, canonicalUrl: event.target.value })} /></label>
      <label className="grid gap-1">Description<textarea name="description" className={field} required maxLength={800} value={draft.description}
        onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
      <label className="grid gap-1">Category slugs, separated by commas<input name="categories" className={field} required maxLength={975} value={draft.categories}
        onChange={(event) => setDraft({ ...draft, categories: event.target.value })} /></label>
      {categorySlugs.length > 0 && <p className="text-meta text-ink-muted">Published directory categories include {categorySlugs.join(", ")}.</p>}
      </div>
      <div ref={step === 1 ? activeStep : undefined} data-proposal-step={1} className={step === 1 ? "grid gap-3" : "hidden"}>
      {claims.map((claim, index) => <fieldset key={index} className="grid gap-2 border-t border-rule pt-2">
        <legend className="font-medium">Source claim {index + 1}</legend>
        <label>Claim label<input name="claimType" className={field} required maxLength={60} value={claim.type} onChange={(event) => changeClaim(index, "type", event.target.value)} /></label>
        <label>Claim<textarea name="claimValue" className={field} required maxLength={500} value={claim.value} onChange={(event) => changeClaim(index, "value", event.target.value)} /></label>
        <label>Source URL<input name="claimUrl" type="url" className={field} required maxLength={2048} value={claim.evidenceUrl} onChange={(event) => changeClaim(index, "evidenceUrl", event.target.value)} /></label>
        <label>Observed date<input name="claimDate" type="date" className={field} required value={claim.observedAt} onChange={(event) => changeClaim(index, "observedAt", event.target.value)} /></label>
        <label>Evidence status<select name="claimStatus" className={field} value={claim.status} onChange={(event) => changeClaim(index, "status", event.target.value)}>
          <option value="documented">Documented</option><option value="uncertain">Uncertain</option><option value="disputed">Disputed</option>
        </select></label>
        {claims.length > 1 && <button type="button" className="button w-fit" onClick={() => setDraft({ ...draft, claims: claims.filter((_, i) => i !== index) })}>Remove claim {index + 1}</button>}
      </fieldset>)}
      {claims.length < 16 && <button type="button" className="button w-fit" onClick={() => setDraft({ ...draft, claims: [...claims, blankClaim] })}>Add claim</button>}
      </div>
      <div data-proposal-step={2} className={step === 2 ? "grid gap-3" : "hidden"}>
      {draft.alternatives.map((item, index) => <fieldset key={index} className="grid gap-2 border-t border-rule pt-2">
        <legend className="font-medium">Alternative {index + 1}</legend>
        <label>Published resource slug<input name="alternativeSlug" className={field} required maxLength={80} value={item.slug} onChange={(event) => changeAlternative(index, "slug", event.target.value)} /></label>
        <label>Reason<input name="alternativeReason" className={field} required maxLength={300} value={item.reason} onChange={(event) => changeAlternative(index, "reason", event.target.value)} /></label>
        <button type="button" className="button w-fit" onClick={() => setDraft({ ...draft, alternatives: draft.alternatives.filter((_, i) => i !== index) })}>Remove alternative {index + 1}</button>
      </fieldset>)}
      {draft.alternatives.length < 12 && <button type="button" className="button w-fit" onClick={() => setDraft({ ...draft, alternatives: [...draft.alternatives, blankAlternative] })}>Add alternative</button>}
      </div>
      <div className="flex flex-wrap gap-2">
        {step > 0 && <button className="button" type="button" onClick={() => move(step - 1)}>Back</button>}
        <ProposalStepAction step={step} pending={pending} move={move} />
      </div>
    </fieldset>
  </form>;
}
