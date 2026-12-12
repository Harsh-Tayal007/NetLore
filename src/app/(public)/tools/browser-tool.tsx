"use client";

import { useState } from "react";
import { Button } from "../../../components/ui/button";
import { CopyButton } from "../../../components/ui/copy-button";
import { Field } from "../../../components/ui/field";
import { loadParameters } from "../../../modules/tools/local-links";
import { browserToolConfig,type BrowserResult } from "./browser-tool-config";
import type { BrowserToolSlug } from "./catalog";
import { SaveToolLink } from "./save-tool-link";
import { ToolWorkspace } from "./tool-workspace";

function download(result: BrowserResult) {
  const type = result.qr ? "image/svg+xml" : "application/octet-stream";
  const url = URL.createObjectURL(new Blob([result.fileText ?? result.text],{ type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = result.name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url),1000);
}

function ToolResults({ result,signedIn }: { result: BrowserResult; signedIn: boolean }) {
  const [selected,setSelected] = useState(result.save?.[0] ?? "");
  const rows = result.diff;
  const code = result.qr;
  const output = result.fileText ?? result.text;
  return <div className="space-y-3 min-w-0">
    {result.note && <p role="status" className="text-meta text-ink-muted">{result.note}</p>}
    {code && <svg className="mx-auto block h-auto w-64 max-w-full rounded-control bg-white" viewBox={`0 0 ${code.size} ${code.size}`}
      role="img" aria-label="QR code for the result URL" shapeRendering="crispEdges">
      <rect width={code.size} height={code.size} fill="white" /><path d={code.path} fill="black" />
    </svg>}
    {rows?.length ? <ol aria-label="Line differences" className="max-h-96 overflow-auto rounded-control border border-rule font-mono text-meta">
      {rows.map(({ kind,text },index) => <li key={index} className={`flex gap-2 px-2 py-1 ${kind === "removed" ? "bg-surface-2 text-bad" : kind === "added" ? "bg-surface-2 text-ok" : ""}`}>
        <span aria-hidden="true">{kind === "removed" ? "−" : kind === "added" ? "+" : " "}</span>
        <span className="sr-only">{kind === "same" ? "Unchanged" : kind} </span><span className="min-w-0 whitespace-pre-wrap wrap-anywhere">{text}</span>
      </li>)}
    </ol> : <pre className="max-h-96 overflow-auto rounded-control border border-rule p-2 text-meta whitespace-pre-wrap wrap-anywhere">{result.text || "Empty result"}</pre>}
    {result.lookup && <div className="space-y-2">
      <p className="text-meta text-ink-muted">Opening the calendar sends the cleaned public address to the Internet Archive.</p>
      <a href={result.lookup} className="button" target="_blank" rel="noreferrer">Open Wayback calendar</a>
    </div>}
    {(result.save?.length ?? 0)>1 && <Field label="Choose a result to save">
      <select className="input min-w-0 w-full" value={selected} onChange={(event) => setSelected(event.currentTarget.value)}>
        {result.save?.map((url)=><option value={url} key={url}>{url}</option>)}
      </select>
    </Field>}
    <div className="flex flex-wrap items-center gap-2">
      {result.text && <CopyButton label={code ? "encoded URL" : "tool result"} value={code ? result.text : output} text={code ? "Copy URL" : "Copy result"} />}
      {output && <Button onClick={() => download(result)}>{code ? "Download SVG" : "Download"}</Button>}
      {selected && <SaveToolLink key={selected} value={selected} signedIn={signedIn} />}
    </div>
  </div>;
}

export function BrowserTool({ slug,signedIn }: { slug: BrowserToolSlug; signedIn: boolean }) {
  const config = browserToolConfig[slug];
  const initial = Object.fromEntries(config.fields.map(({ name,initial })=>[name,initial ?? ""]));
  const [values,setValues] = useState(initial);
  const [result,setResult] = useState<BrowserResult>();
  const [error,setError] = useState("");
  const [run,setRun] = useState(0);

  function update(next: Record<string,string>) {
    setValues(next);
    setResult(undefined);
    setError("");
  }

  return <ToolWorkspace form={<form method="post" className="grid gap-3" onSubmit={(event) => {
    event.preventDefault();
    setResult(undefined);
    setError("");
    try {
      if (config.fields.some(({ name,limit })=>values[name].length>limit)) throw new Error("Shorten the input to the listed limit.");
      setResult(config.run(values));
      setRun((revision)=>revision+1);
    } catch (reason) {
      setError(reason instanceof URIError ? "The input has malformed URL escapes or invalid Unicode." :
        reason instanceof SyntaxError && slug === "json-formatter" ? "Invalid JSON. Check punctuation, quoted keys, and trailing commas." :
        reason instanceof Error ? reason.message : "Check the input and try again.");
    }
  }}>
    {config.fields.map(({ name,label,choices,type,limit,required })=><Field label={label} key={name}>
      {choices ? <select value={values[name]} className="input w-full" onChange={(event)=>update({ ...values,[name]:event.currentTarget.value })}>
        {Object.entries(choices).map(([id,title])=><option value={id} key={id}>{title}</option>)}
      </select> : type === "textarea" ? <textarea rows={5} className="input w-full font-mono" spellCheck={false} autoComplete="off"
        maxLength={limit} value={values[name]} onChange={(event)=>update({ ...values,[name]:event.currentTarget.value })} />
        : <input type={type ?? "text"} required={required} maxLength={limit} className="input w-full" spellCheck={false} autoComplete="off"
          value={values[name]} onChange={(event)=>update({ ...values,[name]:event.currentTarget.value })} />}
    </Field>)}
    {slug === "url-parameters" && <Button onClick={() => {
      const parameters = loadParameters(values.url);
      if (parameters === null) {
        setResult(undefined);
        setError("Load a valid URL with up to 100 parameters. Names with equals signs or fields with line breaks cannot be loaded into this editor.");
      } else update({ ...values,parameters });
    }}>Load current parameters</Button>}
    <div className="flex flex-wrap gap-2">
      <Button kind="primary" type="submit">{slug === "qr-generator" ? "Generate QR" : slug === "url-parameters" || slug === "utm-builder" ? "Build URL" : "Process"}</Button>
      <Button kind="ghost" onClick={()=>update({ ...initial,...config.example })}>Try an example</Button>
      <Button kind="ghost" onClick={()=>update(Object.fromEntries(config.fields.map(({ name,choices })=>[name,choices ? values[name] : ""])))}>Clear input</Button>
      <Button kind="ghost" onClick={()=>update(initial)}>Reset</Button>
    </div>
  </form>}>
    <p role="status" className="sr-only">{result ? "Result ready." : ""}</p>
    {error ? <p role="alert" className="text-bad wrap-anywhere">{error}</p> : result ? <ToolResults key={run} result={result} signedIn={signedIn} />
      : <p className="text-ink-muted">Results appear here after you run the tool.</p>}
  </ToolWorkspace>;
}
