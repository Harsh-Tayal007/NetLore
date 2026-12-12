import { sql } from "kysely";
import { withOwner, type AppDb } from "../../db/database";

export const orbitContactLimit = 32;
export const orbitReferencesPerKind = 20;
export type OrbitKind = "owner" | "contact" | "account" | "circle" | "fandom" | "tag" | "bookmark" | "creator" | "memory";
type Contact = { id: string; label: string; status: string };
type Reference = { contact_id: string; key: string; label: string; kind: Exclude<OrbitKind,"owner"|"contact">; platform: string | null };
export type OrbitNode = { id: string; kind: OrbitKind; label: string; contact?: string; platform?: string | null; status?: string };
export type OrbitEdge = { id: string; source: string; target: string; kind: OrbitKind };
export type OrbitGraph = { nodes: OrbitNode[]; edges: OrbitEdge[]; truncated: boolean };

export function orbitGraph(contacts: Contact[], references: Reference[], truncated: boolean): OrbitGraph {
  const nodes = new Map<string,OrbitNode>([["owner",{ id:"owner", kind:"owner", label:"You" }]]);
  const edges = new Map<string,OrbitEdge>();
  function connect(source: string, target: string, kind: OrbitKind) {
    const id = source + ">" + target;
    edges.set(id,{ id,source,target,kind });
  }
  for (const row of contacts) {
    const id = "contact:" + row.id;
    nodes.set(id,{ id,kind:"contact",label:row.label,contact:row.id,status:row.status });
    connect("owner",id,"contact");
  }
  for (const row of references) {
    const source = "contact:" + row.contact_id;
    if (!nodes.has(source)) continue;
    const id = row.kind + ":" + row.key;
    nodes.set(id,{ id,kind:row.kind,label:row.label,platform:row.platform });
    connect(source,id,row.kind);
  }
  return { nodes:[...nodes.values()],edges:[...edges.values()],truncated };
}

export async function readOrbit(db: AppDb, owner: string, focus?: string) {
  return withOwner(db,owner,async (tx) => {
    let query = tx.selectFrom("mutual_contact").select(["id","relationship as status"])
      .select(sql<string>`coalesce(nickname,display_name)`.as("label")).where("owner_id","=",owner);
    if (focus) query = query.where("id","=",focus);
    else query = query.where("archived_at","is",null);
    const contacts = await query.orderBy("updated_at","desc").orderBy("id","desc").limit(orbitContactLimit+1).execute();
    if (!contacts.length) return orbitGraph([],[],false);
    const visible = contacts.slice(0,orbitContactLimit);
    const ids = visible.map(({id})=>id);
    const {rows} = await sql<Reference & { rank: number }>`
      WITH contacts AS (
        SELECT id, owner_id, creator_slug FROM public.mutual_contact WHERE owner_id=${owner} AND id=ANY(${ids}::uuid[])
      ), links AS (
        SELECT c.id contact_id, a.id::text key, coalesce(a.handle,a.label,a.platform) label, 'account' kind,a.platform
        FROM contacts c JOIN public.mutual_account a ON (a.contact_id,a.owner_id)=(c.id,c.owner_id)
        UNION ALL
        SELECT c.id,r.id::text,r.name,'circle',NULL
        FROM contacts c JOIN public.mutual_circle_member m ON (m.contact_id,m.owner_id)=(c.id,c.owner_id)
        JOIN public.mutual_circle r ON (r.id,r.owner_id)=(m.circle_id,m.owner_id)
        UNION ALL
        SELECT c.id,f.id::text,f.title,'fandom',NULL
        FROM contacts c JOIN public.mutual_fandom m ON (m.contact_id,m.owner_id)=(c.id,c.owner_id)
        JOIN public.fandom_catalog f ON f.id=m.fandom_id
        UNION ALL
        SELECT c.id,t.id::text,t.name,'tag',NULL
        FROM contacts c JOIN public.mutual_tag_assignment m ON (m.contact_id,m.owner_id)=(c.id,c.owner_id)
        JOIN public.mutual_tag t ON (t.id,t.owner_id)=(m.tag_id,m.owner_id)
        UNION ALL
        SELECT c.id,b.id::text,coalesce(b.title,b.original_url),'bookmark',NULL
        FROM contacts c JOIN public.mutual_bookmark m ON (m.contact_id,m.owner_id)=(c.id,c.owner_id)
        JOIN public.bookmark b ON (b.id,b.owner_id)=(m.bookmark_id,m.owner_id)
        UNION ALL
        SELECT c.id,p.slug,p.title,'creator',NULL
        FROM contacts c JOIN public.creator_catalog p ON p.slug=c.creator_slug
        UNION ALL
        SELECT c.id,h.id::text,coalesce(h.handle,h.display_name,h.nickname,'Identity observation'),'memory',NULL
        FROM contacts c JOIN public.mutual_identity_observation h ON (h.contact_id,h.owner_id)=(c.id,c.owner_id)
      ), numbered AS (
        SELECT *,row_number() OVER(PARTITION BY kind ORDER BY contact_id,key)::int AS rank FROM links
      )
      SELECT * FROM numbered WHERE rank<=${orbitReferencesPerKind+1} ORDER BY kind,rank
    `.execute(tx);
    return orbitGraph(visible,rows.filter(({rank})=>rank<=orbitReferencesPerKind),
      contacts.length>orbitContactLimit || rows.some(({rank})=>rank>orbitReferencesPerKind));
  });
}
