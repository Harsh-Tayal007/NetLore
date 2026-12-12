import { sql } from "kysely";
import type { AppDb } from "../../db/database";
import { withOwner } from "../../db/database";

export function setContactArchived(db: AppDb, owner: string, contact: string, archived: boolean) {
  return withOwner(db, owner, async (tx) => Boolean(await tx.updateTable("mutual_contact")
    .set({ archived_at: archived ? sql`clock_timestamp()` : null }).where("owner_id", "=", owner)
    .where("id", "=", contact).returning("id").executeTakeFirst()));
}

export const reminderStates = ["scheduled","completed","dismissed","cancelled"] as const;
type ReminderState = typeof reminderStates[number];

export function readContactReminders(db: AppDb, owner: string, contact: string) {
  return withOwner(db, owner, (tx) => tx.selectFrom("mutual_reminder").select(["id","title","due_at","state"])
    .where("owner_id","=",owner).where("contact_id","=",contact).orderBy("due_at").orderBy("id").limit(100).execute());
}

export function readDueReminders(db: AppDb, owner: string) {
  return withOwner(db, owner, (tx) => tx.selectFrom("mutual_reminder as r")
    .innerJoin("mutual_contact as c", (join) => join.onRef("c.id","=","r.contact_id").onRef("c.owner_id","=","r.owner_id"))
    .select(["r.id","r.contact_id","r.title","r.due_at","c.nickname","c.display_name"])
    .where("r.owner_id","=",owner).where("r.state","=","scheduled").where("r.due_at","<=",sql<Date>`now()`)
    .where("c.archived_at","is",null).orderBy("r.due_at").orderBy("r.id").limit(50).execute());
}

export function saveReminder(db: AppDb, owner: string, contact: string, title: string, due_at: Date, id?: string) {
  return withOwner(db, owner, async (tx) => {
    const row = await tx.selectFrom("mutual_contact").select("id").where("owner_id","=",owner).where("id","=",contact)
      .where("archived_at","is",null).forUpdate().executeTakeFirst();
    if (!row) return false;
    if (id) return Boolean(await tx.updateTable("mutual_reminder").set({ title, due_at })
      .where("owner_id","=",owner).where("contact_id","=",contact).where("id","=",id).where("state","=","scheduled")
      .returning("id").executeTakeFirst());
    const count = await tx.selectFrom("mutual_reminder").select(sql<number>`count(*)::int`.as("count")).where("owner_id","=",owner)
      .where("contact_id","=",contact).executeTakeFirstOrThrow();
    if (count.count >= 100) return false;
    return Boolean(await tx.insertInto("mutual_reminder").values({ owner_id: owner, contact_id: contact, title, due_at })
      .returning("id").executeTakeFirst());
  });
}

export function changeReminder(db: AppDb, owner: string, contact: string, id: string, state: Exclude<ReminderState,"scheduled"> | "delete") {
  return withOwner(db, owner, async (tx) => {
    if (state === "delete") return Boolean(await tx.deleteFrom("mutual_reminder").where("owner_id","=",owner)
      .where("contact_id","=",contact).where("id","=",id).returning("id").executeTakeFirst());
    return Boolean(await tx.updateTable("mutual_reminder").set({ state }).where("owner_id","=",owner)
      .where("contact_id","=",contact).where("id","=",id).where("state","=","scheduled").returning("id").executeTakeFirst());
  });
}
