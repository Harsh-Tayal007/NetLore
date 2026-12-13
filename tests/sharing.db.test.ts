import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { sql } from "kysely";
import type { Pool } from "pg";
import { afterAll,beforeAll,expect,test } from "vitest";
import { createAppDb,withOwner,type AppDb } from "../src/db/database";
import { migrate, readMigrations } from "../src/db/migrations";
import { parseDirectorySeed } from "../src/modules/directory/seed-input";
import { publishDirectorySeed } from "../src/modules/directory/seed";
import { listCollections,saveCollection } from "../src/modules/library/organization";
import { saveBookmark } from "../src/modules/library/repository";
import { bootstrapOwner } from "../src/modules/platform/access";
import { createAuth } from "../src/modules/platform/auth/auth";
import { collectionShareSelection,createCollectionShare,listCollectionShares,readCollectionShare,revokeCollectionShare } from "../src/modules/sharing/collections";
import { readPublishedShare } from "../src/modules/sharing/published";
import { normalizePrivateUrl } from "../src/shared/private-url";
import { bookmarkShareChoices, listShareLinks, previewBookmarkSnapshot, revokeBookmarkSnapshot, storeBookmarkSnapshot } from "../src/modules/sharing/bookmark-snapshots";
import { emptyTestDatabase } from "./support/postgres";

let ddl:Pool;
let pool:Pool;
let db:AppDb;
let owner:string;
let viewer:string;
const origin="http://127.0.0.1:3000";

beforeAll(async () => {
  ({ ddl,runtime:pool } = await emptyTestDatabase());
  const migrations = await readMigrations();
  const client = await ddl.connect();
  try {
    await client.query("BEGIN");
    await client.query("CREATE TABLE public.netlore_migration(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)");
    for (const {version,sql,checksum} of migrations.slice(0,45)) {
      await client.query(sql);
      await client.query("INSERT INTO public.netlore_migration(version,checksum) VALUES ($1,$2)",[version,checksum]);
    }
    await client.query("COMMIT");
  } finally { client.release(); }
  db=createAppDb(pool);
  const auth=createAuth(pool,{ origin,secret:"disposable-sharing-test-secret",registrationOpen:true });
  async function account(label:string) {
    const response=await auth.api.signUpEmail({ body:{ name:label,email:`${label}@example.test`,password:"disposable-share-password" } });
    return response.user.id;
  }
  [owner,viewer]=await Promise.all([account("sharing-owner"),account("sharing-viewer")]);
  const { rows:[profile] }=await ddl.query<{ handle:string }>("SELECT handle FROM public.app_user WHERE id=$1",[owner]);
  expect(await bootstrapOwner(ddl,profile.handle)).toBe("ok");
  const seed=await readFile(new URL("../docs/directory-seed.json",import.meta.url),"utf8");
  await publishDirectorySeed(ddl,profile.handle,parseDirectorySeed(seed,"2026-12-05"));
  await saveCollection(db,owner,{ id:null,parentId:null,title:"Legacy fixture" });
  const [{id: legacy}]=await listCollections(db,owner);
  await saveBookmark(db,owner,{ ...normalizePrivateUrl(origin+"/resources/postgresql-documentation")!, title:null, note:null, collectionId:legacy });
  const before = await createCollectionShare(db,owner,{ collection:legacy, origin, title:"Legacy share", records:["resource:postgresql-documentation"] });
  if (typeof before === "string") throw new Error("Expected legacy fixture.");
  const previous = await readCollectionShare(pool,before.token);
  expect(await migrate(ddl)).toEqual(["046_bookmark_share_snapshots.sql", "047_worker_lifecycle.sql", "048_catalog_category_transfer.sql",
    "049_reject_unchanged_resource_edits.sql", "050_scheduled_worker.sql"]);
  expect(await readCollectionShare(pool,before.token)).toEqual(previous);
},20000);

afterAll(async () => { await Promise.all([pool?.end(),ddl?.end()]); });

test("unlisted snapshots only expose selected published records and revoke across sessions",async () => {
  expect(await saveCollection(db,owner,{ id:null,parentId:null,title:"Private folder name" })).toBe("saved");
  const collection=(await listCollections(db,owner)).find(({title}) => title === "Private folder name")!.id;
  for (const url of ["https://developer.mozilla.org/en-US/#Read",origin+"/resources/web-dev","https://example.org/private-invite?token=secret"]) {
    expect((await saveBookmark(db,owner,{ ...normalizePrivateUrl(url)!,title:"Private bookmark title",note:"Private notes",collectionId:collection })).outcome).toBe("saved");
  }
  const selection=await collectionShareSelection(db,owner,collection,origin);
  expect(selection?.records.map(({ key })=>key).sort()).toEqual(["mdn-web-docs","web-dev"]);
  expect(await collectionShareSelection(db,viewer,collection,origin)).toBeNull();
  const input={ collection,origin,title:"Links for a friend",records:["resource:mdn-web-docs"] };
  expect(await createCollectionShare(db,viewer,input)).toBe("invalid");
  expect(await createCollectionShare(db,owner,{ ...input,records:["resource:postgresql-documentation"] })).toBe("invalid");
  const result=await createCollectionShare(db,owner,input);
  if (typeof result==="string") throw new Error(`Expected a snapshot, received ${result}`);
  const { token }=result;
  expect(await listCollectionShares(db,viewer)).toEqual([]);
  expect((await pool.query("SELECT * FROM public.collection_share")).rows).toEqual([]);
  await expect(withOwner(db,viewer,(tx) => sql`INSERT INTO public.collection_share (owner_id,collection_id,title,records)
    VALUES (${viewer},${collection}::uuid,'Forged',ARRAY['resource:mdn-web-docs'])`.execute(tx))).rejects.toMatchObject({ code:"23503" });
  expect(await readCollectionShare(pool,randomUUID())).toBeNull();
  const shared=await readCollectionShare(pool,token);
  expect(shared).toEqual({ title:input.title,records:[{ kind:"resource",key:"mdn-web-docs",title:"MDN Web Docs" }] });
  expect(await revokeCollectionShare(db,viewer,token)).toBe(false);
  expect(await readPublishedShare(pool,{kind:"resource",key:"mdn-web-docs"})).toMatchObject({ title:"MDN Web Docs" });
  await ddl.query("UPDATE public.resource SET state='unpublished' WHERE slug='mdn-web-docs'");
  expect(await readPublishedShare(pool,{kind:"resource",key:"mdn-web-docs"})).toBeNull();
  expect(await readCollectionShare(pool,token)).toEqual({ title:input.title,records:[] });
  expect(await revokeCollectionShare(db,owner,token)).toBe(true);
  expect(await readCollectionShare(pool,token)).toBeNull();
  const replacement=await createCollectionShare(db,owner,{ ...input,records:["resource:web-dev"] });
  if (typeof replacement==="string") throw new Error("Expected a second snapshot");
  await withOwner(db,owner,(tx)=>tx.deleteFrom("collection").where("id","=",collection).execute());
  expect(await readCollectionShare(pool,replacement.token)).toBeNull();
});

test("saved snapshots require matching owner preview, freeze selections, strip fields by default and support update, expiry and revocation",async () => {
  await saveCollection(db,owner,{ id:null,parentId:null,title:"Private Parent" });
  const parent=(await listCollections(db,owner)).find(({title}) => title === "Private Parent")!.id;
  await saveCollection(db,owner,{ id:null,parentId:parent,title:"Child shelf" });
  const child=(await listCollections(db,owner)).find(({title}) => title === "Child shelf")!.id;
  async function add(url:string, collectionId:string) {
    const draft=await saveBookmark(db,owner,{ ...normalizePrivateUrl(url)!, title:"User title", note:"User notes", collectionId,
      tags:[{ name:"Research",normalizedName:"research" }] });
    if (draft.outcome !== "saved") throw new Error("Expected test bookmark.");
    return draft.revision.id;
  }
  const external = await add("https://example.org/share?article=4#part",parent);
  const nested = await add("https://example.org/nested",child);
  const sensitive = await add("https://example.org/download?X-Amz-Signature=fixture",parent);
  expect((await bookmarkShareChoices(db,owner,origin,parent,[]))?.choices.find(({id}) => id === sensitive)?.safe).toBe(false);
  const input = { bookmarks:[external], children:[], collection:parent, replace:null, title:"My snapshot",
    includeTitles:false, includeName:false, includeNotes:false, includeTags:false, expiry:"7" as const };
  expect(await previewBookmarkSnapshot(db,viewer,origin,input)).toBeNull();
  expect(await previewBookmarkSnapshot(db,owner,origin,{ ...input, bookmarks:[sensitive] })).toBeNull();
  expect(await previewBookmarkSnapshot(db,owner,origin,{ ...input, bookmarks:[nested] })).toBeNull();
  const preview=await previewBookmarkSnapshot(db,owner,origin,input);
  expect(preview?.bookmarks).toEqual([{ url:"https://example.org/share?article=4#part", title:undefined, note:undefined,tags:undefined,folder:undefined }]);
  expect(await storeBookmarkSnapshot(db,owner,origin,{ ...input, includeNotes:true },preview!.digest)).toBe("stale");
  const result=await storeBookmarkSnapshot(db,owner,origin,input,preview!.digest);
  if (typeof result === "string") throw new Error(`Snapshot fixture returned ${result}.`);
  await add("https://example.org/added-later",parent);
  expect(await readCollectionShare(pool,result.token)).toMatchObject({ title:"My snapshot",bookmarks:[{ url:"https://example.org/share?article=4#part" }] });
  const replacement={ ...input, replace:result.token, bookmarks:[nested], children:[child], includeTitles:true, includeName:true, includeNotes:true, includeTags:true };
  const update=await previewBookmarkSnapshot(db,owner,origin,replacement);
  expect(await storeBookmarkSnapshot(db,owner,origin,replacement,update!.digest)).toEqual(result);
  expect(await readCollectionShare(pool,result.token)).toMatchObject({ bookmarks:[{ url:"https://example.org/nested",title:"User title",note:"User notes",tags:["Research"],folder:"Child shelf" }] });
  expect((await listShareLinks(db,viewer)).some(({token}) => token === result.token)).toBe(false);
  expect(await revokeBookmarkSnapshot(db,viewer,result.token)).toBe(false);
  await withOwner(db,owner,(tx)=>sql`UPDATE public.collection_share SET expires_at=clock_timestamp()-interval '1 day' WHERE token=${result.token}::uuid`.execute(tx));
  expect(await readCollectionShare(pool,result.token)).toBeNull();
  expect(await revokeBookmarkSnapshot(db,owner,result.token)).toBe(true);
  expect((await listShareLinks(db,owner)).find(({token}) => token === result.token)?.status).toBe("revoked");
});

test("account deletion removes bearer access to a standalone saved bookmark snapshot",async () => {
  const draft=await saveBookmark(db,viewer,{ ...normalizePrivateUrl("https://example.org/deleted-owner")!,title:null,note:null });
  if (draft.outcome !== "saved") throw new Error("Expected standalone bookmark.");
  const input={ bookmarks:[draft.revision.id], children:[], collection:null, replace:null, title:"",
    includeTitles:false, includeName:false, includeNotes:false, includeTags:false, expiry:"never" as const };
  const preview=await previewBookmarkSnapshot(db,viewer,origin,input);
  const share=await storeBookmarkSnapshot(db,viewer,origin,input,preview!.digest);
  if (typeof share === "string") throw new Error("Expected share.");
  expect(await readCollectionShare(pool,share.token)).not.toBeNull();
  const { rows:[deleted] } = await ddl.query("SELECT public.purge_account_for_release($1) AS result",[viewer]);
  expect(deleted.result).toBe("ok");
  expect(await readCollectionShare(pool,share.token)).toBeNull();
});
