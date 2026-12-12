import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Disclosure } from "../../../../components/ui/disclosure";
import { Card } from "../../../../components/ui/card";
import { DocHelp } from "../../../../components/ui/doc-help";
import { EmptyState } from "../../../../components/ui/empty-state";
import { Icon } from "../../../../components/ui/icon";
import { InfoTip } from "../../../../components/ui/info-tip";
import { PageHeader } from "../../../../components/ui/page-header";
import { isNetworkTool, networkTools } from "../../../../modules/tools/network-report";
import { currentContributor } from "../../../../modules/contributors/session";
import { networkToolsAvailable } from "../network-runtime";
import { NetworkTool } from "../network-tool";
import { bookmarkOutputTools, isBrowserTool, isToolSlug, tools } from "../catalog";
import { BookmarkFileTool, TimestampTool, UrlTool } from "../tool-forms";
import { BrowserTool } from "../browser-tool";
import { Calculator } from "../calculators";
import { ToolIndex } from "../tool-index";
import { ToolArtwork, toolPresentation, utilityCatalog, type ToolPresentation } from "../tool-presentation";

type Props = { params: Promise<{ slug: string }> };

function ToolHeading({ tool }: { tool: ToolPresentation }) {
  return <>
    <Link href="/tools" className="record-title-link inline-flex min-h-touch items-center gap-2">Back to Tools</Link>
    <Card as="section" className="tool-page-banner" variant="raised">
      <ToolArtwork tool={tool} />
      <PageHeader title={tool.title} description={tool.description} info={<InfoTip topic={tool.docs} />} />
    </Card>
  </>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const network = isNetworkTool(slug);
  const tool = network ? networkTools[slug] : isToolSlug(slug) ? tools[slug] : notFound();
  const origin = process.env.APP_ORIGIN || "http://127.0.0.1:3000";
  return {
    title: `${tool.title} | NetLore`, description: tool.description,
    alternates: { canonical: new URL(`/tools/${slug}`, origin) },
    ...(network && !await networkToolsAvailable() && { robots: { index: false } }),
  };
}

export default async function ToolPage({ params }: Props) {
  const { slug } = await params;
  if (isNetworkTool(slug)) {
    const enabled = await networkToolsAvailable();
    const tool = toolPresentation(slug);
    return <article className="utility-page space-y-5">
      <ToolHeading tool={tool} />
      {enabled ? <NetworkTool tool={slug} />
        : <EmptyState message="This tool is unavailable until an isolated network checker is online." />}
      <div className="utility-notes">
        <Disclosure label="How it works">
          <p>The monitoring worker checks approved published resources. To look up a result, use a slug from Discover, such as <code>mdn-web-docs</code>.</p>
        </Disclosure>
        <Disclosure label="Limits">
          <p>Results show checks from the last 36 hours. A redirect chain stops after five redirects or when the next destination lacks approval. Metadata comes from the first 64 KiB of the final HTML response.</p>
        </Disclosure>
        <Disclosure label="Privacy"><p>The lookup reads a published resource’s stored checks. Visitor inputs are not stored.</p></Disclosure>
      </div>
      <DocHelp topic={tool.docs} />
      <nav aria-label="Related network tools" className="space-y-2">
        <h2 className="text-section font-semibold">Related tools</h2>
        <ul className="divide-y divide-rule">
          {Object.entries(networkTools).filter(([other]) => other !== slug).map(([other, tool]) => <li key={other}>
            <Link href={`/tools/${other}`} className="record-title-link inline-flex min-h-touch items-center gap-2">
              <Icon name={toolPresentation(other as keyof typeof networkTools).icon} size={16} />{tool.title}</Link>
          </li>)}
        </ul>
      </nav>
    </article>;
  }
  if (!isToolSlug(slug)) notFound();
  const tool = tools[slug];
  const presentation = toolPresentation(slug);
  const related = utilityCatalog.flatMap((item) => item.category === presentation.category && item.slug !== slug && isToolSlug(item.slug) ? [item.slug] : []).slice(0,5);
  const signedIn = bookmarkOutputTools.has(slug) && Boolean(await currentContributor());
  return <article className="utility-page space-y-5">
    <ToolHeading tool={presentation} />
    {isBrowserTool(slug) ? <BrowserTool slug={slug} signedIn={signedIn} />
      : slug === "url-cleaner" ? <UrlTool signedIn={signedIn} /> : slug === "timestamp-converter" ? <TimestampTool />
      : slug === "ratio-calculator" ? <Calculator kind="ratio" /> : slug === "engagement-calculator" ? <Calculator kind="engagement" />
      : <BookmarkFileTool duplicates={slug === "duplicate-bookmarks"} />}
    <p className="utility-execution">Processing happens in your browser.</p>
    <div className="utility-notes">
      <DocHelp topic={presentation.docs} label="How it works"><p>{tool.method}</p><p className="wrap-anywhere">{tool.example}</p></DocHelp>
      <Disclosure label="Limits"><p>{tool.limits}</p></Disclosure>
      <Disclosure label="Privacy"><p>The tool processes data on your device. {bookmarkOutputTools.has(slug) && "Save to Library sends your selected URL to your signed-in Library only after you choose to save it."}
        {slug === "archive-lookup" && " Opening the calendar sends the cleaned public address to the Internet Archive."}</p></Disclosure>
    </div>
    {related.length > 0 && <nav aria-label="Related tools" className="space-y-2">
      <h2 className="text-section font-semibold">Related tools</h2>
      <ToolIndex slugs={related} compact />
    </nav>}
  </article>;
}
