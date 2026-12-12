import { sql, type Transaction } from "kysely";
import { withOwner, type AppDb, type Database } from "../../db/database";

const pageSize = 25;

const notificationId = /^[1-9][0-9]{0,18}$/;
export function isNotificationId(id: string) {
  return notificationId.test(id) && (id.length < 19 || id <= "9223372036854775807");
}

export function readWatchPreference(db: AppDb, userId: string, resourceId: string) {
  return withOwner(db, userId, async (tx) => {
    const row = await tx.selectFrom("resource_watch").select("notify_on_change")
      .where("user_id", "=", userId).where("resource_id", "=", resourceId).executeTakeFirst();
    return row?.notify_on_change ?? null;
  });
}

export function setResourceWatch(db: AppDb, userId: string, slug: string, watching: boolean) {
  return withOwner(db, userId, async (tx) => {
    const resource = await tx.selectFrom("directory_resource").select("id").where("slug", "=", slug).executeTakeFirst();
    if (!resource) return false;
    if (watching) {
      await tx.insertInto("resource_watch").values({ user_id: userId, resource_id: resource.id })
        .onConflict((conflict) => conflict.columns(["user_id", "resource_id"]).doNothing()).execute();
    } else {
      await tx.deleteFrom("resource_watch").where("user_id", "=", userId).where("resource_id", "=", resource.id).execute();
    }
    return true;
  });
}

function watches(tx: Transaction<Database>, userId: string) {
  return tx.selectFrom("resource_watch as w").leftJoin("directory_resource as r", "r.id", "w.resource_id")
    .select(["w.resource_id as resourceId", "w.notify_on_change as notifyOnChange", "w.created_at as createdAt", "r.slug", "r.title"])
    .where("w.user_id", "=", userId);
}

function notifications(tx: Transaction<Database>, userId: string) {
  return tx.selectFrom("notification as n")
    .leftJoin("directory_resource as r", (join) => join.onRef("r.id", "=", "n.resource_id").onRef("r.revision", "=", "n.resource_revision"))
    .select(["n.id", "n.resource_id as resourceId", "n.resource_revision as revision", "n.kind", "n.state",
      "n.created_at as createdAt", "n.read_at as readAt", "r.slug", "r.title"])
    .where("n.user_id", "=", userId);
}

export function hasUnreadNotifications(db: AppDb, owner: string) {
  return withOwner(db,owner,async (tx) => Boolean(await notifications(tx,owner)
    .where("r.id","is not",null).where("n.read_at","is",null).limit(1).executeTakeFirst()));
}

export function listWatches(db: AppDb, userId: string, after?: string) {
  return withOwner(db, userId, async (tx) => {
    const query = watches(tx, userId).orderBy("w.resource_id").limit(pageSize + 1);
    const rows = await (after ? query.where("w.resource_id", ">", after) : query).execute();
    return { rows: rows.slice(0, pageSize), next: rows.length > pageSize ? rows[pageSize - 1].resourceId : null };
  });
}

export function listNotifications(db: AppDb, userId: string, before?: string) {
  return withOwner(db, userId, async (tx) => {
    const query = notifications(tx, userId).where("r.id", "is not", null).orderBy("n.id", "desc").limit(pageSize + 1);
    const rows = await (before ? query.where("n.id", "<", before) : query).execute();
    return { rows: rows.slice(0, pageSize), next: rows.length > pageSize ? rows[pageSize - 1].id : null };
  });
}

export function changeWatch(db: AppDb, userId: string, resourceId: string, choice: "remove" | "enable" | "pause") {
  return withOwner(db, userId, async (tx) => {
    if (choice === "remove") {
      await tx.deleteFrom("resource_watch").where("user_id", "=", userId).where("resource_id", "=", resourceId).execute();
      return;
    }
    await tx.updateTable("resource_watch")
      .set({ notify_on_change: choice === "enable" })
      .where("user_id", "=", userId).where("resource_id", "=", resourceId)
      .where((eb) => eb.exists(eb.selectFrom("directory_resource").select("id").where("id", "=", resourceId)))
      .execute();
  });
}

export function markNotificationRead(db: AppDb, userId: string, id: string) {
  return withOwner(db, userId, async (tx) => {
    await tx.updateTable("notification").set({ read_at: sql<Date>`greatest(clock_timestamp(), created_at)` })
      .where("notification.user_id", "=", userId).where("notification.id", "=", id).where("notification.read_at", "is", null)
      .where((eb) => eb.exists(eb.selectFrom("directory_resource as r").select("r.id")
        .whereRef("r.id", "=", "notification.resource_id").whereRef("r.revision", "=", "notification.resource_revision")))
      .execute();
  });
}

export async function readWatchArchive(tx: Transaction<Database>, userId: string) {
  const { rows: [schema] } = await sql<{ ready: boolean }>`SELECT to_regclass('public.notification') IS NOT NULL AS ready`.execute(tx);
  if (!schema.ready) return {};
  const resourceWatches = await watches(tx, userId).orderBy("w.resource_id").limit(5001).execute();
  const inbox = await notifications(tx, userId).orderBy("n.id", "desc").limit(5001).execute();
  return { resourceWatches, notifications: inbox };
}
