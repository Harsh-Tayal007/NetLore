import { sql, type Selectable, type Transaction } from "kysely";
import { withOwner, type AppDb, type Database } from "../../db/database";
import { normalizedCommunityName } from "../community-names";
import type { IdentityObservation, MutualAccountInput, MutualDetails } from "./input";

export type MutualContact = Selectable<Database["mutual_contact"]>;
export type MutualAttachment =
  | { kind: "circle" | "bookmark"; id: string }
  | { kind: "fandom" | "creator"; slug: string }
  | { kind: "tag"; name: string };

type OwnerTransaction = Transaction<Database>;
const normalizedLike = (value: string) => "%" + value.normalize("NFC").toLowerCase().replace(/[\\%_]/g, "\\$&") + "%";

export function listMutuals(db: AppDb, owner: string, filters: {
  query: string; circle?: string; fandom?: string; platform?: string; favorite?: boolean; after?: string; tag?: string;
  sort?: "recent" | "name" | "added";
  archived?: boolean;
}) {
  return withOwner(db, owner, async (tx) => {
    let query = tx.selectFrom("mutual_contact as c").select(["c.id", "c.nickname", "c.display_name", "c.recognition", "c.favorite", "c.relationship"])
      .where("c.owner_id", "=", owner)
      .where("c.archived_at", filters.archived ? "is not" : "is", null);
    const ordering = filters.sort === "name" ? sql`lower(coalesce(c.nickname,c.display_name))`
      : filters.sort === "added" ? sql`c.created_at` : sql`c.updated_at`;
    const earlier = filters.sort === "name" ? "asc" : "desc";
    if (filters.after) {
      const previous = filters.sort === "name" ? sql`lower(coalesce(p.nickname,p.display_name))`
        : filters.sort === "added" ? sql`p.created_at` : sql`p.updated_at`;
      const operator = filters.sort === "name" ? sql`>` : sql`<`;
      query = query.where(sql<boolean>`(${ordering},c.id) ${operator} (SELECT ${previous},p.id
        FROM public.mutual_contact p WHERE p.owner_id=${owner} AND p.id=${filters.after}::uuid)`);
    }
    if (filters.favorite) query = query.where("c.favorite", "=", true);
    if (filters.query) {
      const pattern = normalizedLike(filters.query);
      query = query.where(sql<boolean>`(
        lower(normalize(concat_ws(' ',c.nickname,c.display_name,c.recognition,c.notes,c.follow_reason,c.discovery), NFC)) LIKE ${pattern}
        OR EXISTS (SELECT FROM public.mutual_account a WHERE a.owner_id=c.owner_id AND a.contact_id=c.id
                   AND lower(normalize(concat_ws(' ',a.handle,a.url,a.label), NFC)) LIKE ${pattern})
        OR EXISTS (SELECT FROM public.mutual_tag_assignment a JOIN public.mutual_tag t ON (t.id,t.owner_id)=(a.tag_id,a.owner_id)
                   WHERE a.owner_id=c.owner_id AND a.contact_id=c.id AND t.lookup LIKE ${pattern})
        OR EXISTS (SELECT FROM public.mutual_identity_observation h WHERE h.owner_id=c.owner_id AND h.contact_id=c.id
                   AND lower(normalize(concat_ws(' ',h.nickname,h.display_name,h.handle,h.profile_url,h.avatar_description,h.recognition),NFC)) LIKE ${pattern})
        OR EXISTS (SELECT FROM public.mutual_circle_member m JOIN public.mutual_circle r ON (r.id,r.owner_id)=(m.circle_id,m.owner_id)
                   WHERE m.owner_id=c.owner_id AND m.contact_id=c.id AND lower(r.name) LIKE ${pattern})
        OR EXISTS (SELECT FROM public.mutual_fandom m JOIN public.fandom_catalog f ON f.id=m.fandom_id
                   WHERE m.owner_id=c.owner_id AND m.contact_id=c.id AND lower(f.title) LIKE ${pattern})
      )`);
    }
    if (filters.circle) query = query.where(sql<boolean>`EXISTS (
      SELECT FROM public.mutual_circle_member a WHERE a.owner_id=c.owner_id AND a.contact_id=c.id AND a.circle_id=${filters.circle}::uuid)`);
    if (filters.platform) query = query.where(sql<boolean>`EXISTS (
      SELECT FROM public.mutual_account a WHERE a.owner_id=c.owner_id AND a.contact_id=c.id AND a.platform=${filters.platform})`);
    if (filters.fandom) query = query.where(sql<boolean>`EXISTS (
      SELECT FROM public.mutual_fandom a JOIN public.fandom_catalog f ON f.id=a.fandom_id
      WHERE a.owner_id=c.owner_id AND a.contact_id=c.id AND f.slug=${filters.fandom})`);
    if (filters.tag) query = query.where(sql<boolean>`EXISTS (SELECT FROM public.mutual_tag_assignment a
      WHERE a.owner_id=c.owner_id AND a.contact_id=c.id AND a.tag_id=${filters.tag}::uuid)`);
    const entries = await query
      .select(sql<string | null>`(SELECT coalesce(a.handle,a.label) FROM public.mutual_account a
        WHERE a.owner_id=c.owner_id AND a.contact_id=c.id ORDER BY a.is_primary DESC,a.id LIMIT 1)`.as("handle"))
      .select(sql<string | null>`(SELECT a.platform FROM public.mutual_account a
        WHERE a.owner_id=c.owner_id AND a.contact_id=c.id ORDER BY a.is_primary DESC,a.id LIMIT 1)`.as("platform"))
      .select(sql<string[]>`ARRAY(SELECT r.name FROM public.mutual_circle_member m JOIN public.mutual_circle r
        ON (r.id,r.owner_id)=(m.circle_id,m.owner_id) WHERE m.owner_id=c.owner_id AND m.contact_id=c.id ORDER BY r.name LIMIT 3)`.as("circleNames"))
      .select(sql<string[]>`ARRAY(SELECT f.title FROM public.mutual_fandom m JOIN public.fandom_catalog f ON f.id=m.fandom_id
        WHERE m.owner_id=c.owner_id AND m.contact_id=c.id ORDER BY f.title LIMIT 3)`.as("fandomNames"))
      .orderBy(ordering, earlier).orderBy("c.id", earlier).limit(25).execute();
    const [circles, fandoms, tags, stats] = await Promise.all([
      tx.selectFrom("mutual_circle").where("owner_id", "=", owner).select(["id", "name"]).orderBy("name").limit(200).execute(),
      tx.selectFrom("mutual_fandom as a").innerJoin("fandom_catalog as f", "f.id", "a.fandom_id").where("a.owner_id", "=", owner)
        .select(["f.title", "f.slug"]).distinct().orderBy("f.title").limit(200).execute(),
      tx.selectFrom("mutual_tag").select(["id","name"]).where("owner_id", "=", owner).orderBy("name").limit(200).execute(),
      sql<{ contacts: number; favorites: number; bookmarks: number; observations: number }>`SELECT
        (SELECT count(*)::int FROM public.mutual_contact WHERE owner_id=${owner} AND archived_at IS NULL) AS contacts,
        (SELECT count(*)::int FROM public.mutual_contact WHERE owner_id=${owner} AND archived_at IS NULL AND favorite) AS favorites,
        (SELECT count(DISTINCT bookmark_id)::int FROM public.mutual_bookmark WHERE owner_id=${owner}) AS bookmarks,
        (SELECT count(*)::int FROM public.mutual_identity_observation WHERE owner_id=${owner}
           AND recorded_at>=now()-INTERVAL '7 days') AS observations`.execute(tx),
    ]);
    return { entries: entries.slice(0, 24), next: entries.length > 24 ? entries[23].id : null, circles, fandoms, tags, stats: stats.rows[0] };
  });
}

export function readMutual(db: AppDb, owner: string, id: string) {
  return withOwner(db, owner, async (tx) => {
    const contact = await tx.selectFrom("mutual_contact").selectAll().where("owner_id", "=", owner).where("id", "=", id).executeTakeFirst();
    if (!contact) return null;
    const [accounts, circles, tags, fandoms, bookmarks, creator] = await Promise.all([
      tx.selectFrom("mutual_account").selectAll().where("owner_id", "=", owner).where("contact_id", "=", id)
        .orderBy("is_primary", "desc").orderBy("id").limit(40).execute(),
      tx.selectFrom("mutual_circle_member as a").innerJoin("mutual_circle as c", (join) => join.onRef("a.circle_id", "=", "c.id").onRef("a.owner_id", "=", "c.owner_id"))
        .select(["c.id", "c.name"]).where("a.owner_id", "=", owner).where("a.contact_id", "=", id).orderBy("c.name").limit(200).execute(),
      tx.selectFrom("mutual_tag_assignment as a").innerJoin("mutual_tag as t", (join) => join.onRef("a.tag_id", "=", "t.id").onRef("a.owner_id", "=", "t.owner_id"))
        .select(["t.id", "t.name"]).where("a.owner_id", "=", owner).where("a.contact_id", "=", id).orderBy("t.name").limit(100).execute(),
      tx.selectFrom("mutual_fandom as a").leftJoin("fandom_catalog as f", "a.fandom_id", "f.id").select(["a.fandom_id", "f.slug", "f.title"])
        .where("a.owner_id", "=", owner).where("a.contact_id", "=", id).orderBy("f.title").limit(200).execute(),
      tx.selectFrom("mutual_bookmark as a").innerJoin("bookmark as b", (join) => join.onRef("a.bookmark_id", "=", "b.id").onRef("a.owner_id", "=", "b.owner_id"))
        .select(["b.id", "b.title", "b.original_url"]).where("a.owner_id", "=", owner).where("a.contact_id", "=", id)
        .orderBy("b.title").limit(200).execute(),
      contact.creator_slug
        ? tx.selectFrom("creator_catalog").select(["slug", "title"]).where("slug", "=", contact.creator_slug).executeTakeFirst()
        : undefined,
    ]);
    return { contact, accounts, circles, tags, fandoms, bookmarks, creator };
  });
}

function lockContact(tx: OwnerTransaction, owner: string, contact: string) {
  return tx.selectFrom("mutual_contact").select("id").where("owner_id", "=", owner).where("id", "=", contact).forUpdate().executeTakeFirst();
}

async function attach(tx: OwnerTransaction, owner: string, contact: string, item: MutualAttachment) {
  const link = { owner_id: owner, contact_id: contact };
  switch (item.kind) {
    case "circle":
      await tx.insertInto("mutual_circle_member").values({ ...link, circle_id: item.id }).onConflict((c) => c.doNothing()).execute();
      return true;
    case "bookmark":
      await tx.insertInto("mutual_bookmark").values({ ...link, bookmark_id: item.id }).onConflict((c) => c.doNothing()).execute();
      return true;
    case "fandom": {
      const fandom = await tx.selectFrom("fandom_catalog").select("id").where("slug", "=", item.slug).executeTakeFirst();
      if (!fandom) return false;
      await tx.insertInto("mutual_fandom").values({ ...link, fandom_id: fandom.id }).onConflict((c) => c.doNothing()).execute();
      return true;
    }
    case "creator":
      await tx.updateTable("mutual_contact").set({ creator_slug: item.slug, version: sql`version + 1`, updated_at: sql`clock_timestamp()` })
        .where("id", "=", contact).where("owner_id", "=", owner).execute();
      return true;
    case "tag": {
      const lookup = normalizedCommunityName(item.name);
      await tx.insertInto("mutual_tag").values({ owner_id: owner, name: item.name, lookup }).onConflict((c) => c.doNothing()).execute();
      const tag = await tx.selectFrom("mutual_tag").select("id").where("owner_id", "=", owner).where("lookup", "=", lookup).executeTakeFirstOrThrow();
      await tx.insertInto("mutual_tag_assignment").values({ ...link, tag_id: tag.id }).onConflict((c) => c.doNothing()).execute();
      return true;
    }
  }
}

export function createMutual(db: AppDb, owner: string, details: MutualDetails, account?: MutualAccountInput, fandom?: string, circle?: string) {
  return withOwner(db, owner, async (tx) => {
    if (fandom && !await tx.selectFrom("fandom_catalog").select("slug").where("slug", "=", fandom).executeTakeFirst()) return null;
    const { id } = await tx.insertInto("mutual_contact").values({ ...details, creator_slug: null, owner_id: owner }).returning("id").executeTakeFirstOrThrow();
    if (account) await tx.insertInto("mutual_account").values({ ...account, owner_id: owner, contact_id: id, is_primary: true }).execute();
    if (fandom && !await attach(tx, owner, id, { kind: "fandom", slug: fandom })) throw new Error("Fandom no longer eligible.");
    if (circle) await attach(tx, owner, id, { kind: "circle", id: circle });
    return id;
  });
}

export function editMutual(db: AppDb, owner: string, id: string, version: number, details: MutualDetails) {
  return withOwner(db, owner, async (tx) => Boolean(await tx.updateTable("mutual_contact")
    .set({ ...details, version: sql`version + 1`, updated_at: sql`clock_timestamp()` }).where("owner_id", "=", owner)
    .where("id", "=", id).where("version", "=", version).returning("id").executeTakeFirst()));
}

export function deleteMutual(db: AppDb, owner: string, id: string) {
  return withOwner(db, owner, async (tx) => Boolean(await tx.deleteFrom("mutual_contact").where("owner_id", "=", owner)
    .where("id", "=", id).returning("id").executeTakeFirst()));
}

export function setMutualAccount(db: AppDb, owner: string, contact: string, fields: MutualAccountInput, primary: boolean, account?: string) {
  return withOwner(db, owner, async (tx) => {
    if (!await lockContact(tx, owner, contact)) return false;
    const ownedAccounts = () => tx.selectFrom("mutual_account").where("owner_id", "=", owner).where("contact_id", "=", contact);
    const current = account ? await ownedAccounts().select("id").where("id", "=", account).executeTakeFirst() : null;
    if (account && !current) return false;
    if (!account && (await ownedAccounts().select("id").limit(40).execute()).length >= 40) return false;
    if (primary) await tx.updateTable("mutual_account").set({ is_primary: false }).where("contact_id", "=", contact)
      .where("owner_id", "=", owner).where("is_primary", "=", true).execute();
    if (account) await tx.updateTable("mutual_account").set({ ...fields, is_primary: primary }).where("contact_id", "=", contact)
      .where("owner_id", "=", owner).where("id", "=", account).execute();
    else await tx.insertInto("mutual_account").values({ ...fields, is_primary: primary, owner_id: owner, contact_id: contact }).execute();
    return true;
  });
}

export function removeMutualAccount(db: AppDb, owner: string, contact: string, account: string) {
  return withOwner(db, owner, async (tx) => Boolean(await tx.deleteFrom("mutual_account").where("owner_id", "=", owner)
    .where("contact_id", "=", contact).where("id", "=", account).returning("id").executeTakeFirst()));
}

export function attachMutual(db: AppDb, owner: string, contact: string, item: MutualAttachment) {
  return withOwner(db, owner, async (tx) => Boolean(await lockContact(tx, owner, contact)) && attach(tx, owner, contact, item));
}

type Removable = "circle" | "bookmark" | "fandom" | "tag" | "creator";

export function detachMutual(db: AppDb, owner: string, contact: string, kind: Removable, id: string) {
  return withOwner(db, owner, async (tx) => {
    if (kind === "creator") return Boolean(await tx.updateTable("mutual_contact").set({ creator_slug: null, version: sql`version + 1` })
      .where("owner_id", "=", owner).where("id", "=", contact).returning("id").executeTakeFirst());
    const relations = {
      circle: ["mutual_circle_member", "circle_id"], bookmark: ["mutual_bookmark", "bookmark_id"],
      fandom: ["mutual_fandom", "fandom_id"], tag: ["mutual_tag_assignment", "tag_id"],
    } as const;
    const [table, column] = relations[kind];
    const result = await sql`DELETE FROM ${sql.table(table)}
      WHERE owner_id=${owner} AND contact_id=${contact}::uuid AND ${sql.ref(column)}=${id}::uuid`.execute(tx);
    return Boolean(result.numAffectedRows);
  });
}

export function readCircles(db: AppDb, owner: string) {
  return withOwner(db, owner, (tx) => tx.selectFrom("mutual_circle as c")
    .select(["c.id", "c.name"]).select(sql<number>`(SELECT count(*)::int FROM public.mutual_circle_member a
      WHERE a.owner_id=c.owner_id AND a.circle_id=c.id)`.as("count"))
    .select(sql<{ id: string; name: string }[]>`ARRAY(SELECT jsonb_build_object('id',v.id,'name',coalesce(v.nickname,v.display_name))
      FROM public.mutual_circle_member a JOIN public.mutual_contact v ON (v.id,v.owner_id)=(a.contact_id,a.owner_id)
      WHERE a.owner_id=c.owner_id AND a.circle_id=c.id AND v.archived_at IS NULL
      ORDER BY v.updated_at DESC,v.id LIMIT 3)`.as("preview"))
    .where("c.owner_id", "=", owner).orderBy("c.name").limit(200).execute());
}

export function addCircle(db: AppDb, owner: string, name: string) {
  return withOwner(db, owner, async (tx) => {
    const { count } = await tx.selectFrom("mutual_circle").select(sql<number>`count(*)::int`.as("count"))
      .where("owner_id", "=", owner).executeTakeFirstOrThrow();
    if (count >= 200) return false;
    return Boolean(await tx.insertInto("mutual_circle").values({ owner_id: owner, name }).onConflict((c) => c.doNothing()).returning("id").executeTakeFirst());
  });
}

export function deleteCircle(db: AppDb, owner: string, id: string) {
  return withOwner(db, owner, async (tx) => Boolean(await tx.deleteFrom("mutual_circle").where("owner_id", "=", owner)
    .where("id", "=", id).returning("id").executeTakeFirst()));
}

export function mutualOptions(db: AppDb, owner: string, needle: string) {
  return withOwner(db, owner, async (tx) => {
    const pattern = normalizedLike(needle);
    const [fandoms, creators, bookmarks, circles] = await Promise.all([
      tx.selectFrom("fandom_catalog").select(["slug", "title"]).where(sql<boolean>`lower(normalize(title,NFC)) LIKE ${pattern} OR slug LIKE ${pattern}`)
        .orderBy("title").limit(24).execute(),
      tx.selectFrom("creator_catalog").select(["slug", "title"]).where(sql<boolean>`lower(normalize(title,NFC)) LIKE ${pattern} OR slug LIKE ${pattern}`)
        .orderBy("title").limit(24).execute(),
      tx.selectFrom("bookmark").select(["id", "title", "original_url"]).where("owner_id", "=", owner)
        .where(sql<boolean>`lower(normalize(coalesce(title,original_url),NFC)) LIKE ${pattern} OR lower(original_url) LIKE ${pattern}`)
        .orderBy("saved_at", "desc").orderBy("id").limit(24).execute(),
      tx.selectFrom("mutual_circle").select(["id", "name"]).where("owner_id", "=", owner).orderBy("name").limit(200).execute(),
    ]);
    return { fandoms, creators, bookmarks, circles };
  });
}

export async function readMutualArchive(tx: OwnerTransaction, owner: string) {
  const { rows: [row] } = await sql<{ contacts: unknown[]; accounts: unknown[]; observations: unknown[]; reminders: unknown[]; circles: unknown[]; memberships: unknown[];
    tags: unknown[]; tagAssignments: unknown[]; fandoms: unknown[]; bookmarks: unknown[] }>`
    SELECT
      ARRAY(SELECT to_jsonb(c) - ARRAY['owner_id','import_origin'] FROM public.mutual_contact c WHERE owner_id=${owner} ORDER BY id LIMIT 5001) contacts,
      ARRAY(SELECT to_jsonb(a) - 'owner_id' FROM public.mutual_account a WHERE owner_id=${owner} ORDER BY id LIMIT 5001) accounts,
      ARRAY(SELECT to_jsonb(h) - 'owner_id' FROM public.mutual_identity_observation h WHERE owner_id=${owner} ORDER BY id LIMIT 5001) observations,
      ARRAY(SELECT to_jsonb(r) - 'owner_id' FROM public.mutual_reminder r WHERE owner_id=${owner} ORDER BY id LIMIT 5001) reminders,
      ARRAY(SELECT to_jsonb(c) - 'owner_id' FROM public.mutual_circle c WHERE owner_id=${owner} ORDER BY id LIMIT 5001) circles,
      ARRAY(SELECT to_jsonb(m) - 'owner_id' FROM public.mutual_circle_member m WHERE owner_id=${owner} ORDER BY contact_id,circle_id LIMIT 5001) memberships,
      ARRAY(SELECT to_jsonb(t) - ARRAY['owner_id','lookup'] FROM public.mutual_tag t WHERE owner_id=${owner} ORDER BY id LIMIT 5001) tags,
      ARRAY(SELECT to_jsonb(t) - 'owner_id' FROM public.mutual_tag_assignment t WHERE owner_id=${owner} ORDER BY contact_id,tag_id LIMIT 5001) "tagAssignments",
      ARRAY(SELECT to_jsonb(f) - 'owner_id' FROM public.mutual_fandom f WHERE owner_id=${owner} ORDER BY contact_id,fandom_id LIMIT 5001) fandoms,
      ARRAY(SELECT to_jsonb(b) - 'owner_id' FROM public.mutual_bookmark b WHERE owner_id=${owner} ORDER BY contact_id,bookmark_id LIMIT 5001) bookmarks
  `.execute(tx);
  return row;
}

export function readMutualHistory(db: AppDb, owner: string, contact: string, after?: string) {
  return withOwner(db, owner, (tx) => {
    let query = tx.selectFrom("mutual_identity_observation").selectAll().where("owner_id", "=", owner).where("contact_id", "=", contact);
    if (after) query = query.where(sql<boolean>`(recorded_at,id) < (SELECT a.recorded_at,a.id FROM public.mutual_identity_observation a
      WHERE a.owner_id=${owner} AND a.contact_id=${contact} AND a.id=${after}::uuid)`);
    return query.orderBy("recorded_at desc").orderBy("id desc").limit(26).execute();
  });
}

export function saveObservation(db: AppDb, owner: string, contact: string, data: IdentityObservation, id?: string) {
  return withOwner(db, owner, async (tx) => {
    if (!await lockContact(tx, owner, contact)) return false;
    if (id) return Boolean(await tx.updateTable("mutual_identity_observation").set(data).where("owner_id", "=", owner)
      .where("contact_id", "=", contact).where("id", "=", id).returning("id").executeTakeFirst());
    return Boolean(await tx.insertInto("mutual_identity_observation")
      .values({ ...data, owner_id: owner, contact_id: contact, account_id: null }).returning("id").executeTakeFirst());
  });
}

export function deleteObservation(db: AppDb, owner: string, contact: string, id: string) {
  return withOwner(db, owner, async (tx) => Boolean(await tx.deleteFrom("mutual_identity_observation")
    .where("owner_id", "=", owner).where("contact_id", "=", contact).where("id", "=", id).returning("id").executeTakeFirst()));
}

