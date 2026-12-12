import { sql } from "kysely";
import { withOwner, type AppDb } from "../../db/database";
import { listMutuals } from "../mutuals/repository";
import { collectionChoices } from "../library/organization";

type PersonalRecord = { id: string; title: string; detail: string; href: string };
const matches = (value: string) => "%" + value.toLowerCase().replace(/[\\%_]/g,"\\$&") + "%";

export function personalOptions(db: AppDb, owner: string) {
  return Promise.all([
    collectionChoices(db,owner),
    withOwner(db,owner,(tx) => tx.selectFrom("mutual_circle").select(["id","name as title"])
      .where("owner_id","=",owner).orderBy("name").limit(200).execute()),
  ]).then(([collections,circles]) => ({ collections,circles }));
}

export async function searchPersonal(db: AppDb, owner: string, { q,scope,collection,circle }: {
  q: string; scope: "all" | "library" | "mutuals"; collection: string; circle: string;
}) {
  const pattern = matches(q);
  const [library,mutuals,reminders] = await Promise.all([
    scope!=="mutuals" && withOwner(db,owner,async (tx) => (await sql<PersonalRecord>`
      SELECT * FROM (
        SELECT b.id,coalesce(b.title,u.host) AS title,u.host AS detail,'/library?bookmark='||b.id AS href
        FROM public.bookmark b JOIN public.private_url u ON (u.owner_id,u.id)=(b.owner_id,b.private_url_id)
        WHERE b.owner_id=${owner} AND (${collection}='' OR EXISTS (SELECT FROM public.collection_item i
            WHERE i.owner_id=b.owner_id AND i.bookmark_id=b.id AND i.collection_id::text=${collection}))
          AND (lower(normalize(concat_ws(' ',b.title,b.note,u.host),NFC)) LIKE ${pattern}
             OR EXISTS (SELECT FROM public.bookmark_tag a JOIN public.personal_tag t ON (t.owner_id,t.id)=(a.owner_id,a.tag_id)
               WHERE a.owner_id=b.owner_id AND a.bookmark_id=b.id AND lower(normalize(t.name,NFC)) LIKE ${pattern}))
        UNION ALL SELECT c.id,c.title,'Collection','/library/collections/'||c.id FROM public.collection c
          WHERE c.owner_id=${owner} AND (${collection}='' OR c.id::text=${collection})
            AND lower(normalize(c.title,NFC)) LIKE ${pattern}
      ) result ORDER BY (lower(normalize(title,NFC))=lower(${q})) DESC,title,id LIMIT 21`.execute(tx)).rows),
    scope!=="library" && listMutuals(db,owner,{ query:q,circle:circle || undefined }),
    scope!=="library" && withOwner(db,owner,async (tx) => (await sql<PersonalRecord>`
      SELECT * FROM (
        SELECT c.id,c.name AS title,'Circle' AS detail,'/mutuals?circle='||c.id AS href
        FROM public.mutual_circle c WHERE c.owner_id=${owner} AND (${circle}='' OR c.id::text=${circle})
          AND lower(normalize(c.name,NFC)) LIKE ${pattern}
        UNION ALL SELECT r.id,r.title,'Reminder','/mutuals/'||r.contact_id
        FROM public.mutual_reminder r JOIN public.mutual_contact c ON (c.owner_id,c.id)=(r.owner_id,r.contact_id)
        WHERE r.owner_id=${owner} AND r.state='scheduled' AND c.archived_at IS NULL AND lower(normalize(r.title,NFC)) LIKE ${pattern}
          AND (${circle}='' OR EXISTS (SELECT FROM public.mutual_circle_member m
            WHERE (m.owner_id,m.contact_id)=(r.owner_id,r.contact_id) AND m.circle_id::text=${circle}))
      ) result ORDER BY title,id LIMIT 10`.execute(tx)).rows),
  ]);
  return {
    library: library ? library.slice(0,20) : [],
    mutuals: mutuals ? mutuals.entries.slice(0,20).map(({ id,nickname,display_name,handle }) => ({
      id,title:nickname ?? display_name ?? "Contact",detail:handle ?? "Contact",href:"/mutuals/"+id,
    })) : [],
    related: reminders || [],
    limited: Boolean(library && library.length>20 || mutuals && (mutuals.entries.length>20 || mutuals.next)),
  };
}
