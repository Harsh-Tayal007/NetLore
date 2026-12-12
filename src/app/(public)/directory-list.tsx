import Link from "next/link";
import { categoryIdentity } from "../../components/category-identity";
import { DocHelp } from "../../components/ui/doc-help";
import { EmptyState } from "../../components/ui/empty-state";
import { ChipLink } from "../../components/ui/chip";
import { Icon } from "../../components/ui/icon";
import { InfoTip } from "../../components/ui/info-tip";
import { PageHero } from "../../components/ui/page-hero";
import { PageMessage } from "../../components/ui/page-message";
import { hueFor } from "../../components/ui/monogram";
import { Rail } from "../../components/ui/rail";
import { SlidingNav } from "../../components/ui/sliding-indicator";
import { archiveListHref } from "../../modules/archive/links";
import type { DirectoryOrder } from "../../modules/directory/input";
import type { DirectoryPage } from "../../modules/directory/repository";
import { PublicSearchForm } from "./public-search-form";
import { DirectorySort } from "./directory-sort";
import { EntryCard } from "./resource-card";

export function CategoryLink({ slug, name, href, count, active }: {
  slug: string; name: string; href: string; count?: number; active?: boolean;
}) {
  const { icon } = categoryIdentity(slug);
  return <Link href={href} className="category-tile glass-tile" data-hue={hueFor(slug)} aria-current={active ? "page" : undefined}
    title={name}>
    <span className="category-tile-icon"><Icon name={icon} size={18} /></span>
    <span className="min-w-0"><span className="category-name font-medium">{name}</span>
      {typeof count === "number" && <span className="text-meta text-ink-muted">{count} {count === 1 ? "resource" : "resources"}</span>}
    </span>
  </Link>;
}

export function DirectoryList({ page, title, path, filters, view }: {
  page: DirectoryPage; title: string; path: string; filters: { query: string; sort: DirectoryOrder; after?: string; invalidQuery: boolean };
  view?: "grid" | "compact";
}) {
  const { query, sort, invalidQuery } = filters;
  const category = path !== "/discover";
  const currentCategory = category ? path.slice("/categories/".length) : undefined;
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (sort === "recent") params.set("sort", sort);
  if (view) params.set("view", view);
  const href = (target: string, overrides: Record<string, string> = {}) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(overrides)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return next.size ? `${target}?${next}` : target;
  };
  const activeView = view ?? "grid";
  return <div className="directory-workspace space-y-5">
    <PageHero title={title} description={category ? "Browse published resources in this category and its subcategories." : "Find web resources with published descriptions and source evidence."} info={<InfoTip topic="discover.browsing" />}
      actions={<>
        <Link href="/discover/submit" prefetch={false} className="button button--primary"><Icon name="plus" size={17} />Submit a resource</Link>
        {!category && <Link href="/graph" prefetch={false} className="button button--ghost"><Icon name="activity" size={17} />Knowledge graph</Link>}
        <Link href={archiveListHref(query)} className="button button--ghost"><Icon name="archive" size={17} />
          {query ? "Search the Archive for this query" : "Browse the Archive"}
        </Link>
      </>} />
    <div className="glass directory-controls">
      <PublicSearchForm key={`${query}:${sort}`} path={path} query={query} invalidQuery={invalidQuery} className="directory-control-form"
        controls={<>{view && <input name="view" type="hidden" value={view} />}<DirectorySort order={sort} /></>} />
      <SlidingNav label="Result layout" className="segmented" active={activeView}>
        {(["grid", "compact"] as const).map((value) => {
          const selected = activeView === value;
          return <Link key={value} href={href(path, { view: value, after: filters.after ?? "" })} scroll={false} prefetch={false}
            aria-current={selected ? "page" : undefined} data-sliding-active={selected || undefined}>
            <Icon name={value === "grid" ? "grid" : "list"} size={16} />{value === "grid" ? "Grid" : "Compact"}
          </Link>;
        })}
      </SlidingNav>
    </div>
    {(category || page.categories.length > 0) && <Rail label="Categories">
      <CategoryLink slug="all" name="All resources" href={href("/discover")} active={!category} />
      {currentCategory && <CategoryLink slug={currentCategory} name={title} href={href(path)} active />}
      {page.categories.filter(({ slug }) => slug !== currentCategory).map(({ slug, name }) => <CategoryLink key={slug} slug={slug} name={name}
        href={href(`/categories/${slug}`)} count={page.categoryCounts?.[slug]} />)}
    </Rail>}
    <div className="directory-results-bar">
      <div>
        {query && <p>Results for <strong className="wrap-anywhere">{query}</strong>. <ChipLink href={href(path, { q: "" })}>Clear search</ChipLink></p>}
        <p className="text-meta text-ink-muted">{page.items.length} {page.items.length === 1 ? "resource" : "resources"} on this page</p>
      </div>
    </div>
    {page.items.length ? <ul className="directory-results" data-view={view ?? "grid"} aria-label="Published resources">
      {page.items.map((resource, index) => <li key={resource.id}>
        <EntryCard resource={resource} compact={activeView === "compact"} featured={activeView === "grid" && index === 0 && !query && !filters.invalidQuery}
          categorySuffix={params.size ? `?${params}` : ""} showCommunity />
      </li>)}
    </ul> : <EmptyState message={query ? "No published resources match this search." : "There are no published resources to show."}>
      {!query && <Link href={category ? "/discover" : "/discover/submit"} className="button">
        {category ? "Browse all resources" : "Submit a resource"}
      </Link>}
    </EmptyState>}
    {page.nextCursor && <Link href={href(path, { after: page.nextCursor })} className="button">Next page<Icon name="arrow" size={16} /></Link>}
    <DocHelp topic="discover.status-and-evidence" label="How to read status and evidence" />
  </div>;
}

export function DirectoryUnavailable() {
  return <PageMessage title="Directory temporarily unavailable" description="Published resources could not be loaded."
    action={<Link href="/" className="button">Go home</Link>} />;
}
