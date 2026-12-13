"use client";

import { useEffect, useRef, useState } from "react";
import { BookmarkFormatSelect } from "../../../../components/bookmark-format-select";
import { Button } from "../../../../components/ui/button";
import { WorkflowSteps } from "../../../../components/ui/workflow-steps";
import { formats, type DuplicatePolicy, type ImportCounts, type TransferFormat, type TransferIssue } from "../../../../modules/library/transfer-data";

type Preview = ImportCounts & { id: string };
type InvalidFile = { rows: number; errors: number; issues: TransferIssue[] };

export function ImportForm({ limitMiB }: { limitMiB: number }) {
  const [file, setFile] = useState<File>();
  const [format, setFormat] = useState<TransferFormat>("json");
  const [policy, setPolicy] = useState<DuplicatePolicy>("skip");
  const [preview, setPreview] = useState<Preview>();
  const [receipt, setReceipt] = useState<ImportCounts>();
  const [invalid, setInvalid] = useState<InvalidFile>();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const stageTitle = useRef<HTMLHeadingElement>(null);
  const [moved, setMoved] = useState(false);
  const step = receipt ? 2 : preview ? 1 : 0;

  useEffect(() => {
    if (moved) stageTitle.current?.focus();
  }, [moved, step]);

  function clear() {
    setPreview(undefined);
    setReceipt(undefined);
    setInvalid(undefined);
    setMessage("");
  }

  async function send(key?: string) {
    if (pending || !file) return;
    if (file.size > limitMiB * 1024 * 1024) {
      setMessage(`Files must be at most ${limitMiB} MiB.`);
      return;
    }
    setPending(true);
    setMessage("");
    setInvalid(undefined);
    try {
      const headers = new Headers({ "Content-Type": "application/octet-stream", "X-NetLore-Format": format, "X-NetLore-Policy": policy });
      if (key) headers.set("X-NetLore-Import-Key", key);
      const response = await fetch("/library/import/file", { method: "POST", body: file, headers });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409 || !key) setPreview(undefined);
        if (result.issues) setInvalid(result);
        else setMessage(result.message ?? "The file could not be imported.");
      } else if (key) {
        setPreview(undefined);
        setReceipt({ rows: result.rows, duplicates: result.duplicates });
        setMoved(true);
      } else {
        setPreview(result);
        setMoved(true);
      }
    } catch {
      setMessage("Could not reach NetLore. Try again.");
    } finally {
      setPending(false);
    }
  }

  return <div className="import-workflow space-y-4">
    <WorkflowSteps labels={["Choose file", "Review and confirm", "Results"]} current={step} />
    <h3 ref={stageTitle} tabIndex={-1} className="font-display text-subhead font-semibold">
      {receipt ? "Import complete" : preview ? "Review validated file" : "Choose a bookmark file"}
    </h3>
    <fieldset disabled={pending} hidden={step !== 0} className={step === 0 ? "grid gap-3" : "hidden"}>
      <BookmarkFormatSelect label="File format" value={format} onChange={(value) => { setFormat(value); clear(); }} />
      <label className="grid gap-1">Bookmark file
        <input className="min-h-touch max-w-full file:mr-3 file:rounded-control file:border file:border-control-border file:bg-surface file:px-3 file:py-2"
          ref={fileInput} type="file" accept=".json,.csv,.html,.htm" onChange={(event) => { setFile(event.currentTarget.files?.[0]); clear(); }} />
      </label>
      <label className="grid gap-1">Duplicate bookmarks
        <select className="input" value={policy}
          onChange={(event) => { setPolicy(event.currentTarget.value === "merge" ? "merge" : "skip"); clear(); }}>
          <option value="skip">Skip duplicates</option>
          <option value="merge">Merge tags, folders, and missing text</option>
        </select>
      </label>
    </fieldset>
    {step === 0 && <Button kind="primary" disabled={!file || pending} onClick={() => void send()}>Validate and preview</Button>}
    {preview && <div className="space-y-3">
      <p className="wrap-anywhere font-medium">{file?.name} · {formats[format]}</p>
      <dl className="import-metrics">
        <div><dt>Bookmark rows</dt><dd>{preview.rows}</dd></div>
        <div><dt>Duplicates</dt><dd>{preview.duplicates}</dd></div>
        <div><dt>Validation errors</dt><dd>0</dd></div>
      </dl>
      <p className="text-meta text-ink-muted">{policy === "skip" ? "Duplicate rows will be skipped." : "Duplicate tags, folders, and missing text will be merged."} Preview valid for 24 hours.</p>
      <div className="flex flex-wrap gap-2">
        <Button kind="ghost" disabled={pending} onClick={clear}>Back to file and options</Button>
        <Button kind="primary" disabled={pending} onClick={() => void send(preview.id)}>Commit import</Button>
      </div>
    </div>}
    {receipt && <div className="space-y-3">
      <dl className="import-metrics">
        <div><dt>Added</dt><dd>{receipt.rows - receipt.duplicates}</dd></div>
        <div><dt>{policy === "skip" ? "Duplicate rows skipped" : "Duplicate rows merged"}</dt><dd>{receipt.duplicates}</dd></div>
      </dl>
      <Button onClick={() => { clear(); setFile(undefined); if (fileInput.current) fileInput.current.value = ""; }}>Import another file</Button>
    </div>}
    <div aria-live="polite" className="space-y-2">
      {pending && <p>{preview ? "Processing file…" : "Preparing preview…"}</p>}
      {message && <p>{message}</p>}
      {invalid && <>
        <p>{invalid.rows} bookmark rows, {invalid.errors} validation errors. Correct the file before importing.</p>
        <ul className="list-disc pl-5">{invalid.issues.map(({ location, message }, index) => <li key={index}>{location} — {message}</li>)}</ul>
      </>}
    </div>
  </div>;
}
