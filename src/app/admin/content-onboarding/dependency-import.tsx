"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useRef, useState } from "react";
import { Button, IconButton } from "../../../components/ui/button";
import { dependencyBatchLimit, dependencyRunLimit, nextDependencyBatch } from "../../../modules/fandoms/dependency-import";
import { previewEligibleDependencies, processDependencyBatch } from "./actions";
import { EditorialStepper, Step } from "./editorial-stepper";
import { lockEditorialRequest } from "./workflow-state";

type Plan = NonNullable<Awaited<ReturnType<typeof previewEligibleDependencies>>>;
type RecordResult = NonNullable<Awaited<ReturnType<typeof processDependencyBatch>>["records"]>[number];

const labels = { resources: "Resource drafts", creators: "Creator drafts", packs: "Starter Pack drafts", associations: "Proposed Fandom links",
  alternatives: "Resource alternative revisions", taxonomy: "Taxonomy", fandoms: "Fandom drafts", archive: "Archive drafts" };
const outcomes: Record<string, string> = { created: "Created", draft: "Already in review", reused: "Already linked", published: "Already published",
  pending: "Waiting", conflict: "Needs review", skipped: "Skipped", ready: "Still eligible" };

export function EligibleDependencyImport({ batch }: { batch: string }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [total, setTotal] = useState(0);
  const [results, setResults] = useState<RecordResult[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const lock = useRef(false);

  async function inspect() {
    setOpen(true);
    setStep(1);
    setResults([]);
    setPlan(null);
    setError("");
    setLoading(true);
    try {
      const current = await previewEligibleDependencies(batch);
      setPlan(current);
      if (!current) setError("The current plan is unavailable. Reload Content Studio and try again.");
    } catch {
      setError("The current plan is unavailable. Reload Content Studio and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function process() {
    if (!plan?.ready.length || !lockEditorialRequest(lock)) return;
    let current = plan;
    const unattempted = new Set(current.ready.map(({ id }) => id));
    setTotal(unattempted.size);
    setError("");
    setStep(2);
    try {
      for (let count = 0; count < dependencyRunLimit; count++) {
        const ids = nextDependencyBatch(current, unattempted);
        if (!ids.length) break;
        const batchResult = await processDependencyBatch(batch, ids, true);
        const records = batchResult.records;
        if (!records) {
          setError(batchResult.error);
          return;
        }
        setResults((previous) => [...previous, ...records]);
        for (const id of ids) unattempted.delete(id);
        setPlan(batchResult.plan);
        if (!batchResult.plan) {
          setError("The batch committed, but the remaining count could not be refreshed. Reopen the plan to resume.");
          return;
        }
        current = batchResult.plan;
      }
    } catch {
      setPlan(null);
      setError("The latest batch could not be confirmed. Reopen the plan to see what remains.");
    } finally {
      lock.current = false;
      setStep(3);
    }
  }

  const created = results.filter(({ state }) => state === "created").length;
  const failed = results.filter(({ state }) => state === "conflict").length;
  const running = step === 2;
  const progress = <div role="status" className="space-y-1">
    <p>{results.length} of {total} checked · {created} created · {failed} failed</p>
    <p>{plan ? `${plan.ready.length} still eligible · ${plan.waiting} waiting or need edits · ${plan.excluded} excluded`
      : "Current eligibility needs a fresh check."}</p>
  </div>;

  return <Dialog.Root open={open} onOpenChange={(value) => {
    if (value) void inspect();
    else if (!running && !loading) setOpen(false);
  }}>
    <Dialog.Trigger asChild><Button kind="primary">Process all eligible dependencies</Button></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog-panel site-search-dialog studio-dialog space-y-3" aria-busy={loading}>
        <header className="flex items-start justify-between gap-2">
          <Dialog.Title className="text-section font-semibold">Process eligible dependencies</Dialog.Title>
          <Dialog.Close asChild><IconButton icon="close" label="Close dependency import" disabled={running || loading} /></Dialog.Close>
        </header>
        <Dialog.Description>Prepare drafts and proposed links for editorial review.</Dialog.Description>
        <EditorialStepper step={step} showFooter={false} disableStepIndicators orientation="horizontal" frame={false}>
          <Step title="Confirm">
            {loading && <p role="status">Checking current eligibility…</p>}
            {plan && <div className="space-y-3">
              <p><strong>{plan.ready.length} eligible</strong> · {plan.waiting} waiting or need edits · {plan.excluded} excluded · {plan.conflicts} conflicts</p>
              {!!plan.ready.length && <>
                <ul className="list-disc pl-5">{Object.entries(labels).map(([module, label]) => {
                  const count = plan.ready.filter((row) => row.module === module).length;
                  return count > 0 && <li key={module}>{label} · {count}</li>;
                })}</ul>
                <p>Up to {dependencyBatchLimit} records per batch. Your existing limit of {dependencyRunLimit} staff batches per hour applies.</p>
                <Button kind="primary" onClick={() => { void process(); }}>Confirm draft import</Button>
              </>}
              {!plan.ready.length && <p>{plan.drafts > 0 ? <Link className="link" href={`/admin/content?view=review&batch=${batch}`}>
                Review imported drafts</Link> : "Resolve the remaining dependencies before importing."}</p>}
            </div>}
          </Step>
          <Step title="Progress"><div className="space-y-2"><p>Processing the confirmed selection…</p>{progress}</div></Step>
          <Step title="Results"><div className="space-y-3">
            {progress}
            {!!results.length && <details><summary>Record results</summary><ul className="list-disc pl-5">
              {results.map(({ id, title, state, detail }) => <li key={id}>{title} · {detail ?? outcomes[state] ?? state}</li>)}
            </ul></details>}
            <div className="flex flex-wrap gap-2">
              {!!(created || plan?.drafts) && <Link className="button button--primary"
                href={`/admin/content?view=review&batch=${batch}`}>Review imported drafts</Link>}
              {(!!plan?.ready.length || !!error) && <Button onClick={() => { void inspect(); }}>Refresh plan and resume</Button>}
            </div>
          </div></Step>
        </EditorialStepper>
        {error && <p role="status" className="staff-notice" data-tone="warning">{error}</p>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
