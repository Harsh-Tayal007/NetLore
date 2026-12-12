import Link from "next/link";
import { Card } from "../../../components/ui/card";
import { Icon } from "../../../components/ui/icon";
import { SpotlightCard } from "../../../components/ui/spotlight-card";
import { tools, type ToolSlug } from "./catalog";

export function ToolIndex({ slugs, compact = false }: { slugs: readonly ToolSlug[]; compact?: boolean }) {
  return <ul className={compact ? "divide-y divide-rule" : "grid gap-3 lg:grid-cols-2 [&_.card]:h-full"}>
    {slugs.map((slug, index) => {
      const ToolCard = index === 0 ? SpotlightCard : Card;
      return <li key={slug}>
        {compact ? <Link href={`/tools/${slug}`} className="record-title-link inline-flex min-h-touch items-center">{tools[slug].title}</Link>
        : <ToolCard className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span className="stat-icon"><Icon name="tools" size={16} /></span>
            <Link href={`/tools/${slug}`} className="record-title-link font-medium">{tools[slug].title}</Link>
          </div>
          <p className="text-meta">{tools[slug].description}</p>
          <p className="text-meta text-ink-muted">Runs in your browser</p>
        </ToolCard>}
      </li>;
    })}
  </ul>;
}
