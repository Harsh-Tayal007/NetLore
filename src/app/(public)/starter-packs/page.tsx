import Link from "next/link";
import { StarterPackCards } from "../../../components/starter-pack";
import { FandomIdentity } from "../../../components/fandom-identity";
import { EmptyState } from "../../../components/ui/empty-state";
import { SectionHeader } from "../../../components/ui/section-header";
import { directoryMetadata } from "../../../modules/directory/pages";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";
import { packRecordKind, recordLabels } from "../../../modules/published-records";
import { packFilters } from "../../../modules/starter-packs/input";
import { listPacks, packFandoms, packTags } from "../../../modules/starter-packs/repository";

const path = "/starter-packs";
const description = "Curated guides to creators, fandoms, useful websites, and internet history.";
export const dynamic = "force-dynamic";
export async function generateMetadata({ searchParams }: PageProps<"/starter-packs">) {
  return directoryMetadata(path, "Starter packs", description, Object.keys(await searchParams).length > 0);
}

export default async function StarterPacks({ searchParams }: PageProps<"/starter-packs">) {
  const filters = packFilters(await searchParams);
  const runtime = getAuthRuntime();
  const result = runtime && await Promise.all([listPacks(runtime.pool, filters), packTags(runtime.pool), packFandoms(runtime.pool)]).catch(() => null);
  const { query, tag, fandom, kind, after } = filters;
  const filtered = Boolean(query || tag || fandom || kind || after);
  const url = (cursor?: string) => {
    const params = new URLSearchParams();
    for (const [key,value] of Object.entries({ q: query, tag, fandom, kind, after: cursor })) if (value) params.set(key,value);
    return params.size ? path + "?" + params : path;
  };
  return <div className="fandom-workspace liquid-workspace space-y-5">
    <FandomIdentity title="Starter packs" description={description} category="starter-pack" />
    {result ? <>
      <form action={path} role="search" aria-label="Starter packs" className="archive-filterbar glass-filterbar">
        <label>Search packs<input name="q" type="search" maxLength={120} defaultValue={query} className="input" /></label>
        <label>Fandom<select name="fandom" className="input" defaultValue={fandom ?? ""}><option value="">All fandoms</option>
          {result[2].map(({ slug, title }) => <option key={slug} value={slug}>{title}</option>)}</select></label>
        <label>Tag<select name="tag" className="input" defaultValue={tag ?? ""}><option value="">All tags</option>
          {result[1].map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}</select></label>
        <label>Includes<select name="kind" className="input" defaultValue={kind ?? ""}><option value="">All record types</option>
          {packRecordKind.options.map((type) => <option key={type} value={type}>{recordLabels[type]}</option>)}</select></label>
        <button className="button button--primary">Apply filters</button>
        {(query || fandom || tag || kind) && <Link href={path} className="button button--ghost">Clear</Link>}
      </form>
      <section className="space-y-3" aria-labelledby="browse-packs">
        <SectionHeader id="browse-packs" title="Browse starter packs" />
        {result[0].rows.length ? <StarterPackCards packs={result[0].rows} /> : <EmptyState message={filtered
          ? "No published packs match this view." : "Starter packs will appear here after editorial review."}>
            <Link className="button" href={filtered ? path : "/discover"}>{filtered ? "Reset pack filters" : "Browse resources"}</Link>
          </EmptyState>}
      </section>
      {(after || result[0].next) && <nav className="archive-filterbar" aria-label="Starter pack pages">
        {after && <Link className="button" href={url()}>First page</Link>}
        {result[0].next && <Link className="button" href={url(result[0].next)}>Next page</Link>}
      </nav>}
    </> : <EmptyState message="Starter packs are temporarily unavailable." />}
  </div>;
}
