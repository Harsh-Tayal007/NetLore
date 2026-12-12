"use client";

import { useRef, useState } from "react";
import { BookmarkFormatSelect } from "../../../components/bookmark-format-select";
import { Button } from "../../../components/ui/button";
import { CopyButton } from "../../../components/ui/copy-button";
import { Icon } from "../../../components/ui/icon";
import { blankBookmark, decodeTransfer, emptyBundle, formats, MAX_FILE_BYTES, type TransferFormat, type TransferIssue } from "../../../modules/library/transfer-data";
import { duplicateGroups, ExportLimit, parseTransfer, serializeTransfer } from "../../../modules/library/transfer-formats";
import { convertTime, snowflakeId, type TimeInput } from "../../../modules/tools/local-time";
import { MAX_URL_BYTES, normalizePrivateUrl } from "../../../shared/private-url";
import { ResultValue } from "./result-value";
import { ToolWorkspace } from "./tool-workspace";
import { SaveToolLink } from "./save-tool-link";

export function UrlTool({ signedIn = false }: { signedIn?: boolean }) {
  const [value, setValue] = useState("");
  const [remove, setRemove] = useState(true);
  const [result, setResult] = useState<ReturnType<typeof normalizePrivateUrl>>();
  const remaining = result ? new URL(result.normalizedUrl).searchParams : null;
  const removed = result && remaining
    ? [...new Set(new URL(result.originalUrl).searchParams.keys())].filter((name) => !remaining.has(name))
    : [];

  return <ToolWorkspace form={
    <form method="post" noValidate className="grid gap-3" onSubmit={(event) => {
      event.preventDefault();
      setResult(normalizePrivateUrl(value.trim(), remove));
    }}>
      <label className="field"><span className="field-label">URL</span>
        <input type="url" autoComplete="off" spellCheck={false} maxLength={MAX_URL_BYTES} className="input" value={value}
          aria-describedby="url-tool-hint" onChange={(event) => { setValue(event.currentTarget.value); setResult(undefined); }} />
      </label>
      <p id="url-tool-hint" className="text-meta text-ink-muted">Enter a full HTTP or HTTPS address.</p>
      <label className="flex min-h-touch items-center gap-2">
        <input type="checkbox" checked={remove} onChange={(event) => { setRemove(event.currentTarget.checked); setResult(undefined); }} />
        Remove known tracking parameters
      </label>
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" type="submit">Compare URLs</Button>
        <Button kind="ghost" onClick={() => { setValue("https://Example.com/?utm_source=mail&issue=2"); setRemove(true); setResult(undefined); }}>
          Try an example
        </Button>
        <Button kind="ghost" onClick={() => { setValue(""); setResult(undefined); }}>Clear input</Button>
      </div>
    </form>}>
    <div aria-live="polite">
      {result === undefined && <p className="text-ink-muted">Compare a URL to see its cleaned version.</p>}
      {result === null && <p>Enter an absolute HTTP or HTTPS URL without credentials.</p>}
      {result && <div className="space-y-3">
        <dl className="utility-comparison wrap-anywhere">
          <ResultValue label="Original URL" value={result.originalUrl} />
          <ResultValue label="Cleaned URL" value={result.normalizedUrl} />
        </dl>
        <SaveToolLink key={result.normalizedUrl} value={result.normalizedUrl} signedIn={signedIn} />
        <div className="space-y-1">
          <p className="font-medium">{removed.length ? "Removed tracking parameters" : "No tracking parameters removed"}</p>
          {removed.length > 0 && <ul aria-label="Removed tracking parameters" className="utility-removed">
            {removed.map((name) => <li key={name}><code>{name}</code></li>)}
          </ul>}
        </div>
      </div>}
    </div>
  </ToolWorkspace>;
}

const timeKinds: Record<TimeInput, string> = { iso: "ISO timestamp with offset", seconds: "Unix seconds", milliseconds: "Unix milliseconds", snowflake: "X post URL or Snowflake ID" };

export function TimestampTool() {
  const [input, setInput] = useState("");
  const [kind, setKind] = useState<TimeInput>("iso");
  const [result, setResult] = useState<Date | null>();

  return <ToolWorkspace form={
    <form method="post" className="grid gap-3" onSubmit={(event) => { event.preventDefault(); setResult(convertTime(input, kind)); }}>
      <label className="field"><span className="field-label">Input format</span>
        <select className="input" value={kind} onChange={(event) => { setKind(event.currentTarget.value as TimeInput); setResult(undefined); }}>
          {Object.entries(timeKinds).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>
      <label className="field"><span className="field-label">Timestamp or ID</span>
        <input className="input" autoComplete="off" spellCheck={false} maxLength={kind === "snowflake" ? MAX_URL_BYTES : 40} value={input}
          aria-describedby="timestamp-tool-hint" onChange={(event) => { setInput(event.currentTarget.value); setResult(undefined); }} />
      </label>
      <p id="timestamp-tool-hint" className="text-meta text-ink-muted">{kind === "snowflake" ? "Enter a numeric ID or an X or Twitter status URL." : "For ISO timestamps, include a time zone offset or Z."}</p>
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" type="submit">Convert timestamp</Button>
        <Button kind="ghost" onClick={() => { setKind("seconds"); setInput("0"); setResult(undefined); }}>Try an example</Button>
      </div>
    </form>}>
    <div aria-live="polite">
      {result === undefined && <p className="text-ink-muted">Convert a timestamp to see UTC and your local time.</p>}
      {result === null && <p>Enter a valid value for the selected input format.</p>}
      {result && <dl className="utility-comparison">
        {kind === "snowflake" && <ResultValue label="X post ID" value={snowflakeId(input) ?? ""} />}
        <ResultValue label="UTC" value={result.toISOString()} />
        <ResultValue label="Local time" value={result.toLocaleString(undefined, { dateStyle: "full", timeStyle: "long" })} />
      </dl>}
    </div>
  </ToolWorkspace>;
}

type DuplicateGroup = { url: string; count: number; rows: { number: number; title: string | null; url: string }[] };

function DuplicateRows({ group }: { group: DuplicateGroup }) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(12);
  return <details className="utility-duplicate" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><code>{group.url}</code><span className="text-meta text-ink-muted">{group.count} rows</span></summary>
    {open && <div className="space-y-2 p-3">
      <ul className="space-y-2">{group.rows.slice(0, limit).map((row) => <li key={row.number} className="grid gap-1">
        <span className="font-medium">Row {row.number}{row.title ? ` · ${row.title}` : ""}</span>
        <code className="text-meta text-ink-muted">{row.url}</code>
      </li>)}</ul>
      {group.rows.length > limit && <Button kind="ghost" onClick={() => setLimit(limit + 12)}>Show more rows</Button>}
      <CopyButton value={group.url} label="normalized URL" />
    </div>}
  </details>;
}

export function BookmarkFileTool({ duplicates }: { duplicates: boolean }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [example, setExample] = useState(false);
  const [format, setFormat] = useState<TransferFormat>("html");
  const [target, setTarget] = useState<TransferFormat>("csv");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [issues, setIssues] = useState<TransferIssue[]>([]);
  const [groups, setGroups] = useState<DuplicateGroup[]>([]);
  const [visible, setVisible] = useState(50);
  const [download, setDownload] = useState<string>();

  function clear() {
    setMessage("");
    setIssues([]);
    setGroups([]);
    setDownload(undefined);
    setVisible(50);
  }

  async function processFile() {
    if (!file || pending) return;
    clear();
    if (file.size > MAX_FILE_BYTES) return setMessage("Files must be at most 5 MiB.");
    setPending(true);
    try {
      const source = decodeTransfer(await file.arrayBuffer());
      if (source === null) return setMessage("Choose a UTF-8 bookmark file.");
      const result = parseTransfer(source, format);
      if (!result.bundle) {
        setIssues(result.issues);
        return setMessage(`${result.errors} validation errors.`);
      }
      if (duplicates) {
        const groups: DuplicateGroup[] = duplicateGroups(result.bundle).map((group) => ({ ...group, rows: [] }));
        const matching = new Map(groups.map((group) => [group.url, group]));
        result.bundle.bookmarks.forEach(({ originalUrl, title }, index) => {
          const url = normalizePrivateUrl(originalUrl)?.normalizedUrl;
          if (url) matching.get(url)?.rows.push({ number: index + 1, title, url: originalUrl });
        });
        setGroups(groups);
        return setMessage(`${groups.length} duplicate groups in ${result.rows} bookmark rows.`);
      }
      setDownload(serializeTransfer(result.bundle, target));
      setMessage(`${result.rows} bookmark rows processed. Your download is ready.`);
    } catch (error) {
      setMessage(error instanceof ExportLimit ? error.message : "The bookmark file could not be processed.");
    } finally {
      setPending(false);
    }
  }

  function saveFile() {
    if (download === undefined) return;
    const url = URL.createObjectURL(new Blob([download], { type: "application/octet-stream" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `netlore-bookmarks.${target}`;
    link.click();
    setMessage(`Download requested for ${formats[target]}.`);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function loadExample() {
    const bundle = emptyBundle();
    bundle.bookmarks.push(blankBookmark("https://example.com/"), blankBookmark("https://example.com/?utm_source=example"));
    setFormat("json");
    setFile(new File([serializeTransfer(bundle, "json")], "example-bookmarks.json", { type: "application/json" }));
    setExample(true);
    if (fileInput.current) fileInput.current.value = "";
    clear();
  }

  return <ToolWorkspace form={
    <form method="post" onSubmit={(event) => { event.preventDefault(); void processFile(); }}>
      <fieldset className="grid gap-3" disabled={pending}>
        <BookmarkFormatSelect label="Input format" value={format} onChange={(value) => { setFormat(value); clear(); }} />
        <label className="field"><span className="field-label">Bookmark file</span>
          <input ref={fileInput} type="file" accept=".csv,.html,.htm,.json" aria-describedby="bookmark-tool-hint"
            className="min-h-touch max-w-full file:mr-3 file:rounded-control file:border file:border-control-border file:bg-surface file:px-3 file:py-2"
            onChange={(event) => { setFile(event.currentTarget.files?.[0]); setExample(false); clear(); }} />
        </label>
        <p id="bookmark-tool-hint" className="text-meta text-ink-muted">{example ? "Example file selected." : "Choose a file up to 5 MiB."}</p>
        {!duplicates && <BookmarkFormatSelect label="Output format" value={target} onChange={(value) => { setTarget(value); clear(); }} />}
        <div className="flex flex-wrap gap-2">
          <Button kind="primary" type="submit" disabled={!file}>{duplicates ? "Find duplicates" : "Convert file"}</Button>
          <Button kind="ghost" onClick={loadExample}>Try an example</Button>
        </div>
      </fieldset>
    </form>}>
    <p role="status">{pending ? "Reading bookmark file…" : message ||
      (duplicates ? "Process a bookmark file to see matching groups." : "Convert a bookmark file to prepare a download.")}</p>
    {download !== undefined && <div className="space-y-3">
      <p className="utility-format-flow"><span>{formats[format]}</span><Icon name="arrow" size={18} /><span>{formats[target]}</span></p>
      <div className="flex flex-wrap gap-2">
      <Button onClick={saveFile}>Download converted file</Button>
      <CopyButton value={download} label="converted file contents" />
      </div>
    </div>}
    {issues.length > 0 && <ul className="list-disc pl-5">{issues.map(({ location, message }, index) => <li key={index}>{location} — {message}</li>)}</ul>}
    {groups.length > 0 && <ul className="space-y-2 wrap-anywhere">
      {groups.slice(0, visible).map((group) => <li key={group.url}><DuplicateRows group={group} /></li>)}
    </ul>}
    {groups.length > visible && <Button onClick={() => setVisible(visible + 50)}>Show more groups</Button>}
  </ToolWorkspace>;
}
