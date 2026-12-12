"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Button } from "../../../components/ui/button";
import { Field } from "../../../components/ui/field";
import { StatusMark } from "../../../components/ui/status-mark";
import type { NetworkReport, NetworkTool as Tool } from "../../../modules/tools/network-report";
import { loadNetworkReport } from "./network-actions";
import { ToolWorkspace } from "./tool-workspace";

const notices = {
  idle: "Enter a published resource slug to see its latest check.",
  disabled: "Network checks are unavailable. Try again when the isolated fetch service is ready.",
  invalid: "Enter the last part of a resource’s NetLore address, such as mdn-web-docs.",
  missing: "No recent approved check is available for this resource.",
};

const traceNotes = {
  complete: "The last host returned a response.",
  approval_required: "The next destination has no current monitoring approval.",
  invalid_target: "The next destination failed validation.",
  limit: "The check reached the five-redirect limit.",
  loop: "The redirect chain would revisit a destination.",
  unavailable: "The check could not observe another response.",
};

const reasons = {
  http: "The host returned an HTTP response.",
  timeout: "The check timed out.",
  dns_failed: "DNS did not return a usable answer.",
  unreachable: "The service could not connect.",
  not_observed: "The check was stopped by the fetch policy.",
};

function Report({ tool, report }: { tool: Tool; report: NetworkReport }) {
  const { trace } = report;
  const checked = new Date(report.checkedAt).toISOString();
  return <>
    <p className="text-meta text-ink-muted">Checked <time dateTime={checked}>{checked.slice(0, 16).replace("T", " ")} UTC</time></p>
    {tool === "website-status" && <>
      <StatusMark status={report.status === null ? "unknown" : report.status < 300 ? "available" : "review"}
        label={report.status === null ? reasons[report.reason] : `HTTP ${report.status}`} />
      {report.latency !== null && <dl className="network-reading"><dt>Observation time</dt><dd>{report.latency} ms</dd></dl>}
    </>}
    {tool === "redirect-checker" && <>
      {trace.hops.length > 0 && <ol className="network-chain" aria-label="Observed HTTP responses">
        {trace.hops.map(({ host, status }, index) => <li key={index}>
          <span className="wrap-anywhere">{host ?? "Host withheld"}</span><span className="shrink-0">HTTP {status}</span>
        </li>)}
      </ol>}
      <p className="text-ink-muted">{traceNotes[trace.stop]}</p>
    </>}
    {tool === "website-metadata" && (trace.metadata
      ? <dl className="network-metadata wrap-anywhere">
        <div><dt className="font-semibold">Page title</dt><dd>{trace.metadata.title ?? "Unavailable"}</dd></div>
        <div><dt className="font-semibold">Description</dt><dd>{trace.metadata.description ?? "Unavailable"}</dd></div>
        <div><dt className="font-semibold">Media type</dt><dd>{trace.metadata.contentType ?? "Unavailable"}</dd></div>
      </dl>
      : <p className="text-ink-muted">No metadata was recorded. {traceNotes[trace.stop]}</p>)}
  </>;
}

export function NetworkTool({ tool }: { tool: Tool }) {
  const [result, action, pending] = useActionState(loadNetworkReport, { state: "idle" });
  return <ToolWorkspace form={
    <form action={action} className="grid gap-3">
      <Field label="Resource slug">
        <input name="slug" type="text" autoComplete="off" spellCheck={false} required maxLength={80} className="input"
          aria-describedby="network-tool-help" />
      </Field>
      <p id="network-tool-help" className="text-meta text-ink-muted">
        Find the slug at the end of a <Link href="/discover" className="text-link underline">Discover</Link> resource’s NetLore address.
      </p>
      <div><Button kind="primary" type="submit" disabled={pending}>{pending ? "Looking up…" : "Show latest check"}</Button></div>
    </form>
  }>
    <div aria-live="polite" aria-busy={pending} className="space-y-2">
      {result.state === "ready" ? <Report tool={tool} report={result.report} /> : <p className="text-ink-muted">{notices[result.state]}</p>}
    </div>
  </ToolWorkspace>;
}
