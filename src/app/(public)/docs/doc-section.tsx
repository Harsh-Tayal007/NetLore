import Link from "next/link";
import type { DocSection as Section, DocSlug } from "../../../content/docs";
import { CopyButton } from "../../../components/ui/copy-button";
import { Disclosure } from "../../../components/ui/disclosure";
import { Card } from "../../../components/ui/card";
import { DocWorkflow } from "./doc-workflow";

export function DocSection({ item, slug, number }: { item: Section; slug: DocSlug; number: number }) {
  return <Card as="section" id={item.id} tabIndex={-1} className="doc-section space-y-4" aria-labelledby={`${item.id}-heading`}>
    <header className="flex items-start gap-2">
      <div className="min-w-0 flex-1 space-y-1">
        <h2 id={`${item.id}-heading`} className="flex items-baseline gap-2 text-section">
          <span className="doc-section-number" aria-hidden="true">{String(number).padStart(2, "0")}</span>
          <span>{item.title}</span>
        </h2>
        <p className="text-ink-muted">{item.summary}</p>
      </div>
      <CopyButton compact asLink label={`link to ${item.title}`} value={`/docs/${slug}#${item.id}`} />
    </header>
    {item.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
    {item.workflow && <DocWorkflow items={item.workflow} title={slug === "library" && item.id === "collections-tags" ? "Try a membership example" : undefined} />}
    {item.definitions && <dl className={slug === "library" && item.id === "collections-tags" ? "doc-definitions doc-comparison" : "doc-definitions"}>
      {item.definitions.map(({ title, detail }) => <div key={title} className="doc-definition">
        <dt className="font-medium">{title}</dt><dd>{detail}</dd>
      </div>)}
    </dl>}
    {item.formulas && <dl className="doc-callout" data-tone="info">
      {item.formulas.map(({ title, detail }) => <div key={title}>
        <dt className="text-meta font-semibold">{title}</dt><dd><code className="font-mono">{detail}</code></dd>
      </div>)}
    </dl>}
    {item.example && <div className="doc-callout" data-tone="info"><h3 className="font-semibold">Example</h3><p>{item.example}</p></div>}
    {item.steps && <Disclosure label="Step-by-step guide">
      <ol className="list-decimal space-y-1 pl-5">{item.steps.map((step) => <li key={step}>{step}</li>)}</ol>
    </Disclosure>}
    {item.limits && <Disclosure label="Limits">
      <ul className="list-disc space-y-1 pl-5">{item.limits.map((limit) => <li key={limit}>{limit}</li>)}</ul>
    </Disclosure>}
    <div className="doc-callout" data-tone={item.tone ?? "info"}>
      <h3 className="font-semibold">Privacy</h3><p>{item.privacy}</p>
    </div>
    {slug === "platform" && item.id === "privacy" && <Link href="/privacy" className="text-link underline">Privacy notice</Link>}
    {slug === "platform" && item.id === "terms" && <Link href="/terms" className="text-link underline">Prototype terms</Link>}
  </Card>;
}
