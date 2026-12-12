import Link from "next/link";
import { getAuthRuntime } from "../modules/platform/auth/runtime";
import { relatedCommunity } from "../modules/related-community";
import { publicRecommendations } from "../modules/recommendations/repository";
import type { SearchKind } from "../modules/search/input";
import { RecommendationList } from "./recommendation-list";
import { Card } from "./ui/card";
import { SectionHeader } from "./ui/section-header";

export async function RelatedCommunity({ kind, slug }: { kind: SearchKind; slug: string }) {
  const runtime = getAuthRuntime();
  if (!runtime) return null;
  const links = kind === "creator" || kind === "resource" || kind === "archive"
    ? await relatedCommunity(runtime.pool,kind,slug).catch(() => null) : null;
  const excluded = links ? [...links.creators.map(({ slug }) => `creator:${slug}`), ...links.packs.map(({ slug }) => `pack:${slug}`)] : [];
  const recommendations = await publicRecommendations(runtime.db, { kind, slug }, excluded).catch(() => []);
  return <>
  {links && excluded.length > 0 && <section className="space-y-2" aria-label="Related community records">
    <SectionHeader title="Related community records" />
    <Card className="grid gap-3 sm:grid-cols-2">
      {([{ label:"Creators", path:"/creators/", records:links.creators },
        { label:"Starter packs", path:"/starter-packs/", records:links.packs }] as const).map(({ label,path,records }) =>
        records.length>0 && <div className="min-w-0" key={path}>
          <h3 className="font-semibold">{label}</h3>
          <ul className="divide-y divide-rule">{records.map((record) => <li key={record.slug}>
            <Link className="record-title-link inline-flex items-center min-h-touch" href={path+record.slug}>{record.title}</Link>
          </li>)}</ul>
        </div>)}
    </Card>
  </section>}
  {recommendations.length > 0 && <section className="space-y-2" aria-label="Related discoveries">
    <SectionHeader title="Related discoveries" />
    <RecommendationList records={recommendations} />
  </section>}
  </>;
}
