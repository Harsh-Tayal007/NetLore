import Link from "next/link";
import { CreatorCards } from "../../../components/creator-profile";
import { FandomIdentity } from "../../../components/fandom-identity";
import { EmptyState } from "../../../components/ui/empty-state";
import { InfoTip } from "../../../components/ui/info-tip";
import { directorySlug } from "../../../modules/directory/input";
import { directoryMetadata } from "../../../modules/directory/pages";
import { classifications, platforms } from "../../../modules/creators/input";
import { creatorFacets,listCreators } from "../../../modules/creators/repository";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";

const description = "Discover manually curated public creator accounts and their editorial sources.";
export async function generateMetadata({ searchParams }: PageProps<"/creators">) {
  return directoryMetadata("/creators","Creator Directory",description,Object.keys(await searchParams).length>0);
}
export default async function CreatorDirectory({ searchParams }: PageProps<"/creators">) {
  const params = await searchParams;
  const field = (key: string) => typeof params[key] === "string" ? params[key].trim().slice(0,120) : "";
  const query = field("q"), platform = field("platform"), fandom = field("fandom"), classification = field("classification"), tag = field("tag");
  const recent = params.sort === "recent", compact = params.layout === "compact", after = directorySlug.safeParse(params.after).data;
  const filtered = Boolean(query || platform || fandom || classification || tag || after);
  const runtime = getAuthRuntime();
  const data = runtime && await Promise.all([
    listCreators(runtime.pool,{ query,platform:platform || undefined,fandom:fandom || undefined,classification:classification || undefined,tag:tag || undefined,after,recent }),
    creatorFacets(runtime.pool),
  ]).catch(() => null);
  const options = (name: string,label: string,value: string,items: { key: string; label: string }[]) =>
    <label className="grid gap-1">{label}<select className="input" name={name} defaultValue={value}>
      <option value="">All</option>{value && !items.some((item) => item.key===value) && <option value={value}>{value}</option>}
      {items.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>;
  return <div className="fandom-workspace liquid-workspace space-y-4">
    <FandomIdentity title="Creator Directory" description={description} category="creators" info={<InfoTip topic="creators.discovery" />} />
    <form className="fandom-appearance-fields" action="/creators">
      <label className="grid gap-1">Search creators<input className="input" name="q" defaultValue={query} maxLength={120} /></label>
      {options("platform","Platform",platform,platforms.map((key) => ({ key,label:key })))}
      {options("fandom","Fandom",fandom,(data?.[1].fandoms ?? []).map(({ slug,title }) => ({ key:slug,label:title })))}
      {options("classification","Classification",classification,classifications.map((key) => ({ key,label:key.replaceAll("-"," ") })))}
      {options("tag","Tag",tag,(data?.[1].tags ?? []).map((key) => ({ key,label:key })))}
      <label className="grid gap-1">Order<select className="input" name="sort" defaultValue={recent ? "recent" : ""}><option value="">Slug order</option><option value="recent">Recently published · top 24</option></select></label>
      <label className="grid gap-1">Layout<select className="input" name="layout" defaultValue={compact ? "compact" : ""}><option value="">Visual</option><option value="compact">Compact</option></select></label>
      <div className="archive-filterbar"><button className="button button--primary">Apply filters</button><Link className="button" href="/creators">Reset</Link></div>
    </form>
    {!data ? <EmptyState message="Creator Directory is temporarily unavailable." /> : data[0].rows.length
      ? <CreatorCards entries={data[0].rows} compact={compact} /> : <EmptyState message={filtered
        ? "No published creators match this view." : "Creator profiles will appear here after editorial review."}>
          {filtered ? <Link className="button" href="/creators">Reset creator filters</Link>
            : <Link className="button" href="/fandoms">Browse fandoms</Link>}
        </EmptyState>}
    {!recent && data?.[0].next && <Link className="button" href={"/creators?" + new URLSearchParams({
      q:query,platform,fandom,classification,tag,layout:compact ? "compact" : "",after:data[0].next,
    })}>Next page</Link>}
  </div>;
}
