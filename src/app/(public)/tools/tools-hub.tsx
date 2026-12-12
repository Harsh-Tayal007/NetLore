"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "../../../components/ui/button";
import { Card } from "../../../components/ui/card";
import { DocHelp } from "../../../components/ui/doc-help";
import { DotPattern } from "../../../components/ui/dot-pattern";
import { EmptyState } from "../../../components/ui/empty-state";
import { Icon } from "../../../components/ui/icon";
import { InfoTip } from "../../../components/ui/info-tip";
import { PageHeader } from "../../../components/ui/page-header";
import { SpotlightCard } from "../../../components/ui/spotlight-card";
import { SearchField } from "../../../components/ui/search-field";
import { ToolArtwork, toolCategories, utilityCatalog, type ToolCategory, type ToolPresentation } from "./tool-presentation";

const featuredSlugs = ["url-cleaner", "timestamp-converter", "ratio-calculator"];

function UtilityCard({ tool, enabled, featured }: { tool: ToolPresentation; enabled: boolean; featured?: boolean }) {
  const Surface = featured ? SpotlightCard : Card;
  return <Surface as="article" className="utility-card interactive-surface">
    <Link href={tool.href} prefetch={tool.execution === "browser" ? undefined : false} className="utility-card-link">
      <ToolArtwork tool={tool} />
      <div className="utility-card-copy">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-subhead font-semibold">{tool.title}</h3><Icon name="arrow" size={17} />
        </div>
        <p className="text-meta text-ink-muted">{tool.description}</p>
        <span className="utility-execution" data-unavailable={tool.execution !== "browser" && !enabled || undefined}>
          {tool.execution === "browser" ? "Runs in your browser" : enabled ? "Approved network observations" : "Network checker unavailable"}
        </span>
      </div>
    </Link>
  </Surface>;
}

export function ToolsHub({ enabled }: { enabled: boolean }) {
  const [input, setInput] = useState("");
  const [category, setCategory] = useState<ToolCategory>();
  const query = input.trim();
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = utilityCatalog.filter((tool) => {
    const text = `${tool.title} ${tool.description} ${toolCategories[tool.category]}`.toLowerCase();
    return (!category || tool.category === category) && terms.every((term) => text.includes(term));
  });
  const showFeatured = !query && !category;
  const featured = showFeatured ? matches.filter(({ slug }) => featuredSlugs.includes(slug)) : [];
  const rest = showFeatured ? matches.filter(({ slug }) => !featuredSlugs.includes(slug)) : matches;
  const groups = (Object.entries(toolCategories) as [ToolCategory,string][]).map(([id,label])=>({ id,label,tools:rest.filter((tool)=>tool.category===id) }))
    .filter(({ tools })=>tools.length>0);
  return <div className="utilities-hub space-y-6">
    <Card as="section" variant="raised" className="utilities-masthead experience-panel grid gap-4">
      <DotPattern />
      <PageHeader title="Tools" description="Work with links, bookmarks, timestamps, and text. Find public records and approved network observations."
        info={<InfoTip topic="tools.overview" />} />
      <div role="search" aria-label="Find a tool" className="utility-search">
        <SearchField label="Find a tool" id="find-tool" maxLength={80} value={input}
          onChange={(event) => setInput(event.currentTarget.value)} />
      </div>
      <div role="group" aria-label="Tool categories" className="utility-categories">
        <button type="button" className="directory-tab" aria-pressed={!category} onClick={() => setCategory(undefined)}>All tools</button>
        {(Object.entries(toolCategories) as [ToolCategory, string][]).map(([id, label]) =>
          <button type="button" key={id} className="directory-tab" aria-pressed={id === category} onClick={() => setCategory(id)}>{label}</button>)}
      </div>
    </Card>
    {featured.length > 0 && <section aria-labelledby="featured-utilities" className="space-y-3">
      <h2 id="featured-utilities" className="home-section-title">Featured utilities</h2>
      <ul className="utility-grid utility-grid--featured" role="list">{featured.map((tool) =>
        <li key={tool.slug}><UtilityCard tool={tool} featured enabled={enabled} /></li>)}</ul>
    </section>}
    {!showFeatured && <span role="status" className="sr-only">{rest.length} matching utilities</span>}
    {groups.map(({ id,label,tools })=><section key={id} aria-labelledby={`utility-group-${id}`} className="space-y-3">
      <h2 id={`utility-group-${id}`} className="home-section-title">{label}</h2>
      <ul className="utility-grid" role="list">{tools.map((tool) => <li key={tool.slug}><UtilityCard tool={tool} enabled={enabled} /></li>)}</ul>
    </section>)}
    {!groups.length && <EmptyState message="No utilities match these filters."><Button onClick={() => { setCategory(undefined); setInput(""); }}>Clear filters</Button></EmptyState>}
    <DocHelp topic="tools.overview" />
  </div>;
}
