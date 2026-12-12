import Link from "next/link";
import { EmptyState } from "../../../components/ui/empty-state";
import { PageHeader } from "../../../components/ui/page-header";
import { reportTargets } from "../../../modules/moderation/input";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";
import { graphBase, graphHref, graphId, readGraphBranches } from "../../../modules/public-graph/model";
import { loadPublicGraph } from "../../../modules/public-graph/repository";
import { searchFilters, searchKinds } from "../../../modules/search/input";
import { searchCatalog } from "../../../modules/search/public";
import { GraphExplorer } from "./explorer";

export const metadata = { title: "Public Knowledge Graph | NetLore", robots: { index: false, follow: true } };
export const dynamic = "force-dynamic";

export default async function PublicGraphPage({ searchParams }: PageProps<"/graph">) {
  const { focus, expand, q, kind } = await searchParams;
  const filters = searchFilters.pick({ q: true, kind: true }).safeParse({ q: q ?? "", kind: kind || undefined });
  const branches = readGraphBranches(focus, expand);
  const runtime = getAuthRuntime();
  const [graph, searched] = await Promise.all([
    runtime && loadPublicGraph(runtime.pool, branches).catch(() => null),
    runtime && filters.success && filters.data.q
      ? searchCatalog(runtime.pool, { ...filters.data, page: 1 }).catch(() => null) : undefined,
  ]);
  const scope = graphHref(branches);
  return <div className="liquid-workspace space-y-4">
    <PageHeader title="Public Knowledge Graph" description="Explore editorial links between fandoms, creators, resources, Archive entries, and starter packs." />
    <form action={graphBase} className="archive-filterbar glass-filterbar" role="search" aria-label="Find a published record to focus">
      {branches.map((branch, index) => <input key={graphId(branch)} type="hidden" name={index ? "expand" : "focus"} value={graphId(branch)} />)}
      <label>Find a record<input className="input" type="search" name="q" maxLength={120} required defaultValue={filters.data?.q} /></label>
      <label>Search type<select className="input" name="kind" defaultValue={filters.data?.kind ?? ""}>
        <option value="">All record types</option>
        {searchKinds.map((type) => <option key={type} value={type}>{reportTargets[type].label}</option>)}
      </select></label>
      <button className="button button--primary" type="submit">Find records</button>
    </form>
    {!filters.success && <p role="status">Check the search terms and record type.</p>}
    {searched === null && <p role="status">Public search is temporarily unavailable.</p>}
    {searched && <section className="orbit-controls space-y-2" aria-labelledby="graph-matches">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-subhead font-semibold" id="graph-matches">Search matches</h2>
        <Link className="button" href={scope}>Clear search</Link>
      </div>
      {searched.rows.length ? <ul className="record-list">{searched.rows.map((row) => <li className="record-row" key={graphId(row)}>
        <Link className="record-title-link" href={graphHref([row])}>{row.title}</Link>
        <span className="text-meta text-ink-muted">{reportTargets[row.kind].label}</span>
      </li>)}</ul> : <p>No published records match your search.</p>}
      {searched.next && <p className="text-meta text-ink-muted">Refine your search to see other matches.</p>}
    </section>}
    {graph?.nodes.length ? <GraphExplorer key={scope} data={graph} branches={branches} />
      : <EmptyState message={!graph ? "The public graph is temporarily unavailable." : branches.length ? "This record is no longer available in the public graph." : "There are no published records to show."}>
        {branches.length > 0 && <Link className="button" href={graphBase}>Graph overview</Link>}
        {graph && branches.length === 0 && <Link className="button" href="/discover">Browse the directory</Link>}
      </EmptyState>}
  </div>;
}
