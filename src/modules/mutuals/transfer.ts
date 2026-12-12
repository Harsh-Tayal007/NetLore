import type { AppDb } from "../../db/database";
import { withOwner } from "../../db/database";
import { z } from "zod";
import { communityName, normalizedCommunityName } from "../community-names";
import { directorySlug } from "../directory/input";
import { mutualPlatform, parseMutualAccount, readMutualDetails, readObservation, relationships, reminderTitle } from "./input";
import { reminderStates } from "./reminders";
import { sql } from "kysely";

export const mutualTransferBytes = 512 * 1024;
const id = z.uuid();
const date = z.iso.datetime({ offset: true }).transform((text) => new Date(text));
const value = (max: number) => z.string().max(max).nullable().default(null);
const relations = z.object({ contact_id: id });
const contact = z.object({
  id, nickname: value(400), display_name: value(400), recognition: value(2000), notes: value(16000),
  avatar_description: value(2000), follow_reason: value(2000), discovery: value(2000), followed_on: value(10), mutual_since: value(10),
  creator_slug: directorySlug.nullable().default(null), favorite: z.boolean(), relationship: z.enum(relationships),
  archived_at: date.nullable().default(null),
});
const account = relations.extend({ id, platform: mutualPlatform, handle: value(400), url: value(2048), label: value(400), is_primary: z.boolean() });
const term = z.object({ id, name: communityName(60) });
const observation = relations.extend({
  account_id: id.nullable().default(null), bookmark_id: id.nullable().default(null), recorded_at: date,
  changed_fields: z.array(z.enum(["nickname","display name","recognition","avatar","handle","profile URL","platform"])).max(4),
  nickname: value(400), display_name: value(400), handle: value(400), profile_url: value(2048),
  avatar_description: value(2000), recognition: value(2000), reason: value(2000), observed_on: value(10),
});
const bundle = z.strictObject({
  schemaVersion: z.literal(1),
  contacts: z.array(contact).max(200), accounts: z.array(account).max(1000),
  circles: z.array(term).max(200), tags: z.array(term).max(200),
  memberships: z.array(relations.extend({ circle_id: id })).max(1000),
  tagAssignments: z.array(relations.extend({ tag_id: id })).max(1000),
  fandoms: z.array(relations.extend({ fandom_id: id })).max(1000),
  bookmarks: z.array(relations.extend({ bookmark_id: id })).max(1000),
  observations: z.array(observation).max(1000),
  reminders: z.array(relations.extend({ title: reminderTitle, due_at: date, state: z.enum(reminderStates) })).max(1000),
});

function formFrom(fields: Record<string, unknown>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) if (typeof value === "string") form.set(key,value);
  if (fields.favorite) form.set("favorite", "on");
  return form;
}

export function parseMutualTransfer(text: string) {
  if (Buffer.byteLength(text) > mutualTransferBytes) throw new Error("The archive exceeds 512 KiB.");
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error("Choose a valid NetLore Mutuals JSON file."); }
  const parsed = bundle.safeParse(raw);
  if (!parsed.success) throw new Error("Check archive field " + (parsed.error.issues[0]?.path.join(".") || "format") + ".");
  const b = parsed.data;
  const ids = (items: { id: string }[]) => new Set(items.map((item) => item.id));
  const contacts = ids(b.contacts), accounts = ids(b.accounts), circles = ids(b.circles), tags = ids(b.tags);
  if (contacts.size !== b.contacts.length || accounts.size !== b.accounts.length || circles.size !== b.circles.length || tags.size !== b.tags.length)
    throw new Error("The archive has duplicate record IDs.");
  if ([b.accounts,b.memberships,b.tagAssignments,b.fandoms,b.bookmarks,b.observations,b.reminders].some((rows) => rows.some((row) => !contacts.has(row.contact_id))))
    throw new Error("Each related row must refer to a contact in this archive.");
  if (b.memberships.some((row) => !circles.has(row.circle_id)) || b.tagAssignments.some((row) => !tags.has(row.tag_id))
    || b.observations.some((row) => row.account_id && !b.accounts.some((a) => a.id === row.account_id && a.contact_id === row.contact_id)))
    throw new Error("A circle, tag, or account reference is missing or mismatched.");
  const identities = b.contacts.map((row) => {
    const result = readMutualDetails(formFrom(row));
    if (!result.success) throw new Error("One of the contact records has invalid details.");
    return { id: row.id, creator: row.creator_slug, archived: row.archived_at, details: result.data };
  });
  const profiles = b.accounts.map((row) => {
    const data = parseMutualAccount(row.url ?? row.handle ?? "",row.platform,row.label ?? "",row.url ? row.handle ?? "" : "");
    if (!data) throw new Error("One of the social profile references is invalid.");
    return { ...row, details: data };
  });
  const observations = b.observations.map((row) => {
    const data = readObservation(formFrom(row));
    if (!data.success) throw new Error("One of the identity observations is invalid.");
    return { ...row, details: data.data };
  });
  for (const contact of contacts) {
    const rows = profiles.filter((account) => account.contact_id === contact);
    const distinct = (values: (string | null)[]) => {
      const set = values.filter(Boolean);
      return new Set(set).size === set.length;
    };
    if (rows.length > 40 || rows.filter((account) => account.is_primary).length > 1
      || !distinct(rows.map(({ platform, details }) => details.handle ? platform + ":" + details.handle.toLowerCase() : null))
      || !distinct(rows.map(({ platform, details }) => details.url ? platform + ":" + details.url : null))
      || b.reminders.filter((row) => row.contact_id === contact).length > 100) {
      throw new Error("A contact exceeds the account or reminder limit, or contains duplicate accounts.");
    }
  }
  return { ...b, contacts: identities, accounts: profiles, observations };
}

export async function importMutualTransfer(db: AppDb, owner: string, data: ReturnType<typeof parseMutualTransfer>, apply: boolean) {
  return withOwner(db, owner, async (tx) => {
    if (apply) await sql`SELECT pg_advisory_xact_lock(hashtextextended('netlore-mutual-import:' || ${owner},0))`.execute(tx);
    const source = data.contacts.map(({ id }) => id);
    const known = source.length ? await tx.selectFrom("mutual_contact").select(["id","import_origin"])
      .where("owner_id","=",owner).where((expr) => expr.or([expr("id","in",source),expr("import_origin","in",source)])).execute() : [];
    const knownIds = new Set(known.flatMap(({ id, import_origin }) => import_origin ? [id, import_origin] : [id]));
    const newContacts = data.contacts.filter(({ id }) => !knownIds.has(id));
    const receipt = { newContacts: newContacts.length, existingContacts: data.contacts.length - newContacts.length, omittedReferences: 0 };
    if (!newContacts.length) return receipt;
    const importedIds = new Map<string,string>();
    const importedAccounts = new Map<string,string>();
    const circleIds = new Map<string,string>(), tagIds = new Map<string,string>();
    const visibleFandoms = new Set((await tx.selectFrom("fandom_catalog").select("id")
      .where("id","in",[...new Set(data.fandoms.map(({ fandom_id }) => fandom_id)), "00000000-0000-0000-0000-000000000000"]).execute()).map(({ id })=>id));
    const privateBookmarks = new Set((await tx.selectFrom("bookmark").select("id").where("owner_id","=",owner).where("id","in",[
      ...new Set([...data.bookmarks.map(({ bookmark_id }) => bookmark_id), ...data.observations.flatMap(({ bookmark_id }) => bookmark_id ? [bookmark_id] : [])]),
      "00000000-0000-0000-0000-000000000000",
    ]).execute()).map(({ id })=>id));
    const creatorSlugs = newContacts.flatMap(({ creator }) => creator ? [creator] : []);
    const visibleCreators = new Set(creatorSlugs.length ? (await tx.selectFrom("creator_catalog").select("slug")
      .where("slug","in",creatorSlugs).execute()).map(({slug})=>slug) : []);
    const isNew = new Set(newContacts.map(({ id }) => id));
    receipt.omittedReferences = newContacts.filter(({creator})=>creator && !visibleCreators.has(creator)).length
      + data.fandoms.filter((row)=>isNew.has(row.contact_id) && !visibleFandoms.has(row.fandom_id)).length
      + [...data.bookmarks,...data.observations].filter((row)=>isNew.has(row.contact_id) && row.bookmark_id && !privateBookmarks.has(row.bookmark_id)).length;
    if (!apply) return receipt;
    for (const row of newContacts) {
      const { id } = await tx.insertInto("mutual_contact").values({ ...row.details, creator_slug: row.creator && visibleCreators.has(row.creator) ? row.creator : null,
        archived_at: row.archived, import_origin: row.id, owner_id: owner }).returning("id").executeTakeFirstOrThrow();
      importedIds.set(row.id,id);
    }
    for (const row of data.accounts) {
      const contact_id = importedIds.get(row.contact_id);
      if (!contact_id) continue;
      const { id } = await tx.insertInto("mutual_account").values({ ...row.details, owner_id: owner, contact_id, is_primary: row.is_primary })
        .returning("id").executeTakeFirstOrThrow();
      importedAccounts.set(row.id,id);
    }
    for (const term of data.circles) {
      await tx.insertInto("mutual_circle").values({ owner_id: owner, name: term.name }).onConflict((c) => c.doNothing()).execute();
      const { id } = await tx.selectFrom("mutual_circle").select("id").where("owner_id","=",owner)
        .where(sql<boolean>`lower(regexp_replace(name,' +',' ','g'))=lower(regexp_replace(${term.name},' +',' ','g'))`).executeTakeFirstOrThrow();
      circleIds.set(term.id,id);
    }
    for (const term of data.tags) {
      const lookup = normalizedCommunityName(term.name);
      await tx.insertInto("mutual_tag").values({ owner_id: owner, name: term.name, lookup }).onConflict((c) => c.doNothing()).execute();
      const { id } = await tx.selectFrom("mutual_tag").select("id").where("owner_id","=",owner).where("lookup","=",lookup).executeTakeFirstOrThrow();
      tagIds.set(term.id,id);
    }
    for (const row of data.memberships) {
      const contact_id = importedIds.get(row.contact_id), circle_id = circleIds.get(row.circle_id);
      if (contact_id && circle_id) await tx.insertInto("mutual_circle_member").values({ owner_id: owner, contact_id, circle_id }).onConflict((c) => c.doNothing()).execute();
    }
    for (const row of data.tagAssignments) {
      const contact_id = importedIds.get(row.contact_id), tag_id = tagIds.get(row.tag_id);
      if (contact_id && tag_id) await tx.insertInto("mutual_tag_assignment").values({ owner_id: owner, contact_id, tag_id }).onConflict((c) => c.doNothing()).execute();
    }
    for (const row of data.fandoms) {
      const contact_id = importedIds.get(row.contact_id);
      if (!contact_id) continue;
      if (!visibleFandoms.has(row.fandom_id)) continue;
      await tx.insertInto("mutual_fandom").values({ owner_id: owner, contact_id, fandom_id: row.fandom_id }).onConflict((c) => c.doNothing()).execute();
    }
    for (const row of data.bookmarks) {
      const contact_id = importedIds.get(row.contact_id);
      if (!contact_id) continue;
      if (!privateBookmarks.has(row.bookmark_id)) continue;
      await tx.insertInto("mutual_bookmark").values({ owner_id: owner, contact_id, bookmark_id: row.bookmark_id }).onConflict((c) => c.doNothing()).execute();
    }
    for (const row of data.observations) {
      const contact_id = importedIds.get(row.contact_id);
      if (!contact_id) continue;
      const bookmark_id = row.bookmark_id && privateBookmarks.has(row.bookmark_id) ? row.bookmark_id : null;
      await tx.insertInto("mutual_identity_observation").values({ ...row.details, owner_id: owner, contact_id, bookmark_id,
        account_id: row.account_id ? importedAccounts.get(row.account_id) ?? null : null, recorded_at: row.recorded_at, changed_fields: row.changed_fields }).execute();
    }
    for (const row of data.reminders) {
      const contact_id = importedIds.get(row.contact_id);
      if (contact_id) await tx.insertInto("mutual_reminder").values({ owner_id: owner, contact_id, title: row.title,
        due_at: row.due_at, state: row.state }).execute();
    }
    return receipt;
  });
}
