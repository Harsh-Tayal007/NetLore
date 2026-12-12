import { sql, type RawBuilder } from "kysely";
import { withOwner, type AppDb } from "../../db/database";
import { publicEditorialLinks } from "../public-relationships";
import { publishedSearchRecords } from "../search/public";
import type { SearchKind } from "../search/input";

type RecordKey = { kind: SearchKind; slug: string };
export type Recommendation = RecordKey & { title: string; reason: string };
export type RecommendationPreference = { personalized: boolean; dismissed: string[] };
export type PreferenceChange = { intent: "enable" | "disable" | "reset" } | { intent: "dismiss"; record: RecordKey };

export async function readRecommendationPreference(db: AppDb, owner: string): Promise<RecommendationPreference> {
  const { rows: [row] } = await sql<RecommendationPreference>`SELECT personalized,dismissed
    FROM public.recommendation_preference WHERE owner_id=${owner}`.execute(db);
  return row ?? { personalized: false, dismissed: [] };
}

export function changeRecommendationPreference(db: AppDb, owner: string, change: PreferenceChange) {
  return withOwner(db, owner, async (tx) => {
    if (change.intent === "dismiss") {
      const { kind, slug } = change.record;
      const key = `${kind}:${slug}`;
      const result = await sql`INSERT INTO public.recommendation_preference AS p (owner_id,dismissed)
        SELECT ${owner},ARRAY[${key}::text] WHERE EXISTS (
          SELECT FROM (${sql.raw(publishedSearchRecords)}) r WHERE (r.kind,r.slug)=(${kind},${slug})
        ) ON CONFLICT (owner_id) DO UPDATE SET dismissed=(ARRAY[${key}::text] || array_remove(p.dismissed,${key}))[1:50]`.execute(tx);
      return result.numAffectedRows === BigInt(1);
    }
    if (change.intent === "reset") {
      await sql`UPDATE public.recommendation_preference SET dismissed='{}' WHERE owner_id=${owner}`.execute(tx);
    } else {
      const enabled = change.intent === "enable";
      await sql`INSERT INTO public.recommendation_preference (owner_id,personalized) VALUES (${owner},${enabled})
        ON CONFLICT (owner_id) DO UPDATE SET personalized=excluded.personalized`.execute(tx);
    }
    return true;
  });
}

const emptySignals = sql`SELECT NULL::text,NULL::text,0 WHERE false`;
const emptyTopics = sql`SELECT NULL::text AS term WHERE false`;
const emptySaved = sql`SELECT NULL::text AS slug WHERE false`;

function rankRecommendations(db: AppDb, options: {
  excluded?: string[]; related?: RecordKey; owner?: string;
}) {
  const { owner, related, excluded = [] } = options;
  const privateCtes = owner ? sql`
    recent_bookmarks AS MATERIALIZED (
      SELECT id FROM public.bookmark WHERE owner_id=${owner} ORDER BY saved_at DESC,id LIMIT 40
    ), saved AS MATERIALIZED (
      SELECT r.slug,max(b.saved_at) AS last_saved FROM public.bookmark b
      JOIN public.private_url u ON (u.owner_id,u.id)=(b.owner_id,b.private_url_id)
      JOIN public.directory_resource r ON split_part(u.normalized_url,'#',1)=split_part(r.canonical_url,'#',1)
      WHERE b.owner_id=${owner} GROUP BY r.slug
    ), followed AS MATERIALIZED (
      SELECT f.slug FROM public.fandom_follow a JOIN public.fandom_catalog f ON f.id=a.community_id
      WHERE a.user_id=${owner} ORDER BY a.created_at DESC,a.community_id LIMIT 16
    ),
  ` : sql`saved AS (${emptySaved}),`;
  const signals: RawBuilder<unknown> = related ? sql`SELECT ${related.kind}::text,${related.slug}::text,100`
    : owner ? sql`SELECT 'fandom',slug,95 FROM followed UNION ALL SELECT 'resource',r.slug,80 FROM (
        SELECT slug FROM saved ORDER BY last_saved DESC,slug LIMIT 12
      ) r` : emptySignals;
  const privateTopics = owner ? sql`SELECT DISTINCT t.normalized_name AS term FROM recent_bookmarks b
    JOIN public.bookmark_tag a ON a.bookmark_id=b.id AND a.owner_id=${owner}
    JOIN public.personal_tag t ON (t.owner_id,t.id)=(a.owner_id,a.tag_id) ORDER BY term LIMIT 40` : emptyTopics;

  return sql<Recommendation>`WITH ${privateCtes}
    content AS NOT MATERIALIZED (${sql.raw(publishedSearchRecords)}),
    links(source_kind,source_slug,target_kind,target_slug,relation) AS NOT MATERIALIZED (${sql.raw(publicEditorialLinks)}),
    signals(kind,slug,weight) AS (${signals}),
    seeds AS MATERIALIZED (
      SELECT c.kind,c.slug,c.title,c.tags,c.tag_keys,c.categories,s.weight FROM signals s JOIN content c USING (kind,slug)
    ), neighbors(kind,slug,title,weight) AS MATERIALIZED (
      SELECT l.target_kind,l.target_slug,s.title,s.weight FROM seeds s JOIN links l ON (l.source_kind,l.source_slug)=(s.kind,s.slug)
      UNION ALL SELECT l.source_kind,l.source_slug,s.title,s.weight FROM seeds s JOIN links l ON (l.target_kind,l.target_slug)=(s.kind,s.slug)
    ), terms AS MATERIALIZED (
      SELECT DISTINCT regexp_replace(lower(normalize(term,NFC)),'[[:space:]-]+','-','g') AS key
      FROM (SELECT unnest(tags || tag_keys || categories) AS term FROM seeds UNION ALL SELECT term FROM (${privateTopics}) t) entries
      WHERE length(term)>1
    ), candidates AS (
      SELECT c.kind,c.slug,c.title,c.stamp,n.title AS related_title,
        COALESCE(n.weight,CASE WHEN EXISTS (
          SELECT 1 FROM unnest(c.tags || c.tag_keys || c.categories) t(term)
          JOIN terms ON terms.key=regexp_replace(lower(normalize(t.term,NFC)),'[[:space:]-]+','-','g')
        ) THEN 50 ELSE 0 END) AS score
      FROM content c LEFT JOIN LATERAL (SELECT title,weight FROM neighbors n WHERE (n.kind,n.slug)=(c.kind,c.slug)
        ORDER BY weight DESC,title LIMIT 1) n ON true
      WHERE NOT (c.kind || ':' || c.slug = ANY(${excluded}::text[]))
        AND NOT EXISTS (SELECT FROM seeds s WHERE (s.kind,s.slug)=(c.kind,c.slug))
        AND NOT (c.kind='resource' AND EXISTS (SELECT FROM saved WHERE saved.slug=c.slug))
    ), ranked AS (
      SELECT *, row_number() OVER (PARTITION BY kind ORDER BY score DESC,stamp DESC NULLS LAST,slug) AS type_rank
      FROM candidates WHERE (NOT ${Boolean(related)} OR score>0)
    )
    SELECT kind,slug,title,CASE WHEN related_title IS NOT NULL THEN 'Related to ' || related_title
      WHEN score>0 AND ${Boolean(related)} THEN 'Shares tags or categories'
      WHEN score>0 THEN 'Based on your interests' ELSE 'Published discovery' END AS reason
    FROM ranked ORDER BY (score>0) DESC,(type_rank=1) DESC,score DESC,stamp DESC NULLS LAST,kind,slug LIMIT 5`.execute(db)
    .then(({ rows }) => rows);
}

export function publicRecommendations(db: AppDb, related?: RecordKey, excluded?: string[]) {
  return rankRecommendations(db, { related, excluded });
}

export function ownerRecommendations(db: AppDb, owner: string) {
  return withOwner(db, owner, async (tx) => {
    const preference = await readRecommendationPreference(tx, owner);
    const records = await rankRecommendations(tx, { owner: preference.personalized ? owner : undefined, excluded: preference.dismissed });
    return { preference, records };
  });
}
