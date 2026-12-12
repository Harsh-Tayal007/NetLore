import Link from "next/link";
import { docFor, docGroups, startingTopics, topicFor } from "../../../content/docs";
import { Card } from "../../../components/ui/card";
import { DotPattern } from "../../../components/ui/dot-pattern";
import { Icon } from "../../../components/ui/icon";
import { PageHeader } from "../../../components/ui/page-header";
import { SectionHeader } from "../../../components/ui/section-header";
import { directoryMetadata } from "../../../modules/directory/pages";
import { DocSearch } from "./doc-search";
import { moduleIcons } from "./module-nav";

export function generateMetadata() {
  return directoryMetadata("/docs", "Documentation", "How to use NetLore’s directory, private library, tools, and account controls.");
}

export default function DocsIndex() {
  return <div className="handbook-home space-y-7">
    <Card as="section" variant="raised" className="experience-panel grid gap-4">
      <DotPattern />
      <PageHeader title="NetLore handbook" editorial description="Learn how to save links, evaluate sources, and contribute to the directory." />
      <DocSearch />
    </Card>
    <section className="space-y-3" aria-labelledby="doc-start">
      <SectionHeader id="doc-start" title="Get started" />
      <div className="doc-card-grid">
        {startingTopics.map((key) => {
          const topic = topicFor(key);
          return <Card key={key}>
            <Link className="doc-card-link" href={topic.href} scroll={false}>
              <span className="doc-card-title font-semibold">{topic.title}</span>
              <span className="text-meta text-ink-muted">{topic.summary}</span>
            </Link>
          </Card>;
        })}
      </div>
    </section>
    {docGroups.map(({ title, modules }) => <section key={title} className="space-y-3" aria-label={title}>
      <SectionHeader title={title} />
      <div className="doc-card-grid">
        {modules.map((slug) => {
          const entry = docFor(slug);
          if (!entry) return null;
          return <Card key={slug} className="handbook-module" data-module={slug}>
            <Link href={`/docs/${slug}`} className="doc-card-link">
              <span className="handbook-module-art" aria-hidden="true"><DotPattern /><Icon name={moduleIcons[slug]} size={30} /></span>
              <span className="doc-card-title font-semibold">{entry.title}</span>
              <span className="text-meta text-ink-muted">{entry.summary}</span>
            </Link>
          </Card>;
        })}
      </div>
    </section>)}
    <Card as="section" variant="subtle" className="space-y-2" aria-labelledby="doc-open-netlore">
      <SectionHeader id="doc-open-netlore" title="Open NetLore" />
      <div className="flex flex-wrap gap-2">
        <Link className="button" href="/library" prefetch={false}>Library</Link>
        <Link className="button" href="/discover">Discover</Link>
        <Link className="button" href="/tools">Tools</Link>
      </div>
    </Card>
  </div>;
}
