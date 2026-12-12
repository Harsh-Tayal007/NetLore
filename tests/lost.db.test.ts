import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { migrate } from "../src/db/migrations";
import { parseDirectorySeed } from "../src/modules/directory/seed-input";
import { publishDirectorySeed } from "../src/modules/directory/seed";
import { listLost, lostAlternatives, lostForArchive, lostPaths, lostQueue, lostReviewRecord, ownLostRequests, readLost, reviewLost,
  submitLead, submitLost } from "../src/modules/lost/repository";
import { bootstrapOwner } from "../src/modules/platform/access";
import { createAuth } from "../src/modules/platform/auth/auth";
import { searchCatalog, searchPublic } from "../src/modules/search/public";
import { readPublishedShare } from "../src/modules/sharing/published";
import { emptyTestDatabase } from "./support/postgres";

let ddl: Pool;
let pool: Pool;
let auth: ReturnType<typeof createAuth>;
type Actor = { id: string; session: string; handle: string };
let owner: Actor;
let admin: Actor;
let reader: Actor;
let member: Actor;

async function account(name: string, verified: boolean, role?: "owner" | "admin") {
  const response = await auth.api.signUpEmail({ body: { name, email: name+"@example.test", password: "isolated-recovery-password" },asResponse:true });
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("netlore.session_token="))?.split(";")[0];
  const session = cookie && await auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!session) throw new Error("Fixture session missing");
  const id = session.user.id;
  if (verified) await ddl.query("UPDATE public.auth_user SET email_verified=true WHERE id=$1",[id]);
  const { rows: [profile] } = await ddl.query<{ handle: string }>("SELECT handle FROM public.app_user WHERE id=$1",[id]);
  if (role==="owner") expect(await bootstrapOwner(ddl,profile.handle)).toBe("ok");
  if (role==="admin") await ddl.query("INSERT INTO public.role_assignment(user_id,role) VALUES($1,'admin')",[id]);
  return { id, handle:profile.handle, session:session.session.id };
}

beforeAll(async () => {
  ({ ddl,runtime:pool } = await emptyTestDatabase());
  expect(await migrate(ddl)).toContain("039_lost_and_found.sql");
  auth = createAuth(pool,{ origin:"http://127.0.0.1:3000", secret:"disposable-lost-review-secret", registrationOpen:true });
  [owner,admin,reader,member] = await Promise.all([account("lost-owner",false,"owner"),account("lost-admin",false,"admin"),
    account("lost-reader",true),account("lost-unverified",false)]);
  const seed = await readFile(new URL("../docs/directory-seed.json",import.meta.url),"utf8");
  await publishDirectorySeed(ddl,owner.handle,parseDirectorySeed(seed,"2026-12-05"));
  expect((await pool.query<{ result:string }>("SELECT public.propose_archive($1,$2,'trend',true,NULL,$3,$4) AS result",
    [admin.session,"lost-archive",randomUUID(),{ title:"Archived context",summary:"Editorial evidence for a missing source",sources:[],events:[],
      origin:{status:"unknown",justification:"",source:null} }])).rows[0].result).toBe("saved");
  expect((await pool.query<{ result:string }>("SELECT public.decide_archive($1,$2,1,'publish') AS result",[owner.session,"lost-archive"])).rows[0].result).toBe("ok");
},20000);

afterAll(async () => { await Promise.all([pool?.end(),ddl?.end()]); });

const draft = { kind:"website" as const,title:"Missing MDN resource",description:"Looking for the technical reference link and its historical copy.",
  original:"https://developer.mozilla.org/en-US/",evidence:"https://www.iana.org/domains",approximate:"2019-05",tags:["Web","教育"],archive:"lost-archive" };

test("independent publication, reviewed evidence and live public projections", async () => {
  const send = (actor: Actor, evidence: string, resource: string | null = null) => submitLead(pool,actor.session,
    { id, evidence, resource, archive:null,snapshot:null,detail:"The documented evidence matches the original record." });
  expect(await submitLost(pool,member.session,draft)).toBe("verification_required");
  expect(await submitLost(pool,reader.session,{ ...draft, evidence:"http://127.0.0.1/" })).toBe("invalid");
  expect(await submitLost(pool,reader.session,draft)).toBe("ok");
  expect(await submitLost(pool,reader.session,{ ...draft, original:draft.original.slice(0,-1) })).toBe("duplicate");
  const [{ id }] = await ownLostRequests(pool,reader.session);
  expect(await ownLostRequests(pool,member.session)).toEqual([]);
  expect(await readLost(pool,id)).toBeNull();
  expect(await lostPaths(pool)).not.toContain(`/lost-and-found/${id}`);
  expect(await readPublishedShare(pool,{kind:"lost",key:id})).toBeNull();
  expect((await searchPublic(pool,{q:"Missing MDN",kind:"lost",page:1})).rows).toEqual([]);
  expect(await lostReviewRecord(pool,reader.session,id)).toBeNull();
  expect((await lostQueue(pool,reader.session,null,false)).rows).toEqual([]);
  expect((await lostQueue(pool,owner.session,null,true)).rows.map((row)=>row.id)).toContain(id);
  const review = (actor: Actor, action: Parameters<typeof reviewLost>[2]["action"], version: number, lead: string | null = null) =>
    reviewLost(pool,actor.session,{ id,lead,version,action,note:"Source reviewed by staff." });
  expect(await review(reader,"publish",1)).toBe("denied");
  expect(await send(reader,"https://www.iana.org/early")).toBe("not_found");
  expect(await review(owner,"publish",1)).toBe("ok");
  expect(await lostPaths(pool)).toContain(`/lost-and-found/${id}`);
  expect(await readPublishedShare(pool,{kind:"lost",key:id})).toMatchObject({ title:draft.title,category:"Missing website" });
  expect(await review(admin,"closed",1)).toBe("conflict");
  expect((await lostForArchive(pool,"lost-archive"))[0]).toMatchObject({ id,status:"searching" });
  expect((await listLost(pool,{ q:"MDN",kind:"website",status:"searching",tag:"教育" })).rows[0]?.id).toBe(id);
  expect((await searchPublic(pool,{q:"Missing MDN",kind:"lost",page:1})).rows[0]).toMatchObject({ slug:id,kind:"lost" });
  expect((await searchCatalog(pool,{q:"Missing MDN",page:1})).rows.some(({ slug })=>slug===id)).toBe(false);
  expect((await lostAlternatives(pool,id)).map(({ slug })=>slug)).toContain("web-dev");
  expect(await send(owner,"https://www.iana.org/weak")).toBe("ok");
  expect(await send(reader,"https://www.iana.org/match","mdn-web-docs")).toBe("ok");
  expect(await send(reader,"https://www.iana.org/match","mdn-web-docs")).toBe("duplicate");
  const pending = (await lostReviewRecord(pool,owner.session,id))!.leads;
  const weak = pending.find(({ own })=>own)!.id;
  const match = pending.find(({ own })=>!own)!.id;
  expect((await readLost(pool,id))?.lead_evidence).toBeNull();
  expect(await review(owner,"reject_lead",2,weak)).toBe("self_review");
  expect(await review(admin,"found",2,weak)).toBe("invalid");
  expect(await review(admin,"reject_lead",2,weak)).toBe("ok");
  expect(await review(owner,"possible_match",2,match)).toBe("ok");
  expect(await review(admin,"found",3,match)).toBe("ok");
  expect(await readLost(pool,id)).toMatchObject({ status:"found",resource_slug:"mdn-web-docs",lead_evidence:"https://www.iana.org/match" });
  await ddl.query("UPDATE public.resource SET state='unpublished' WHERE slug='mdn-web-docs'");
  expect(await readLost(pool,id)).toMatchObject({ status:"unresolved",resource_slug:null });
  expect(await review(owner,"withdraw",4)).toBe("ok");
  expect(await lostPaths(pool)).not.toContain(`/lost-and-found/${id}`);
  expect(await readLost(pool,id)).toBeNull();
  expect(await readPublishedShare(pool,{kind:"lost",key:id})).toBeNull();
  expect(await lostForArchive(pool,"lost-archive")).toEqual([]);
  expect((await searchPublic(pool,{q:"Missing MDN",kind:"lost",page:1})).rows).toEqual([]);
  expect((await lostReviewRecord(pool,admin.session,id))?.history.map(({ action })=>action)).toEqual(["withdraw","found","possible_match","reject_lead","publish"]);
  await expect(pool.query("SELECT * FROM netlore_lost.request")).rejects.toMatchObject({ code:"42501" });
  await expect(pool.query("SELECT * FROM netlore_lost.lead")).rejects.toMatchObject({ code:"42501" });
});

test("request authors cannot publish their own work and the shared submission budget applies", async () => {
  for (let index=0;index<5;index++) expect(await submitLost(pool,admin.session,{ ...draft,original:`https://www.iana.org/request-${index}` })).toBe("ok");
  expect(await submitLost(pool,admin.session,{ ...draft,original:"https://www.iana.org/request-limit" })).toBe("rate_limited");
  const [{ id }] = await ownLostRequests(pool,admin.session);
  expect(await reviewLost(pool,admin.session,{ id,version:1,lead:null,action:"publish",note:"Reviewed" })).toBe("self_review");
  expect(await reviewLost(pool,owner.session,{ id,version:1,lead:null,action:"reject",note:"Insufficient evidence" })).toBe("ok");
  expect(await readLost(pool,id)).toBeNull();
});
