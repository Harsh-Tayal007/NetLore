"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useRef, useState } from "react";
import Link from "next/link";
import { IconButton } from "../../../components/ui/button";
import { Icon, type IconName } from "../../../components/ui/icon";
import { importManifestBatch, previewManifestImport, publishManifestSelection, validateManifestPublication } from "./actions";
import { EditorialStepper, PublicationNote, Step } from "./editorial-stepper";
import { editorialResultStep, extendEditorialSelection, lockEditorialRequest, publicationBatchLimit } from "./workflow-state";

export type OnboardingResult = { message: string; details?: { id: string; title: string; status: string; detail?: string }[] };
export type ReviewRow = { id: string; value: string; title: string; href: string; eligible: boolean; detail: string;
  module: string; icon: IconName;
  evidence: { text: string; href?: string }[]; context: { text: string; href?: string }[] };

function Receipt({ result }: { result: OnboardingResult }) {
  const reasons: Record<string, string> = {
    ok: "Published", published: "Published", changed: "Draft changed. Review the current revision.",
    conflict: "Draft or a required reference changed.", missing: "Record is outside the current batch.",
    ineligible: "Check publishing policy, dependencies or the individual review.", unavailable: "Could not complete this record.",
    self_review: "A different reviewer must publish this draft.", assigned: "Assigned to a different reviewer.",
    reason_required: "This revision requires a review reason. Review it again with a reason.",
  };
  return <div aria-live="polite">
    {result.message && <p>{result.message}</p>}
    {!!result.details?.length && <details><summary>Record results</summary>
      <ul className="list-disc pl-5">{result.details.map(({ id, title, status, detail }) =>
        <li key={id}>{title} · {detail ?? reasons[status] ?? status}</li>)}</ul>
    </details>}
  </div>;
}

export function ImportBatchForm({ batch, selections, value }: {
  batch: string; selections: readonly string[]; value: string;
}) {
  const [step, setStep] = useState(1);
  const [selection, select] = useState(value);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewManifestImport>>>(null);
  const [receipt, showReceipt] = useState<OnboardingResult>({ message: "" });
  const [confirmed, confirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function next() {
    if (lock.current) return;
    if (step === 2) { setStep(3); return; }
    if (step === 4) { setStep(1); showReceipt({ message: "" }); return; }
    if (!lockEditorialRequest(lock)) return;
    setBusy(true);
    showReceipt({ message: "" });
    try {
      if (step === 1) {
        const plan = await previewManifestImport(batch, selection);
        if (!plan) { showReceipt({ message: "Could not load the current import plan. Try again." }); return; }
        setPreview(plan);
        confirm(false);
        setStep(2);
      } else if (step === 3 && confirmed) {
        const fields = new FormData();
        fields.set("batch", batch); fields.set("selection", selection); fields.set("limit", "50"); fields.set("confirm", "yes");
        const result = await importManifestBatch({ message: "" }, fields);
        showReceipt(result);
        setStep(editorialResultStep(3, result));
      }
    } catch { showReceipt({ message: "The request did not finish. Refresh the plan before trying again." }); }
    finally { lock.current = false; setBusy(false); }
  }
  return <div className="space-y-2">
    <EditorialStepper step={step} onStepChange={setStep} orientation="horizontal" linear disableStepIndicators
      nextButtonText={busy ? "Working…" : step === 3 ? "Import drafts" : "Continue"} completeButtonText="Back to selection"
      backButtonProps={{ disabled: busy }} nextButtonProps={{ disabled: busy || step === 1 && !selection ||
        step === 2 && !preview?.counts.ready || step === 3 && !confirmed,
      onClick: (event) => { event.preventDefault(); void next(); } }}>
      <Step title="Choose content">
        <h2 className="text-subhead font-semibold">Choose prepared content</h2>
        <label className="block">Selection<select className="input" value={selection} onChange={(event) => {
          select(event.target.value); setPreview(null); confirm(false);
        }}>
          <option value="">Choose a module or batch</option>
          {selections.map((option) => <option key={option} value={option}>{option === "all" ? "All prepared content" : option}</option>)}
        </select></label>
      </Step>
      <Step title="Preview plan">
        <h2 className="text-subhead font-semibold">Current import plan</h2>
        {preview && <><p>{preview.counts.ready} ready · {preview.counts.draft} drafts · {preview.counts.published + preview.counts.reused} reused · {preview.counts.pending} waiting · {preview.counts.skipped} skipped · {preview.counts.conflict} conflicts</p>
          {!!preview.issues.length && <details><summary>See warnings and dependencies</summary>
            <ul className="list-disc pl-5">{preview.issues.map(({ id, title, detail }) => <li key={id}>{title} · {detail}</li>)}</ul>
          </details>}</>}
      </Step>
      <Step title="Confirm">
        <h2 className="text-subhead font-semibold">Confirm draft import</h2>
        <p>NetLore will verify the backup and import up to 50 eligible records for {selection}.</p>
        <label className="flex items-center gap-2"><input type="checkbox" checked={confirmed}
          onChange={(event) => confirm(event.target.checked)} />Create drafts</label>
      </Step>
      <Step title="Results"><h2 className="text-subhead font-semibold">Import results</h2><Receipt result={receipt} />
        <Link className="link" href="/admin/content?view=review">Review drafts</Link></Step>
    </EditorialStepper>
    {step !== 4 && <Receipt result={receipt} />}
  </div>;
}

export function PublishBatchForm({ batch, rows, page, nextPage, previous, published, pending, blocked, associations = false }: {
  batch: string; rows: ReviewRow[]; page: number; nextPage?: string; previous?: string;
  published: number; pending: number; blocked: number; associations?: boolean;
}) {
  const [selected, setSelected] = useState<ReviewRow[]>([]);
  const [reviewed, setReviewed] = useState<ReviewRow[]>([]);
  const [record, inspect] = useState(0);
  const [openRecord, showRecord] = useState(false);
  const [open, showPublish] = useState(false);
  const [step, setStep] = useState(1);
  const [receipt, showReceipt] = useState<OnboardingResult>({ message: "" });
  const [validated, setValidated] = useState<Awaited<ReturnType<typeof validateManifestPublication>>>(null);
  const [reason, setReason] = useState("");
  const [confirmed, confirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const inspectTrigger = useRef<HTMLButtonElement>(null);
  const publishTrigger = useRef<HTMLButtonElement>(null);
  const available = rows.filter((row) => row.eligible);
  const shown = new Map(rows.map((row) => [row.id, row]));
  const choices = selected.filter((row) => {
    const current = shown.get(row.id);
    return !current || current.eligible && current.value === row.value;
  });
  const values = new Set(choices.map(({ value }) => value));
  const add = (items: ReviewRow[]) => setSelected(extendEditorialSelection(choices, items, (row) => row.id));
  const eligible = validated?.filter(({ eligible }) => eligible) ?? [];
  const reasonRequired = eligible.some((row) => row.reasonRequired);
  const item = rows[record];
  function start() {
    setReviewed(choices); setStep(1);
    setValidated(null); setReason(""); confirm(false); showReceipt({ message: "" }); showPublish(true);
  }
  async function next() {
    if (lock.current) return;
    if (step === 2) { confirm(false); setStep(3); return; }
    if (step === 4) { showPublish(false); return; }
    if (!lockEditorialRequest(lock)) return;
    setBusy(true);
    showReceipt({ message: "" });
    try {
      if (step === 1) {
        const results = await validateManifestPublication(batch, reviewed.map(({ value }) => value));
        if (!results) { showReceipt({ message: "Validation did not finish. Refresh and try again." }); return; }
        setValidated(results);
        setStep(2);
      } else if (step === 3 && confirmed && (!reasonRequired || reason.trim())) {
        const fields = new FormData();
        fields.set("batch", batch); fields.set("reason", reason.trim()); fields.set("confirm", "yes");
        eligible.forEach(({ value }) => fields.append("selected", value));
        const result = await publishManifestSelection({ message: "" }, fields);
        const excluded = validated?.filter((row) => !row.eligible) ?? [];
        showReceipt(result.details && excluded.length ? {
          message: result.message + ` · ${excluded.length} excluded at validation`,
          details: [...result.details, ...excluded.map((row) => ({ id: row.value, title: row.title, status: row.detail }))],
        } : result);
        setStep(editorialResultStep(3, result));
        if (result.details !== undefined) setSelected([]);
      }
    } catch { showReceipt({ message: "The request did not finish. Validate the current drafts before retrying." }); }
    finally { lock.current = false; setBusy(false); }
  }
  return <div className="space-y-3">
    <p className="text-meta text-ink-muted">{!associations && `${published} published · `}{pending} pending review · {blocked} blocked</p>
    <div className="studio-review-toolbar">
      <button className="button" type="button" disabled={choices.length === publicationBatchLimit || !available.some((row) => !values.has(row.value))}
        onClick={() => add(available)}>
        Select eligible on this page
      </button>
      <button className="button button--ghost" type="button" disabled={!choices.length} onClick={() => setSelected([])}>Clear selection</button>
      <button type="button" className="button button--primary" disabled={!choices.length} onClick={(event) => {
        publishTrigger.current = event.currentTarget;
        start();
      }}>
        {associations ? "Approve selected" : "Publish selected"}
      </button>
      <p className="text-meta" role="status">{choices.length} of {publicationBatchLimit} selected across pages · {available.length} eligible on this page</p>
    </div>
    {!pending && <p>{associations ? "No pending imported associations match these filters." : "No pending drafts match these filters."}</p>}
    {!!blocked && blocked === pending && <div className="staff-notice" data-tone="warning">
      <p className="font-semibold">{associations ? "No selected links are eligible for approval." : "No drafts match the publication requirements."}</p>
      <ul className="list-disc pl-5">{[...new Set(rows.map(({ detail }) => detail))].map((detail) => <li key={detail}>{detail}</li>)}</ul>
    </div>}
    <ul className="divide-y divide-rule">
      {rows.map((row, index) => <li key={row.id} className="studio-review-row">
        <label className="flex min-w-0 items-start gap-2">
          <input type="checkbox" className="mt-1 shrink-0" disabled={!row.eligible || choices.length === publicationBatchLimit && !values.has(row.value)}
            checked={values.has(row.value)}
            onChange={(event) => event.target.checked ? add([row]) : setSelected(choices.filter(({ id }) => id !== row.id))} />
          <span className="min-w-0 wrap-anywhere">
            <strong className="block">{row.title}</strong>
            <span className="studio-review-module"><Icon name={row.icon} size={14} />{row.module} · {row.eligible ? associations ? "Ready to approve" : "Ready to publish" : "Blocked"}</span>
            {!row.eligible && <span className="block text-meta text-ink-muted">{row.detail}</span>}
          </span>
        </label>
        <button type="button" className="button" onClick={(event) => {
          inspectTrigger.current = event.currentTarget; inspect(index); showRecord(true);
        }}>Inspect</button>
      </li>)}
    </ul>
    {(previous || nextPage) && <nav className="flex flex-wrap items-center gap-2" aria-label="Review pages">
      {previous && <Link className="button" href={previous} prefetch={false}>Previous page</Link>}
      <span className="text-meta">Page {page}</span>
      {nextPage && <Link className="button" href={nextPage} prefetch={false}>Next page</Link>}
    </nav>}
    <Dialog.Root open={openRecord} onOpenChange={showRecord}>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        {item && <Dialog.Content className="dialog-panel studio-inspection space-y-3"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!open) inspectTrigger.current?.focus();
          }}>
          <Dialog.Title className="text-section">{item.title}</Dialog.Title>
          <Dialog.Description>{item.module} · Draft · {item.eligible ? "Eligible to publish" : item.detail}</Dialog.Description>
          {!!item.context.length && <ul className="space-y-1">{item.context.map(({ text, href }, index) =>
            <li key={index}>{href ? <a className="link" href={href} rel="noreferrer" target="_blank">{text}</a> : text}</li>)}</ul>}
          {!!item.evidence.length && <h3 className="font-semibold">Evidence</h3>}
          <ul className="list-disc pl-5">{item.evidence.map(({ text, href }, index) => <li key={index}>{text}
            {href && <> · <a className="link" href={href} rel="noreferrer" target="_blank">Source</a></>}</li>)}</ul>
          <div className="flex flex-wrap gap-2">
            <button className="button" type="button" disabled={record === 0} onClick={() => inspect(record - 1)}>Previous</button>
            <button className="button" type="button" disabled={record >= rows.length - 1} onClick={() => inspect(record + 1)}>Next</button>
            <Link className="button" href={item.href}>Full record and history</Link>
            <Dialog.Close className="button">Close</Dialog.Close>
          </div>
        </Dialog.Content>}
      </Dialog.Portal>
    </Dialog.Root>
    <Dialog.Root open={open} onOpenChange={(value) => { if (!lock.current) showPublish(value); }}>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-panel site-search-dialog studio-dialog space-y-3" aria-busy={busy}
          onCloseAutoFocus={(event) => { event.preventDefault(); (publishTrigger.current?.isConnected ? publishTrigger.current :
            document.getElementById("content-review-heading"))?.focus(); }}>
          <header className="flex items-start justify-between gap-2">
            <Dialog.Title className="text-section">{associations ? "Approve Fandom associations" : reviewed.length === 1 ? "Publish draft" : "Publish drafts"}</Dialog.Title>
            <Dialog.Close asChild><IconButton icon="close" label="Close publication dialog" disabled={busy} /></Dialog.Close>
          </header>
          <Dialog.Description>Review selected records and confirm what will become public.</Dialog.Description>
          <EditorialStepper step={step} onStepChange={setStep} orientation="horizontal" frame={false} linear disableStepIndicators
            nextButtonText={busy ? "Working…" : step === 3 ? associations ? "Approve" : "Publish" : "Continue"} completeButtonText="Finish"
            backButtonProps={{ disabled: busy || step === 4 }} nextButtonProps={{ disabled: busy || step === 2 && !eligible.length ||
              step === 3 && (!confirmed || reasonRequired && !reason.trim()), onClick: (event) => { event.preventDefault(); void next(); } }}>
            <Step title="Select"><p>{reviewed.length} selected for {associations ? "approval" : "publication"}.</p>
              <ul className="list-disc pl-5">{reviewed.map((row) => <li key={row.id}>{row.title} · {row.module}</li>)}</ul></Step>
            <Step title="Validate"><p>{eligible.length} validated · {(validated?.length ?? 0) - eligible.length} excluded</p>
              <ul className="list-disc pl-5">{validated?.map((row) => <li key={row.value}>{row.title} · {row.eligible ? "Eligible" : row.detail}</li>)}</ul></Step>
            <Step title="Confirm"><p>{associations ? `Show the selected links on their fandom pages after rechecking eligibility (${eligible.length}).`
              : `These ${eligible.length} drafts will become public after NetLore rechecks them.`}</p>
              <label className="flex items-center gap-2"><input type="checkbox" checked={confirmed}
                onChange={(event) => confirm(event.target.checked)} />{associations ? "Confirm approval" : "Confirm publication"}</label>
              {!associations && <PublicationNote required={reasonRequired} value={reason} onChange={setReason} />}</Step>
            <Step title="Results"><Receipt result={receipt} /><div className="flex flex-wrap gap-3">
              <Link className="link" href="/admin/content?view=published">View published content</Link>
              <Link className="link" href="/admin/content?view=dependencies">Check dependencies</Link>
            </div></Step>
          </EditorialStepper>
          {step !== 4 && <Receipt result={receipt} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </div>;
}

