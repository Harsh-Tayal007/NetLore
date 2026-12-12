import Link from "next/link";
import { publicSearchTargets, SearchResults } from "../../../components/search-results";
import { EmptyState } from "../../../components/ui/empty-state";
import { PageHeader } from "../../../components/ui/page-header";
import { currentContributor } from "../../../modules/contributors/session";
import { platforms } from "../../../modules/creators/input";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";
import { publicSearchFilters, publicSearchKinds } from "../../../modules/search/input";
import { personalOptions } from "../../../modules/search/personal";
import { searchPublic } from "../../../modules/search/public";
import { PersonalSearchForm } from "./personal-form";

export const metadata = { title:"Search | NetLore", robots:{ index:false,follow:true } };
export const dynamic = "force-dynamic";
const path = "/search";
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const query = await searchParams;
  const personal = query.mode==="personal";
  const runtime = getAuthRuntime();
  const session = personal && await currentContributor();
  const options = session && await personalOptions(session.runtime.db,session.userId).catch(() => null);
  const filterInput = Object.fromEntries(Object.keys(publicSearchFilters.shape).map((key) => [key,query[key] || undefined]));
  const filters = publicSearchFilters.safeParse({ ...filterInput,q:filterInput.q ?? "",page:filterInput.page ?? 1 }).data;
  const triggered = Object.values(filterInput).some(Boolean);
  const results = !personal && runtime && triggered && filters && await searchPublic(runtime.pool,filters).catch(() => null);
  function pageLink(page: number) {
    const params = new URLSearchParams();
    for (const [key,value] of Object.entries({ ...filters,page })) if (value) params.set(key,String(value));
    return path+"?"+params;
  }
  const hasAdvancedFilters = !!(filters?.fandom || filters?.category || filters?.tag || filters?.platform ||
    filters?.since || filters?.precision || filters?.availability);
  return <div className="liquid-workspace space-y-5">
    <PageHeader title="Search NetLore" />
    <nav className="fandom-tabs" aria-label="Search scope">
      <Link href={path} aria-current={!personal ? "page" : undefined}>Public discovery</Link>
      <Link href="/graph" prefetch={false}>Knowledge graph</Link>
      <Link prefetch={false} href={path+"?mode=personal"} aria-current={personal ? "page" : undefined}>My workspace</Link>
    </nav>
    {personal ? session
      ? options ? <PersonalSearchForm options={options} /> : <EmptyState message="Personal search is temporarily unavailable." />
      : <p><Link className="text-link underline" href="/login">Sign in</Link> to search your private workspace.</p>
    : <>
      <form action={path} className="liquid-search" role="search" aria-label="Published records">
        <div className="liquid-search-primary">
          <label>Search terms<input type="search" className="input" name="q" defaultValue={filters?.q} maxLength={120} /></label>
          <label>Record type<select className="input" name="kind" defaultValue={filters?.kind ?? ""}>
            <option value="">All published records</option>
            {publicSearchKinds.map((kind) => <option key={kind} value={kind}>{publicSearchTargets[kind].label}</option>)}
          </select></label>
        </div>
        <details open={hasAdvancedFilters}>
          <summary>Advanced filters</summary>
          <div className="liquid-search-fields">
            <label>Fandom slug<input className="input" name="fandom" defaultValue={filters?.fandom} maxLength={80} /></label>
            <label>Category slug<input className="input" name="category" defaultValue={filters?.category} maxLength={80} /></label>
            <label>Tag<input className="input" name="tag" defaultValue={filters?.tag} maxLength={120} /></label>
            <label>Creator platform<select className="input" name="platform" defaultValue={filters?.platform ?? ""}>
              <option value="">Any platform</option>{platforms.map((value) => <option key={value}>{value}</option>)}</select></label>
            <label>Published since<input className="input" type="date" name="since" defaultValue={filters?.since} /></label>
            <label>Archive date precision<select className="input" name="precision" defaultValue={filters?.precision ?? ""}>
              <option value="">Any precision</option>{["day","month","year","unknown"].map((value) => <option key={value}>{value}</option>)}</select></label>
            <label>Resource availability<select className="input" name="availability" defaultValue={filters?.availability ?? ""}>
              <option value="">Any status</option>{["up","degraded","blocked","redirected","gone","unknown"].map((value) => <option key={value}>{value}</option>)}</select></label>
          </div>
        </details>
        <div className="flex flex-wrap items-center gap-2">
          <button className="button button--primary">Search published records</button>
          {triggered && <Link className="button button--ghost" href={path}>Clear</Link>}
        </div>
      </form>
      {!filters ? <p role="status">Check the search terms and filters.</p>
        : triggered ? results ? <section className="space-y-3" aria-label="Published results">
          <h2 className="text-section font-semibold">Published results · {results.rows.length} shown</h2>
          <SearchResults rows={results.rows} />
          <nav className="flex flex-wrap gap-2" aria-label="Search pages">
            {filters.page>1 && <Link className="button" href={pageLink(filters.page-1)}>Previous page</Link>}
            {results.next && <Link className="button" href={pageLink(filters.page+1)}>Next page</Link>}
          </nav>
        </section> : <EmptyState message="Public search is temporarily unavailable." /> : null}
    </>}
  </div>;
}
