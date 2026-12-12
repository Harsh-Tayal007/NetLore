import { expect, test } from "vitest";
import { approximateDate, parseMutualAccount, readMutualDetails, readReminderSchedule } from "../src/modules/mutuals/input";
import { orbitGraph } from "../src/modules/mutuals/orbit";
import { parseMutualTransfer } from "../src/modules/mutuals/transfer";

test("private contact forms accept Unicode spelling and date precision without requiring optional details", () => {
  const form = new FormData();
  form.set("display_name", "坂田銀時");
  form.set("notes", "作画\nएनीमे");
  form.set("followed_on", "2020-03");
  expect(readMutualDetails(form)).toMatchObject({ success: true, data: { display_name: "坂田銀時", notes: "作画\nएनीमे", followed_on: "2020-03", mutual_since: null } });
  for (const valid of ["", "1999", "2020-02", "2020-02-29"]) expect(approximateDate.safeParse(valid).success).toBe(true);
  for (const invalid of ["0000", "2020-13", "2021-02-29", "2020-1-1"]) expect(approximateDate.safeParse(invalid).success).toBe(false);
  form.set("display_name", "bad\u202e");
  expect(readMutualDetails(form).success).toBe(false);
});

test("social accounts require a selected platform for handles and validate the profile destination", () => {
  expect(parseMutualAccount("@gintama", "x")).toMatchObject({ handle: "@gintama", platform: "x", url: null });
  expect(parseMutualAccount("same-name", "")).toBeNull();
  expect(parseMutualAccount("https://www.reddit.com/u/example/?tracking=1", "")).toMatchObject({ platform: "reddit", url: "https://reddit.com/u/example" });
  expect(parseMutualAccount("https://discord.com/users/123456789012345678", "", "Community contact", "銀魂")).toMatchObject({ platform: "discord", handle: "銀魂" });
  for (const input of ["javascript:alert(1)", "https://127.0.0.1/private", "http://github.com/example", "https://github.com/search",
    "https://discord.com/invite/example", "https://www.reddit.com/r/gintama"]) expect(parseMutualAccount(input, "")).toBeNull();
  expect(parseMutualAccount("https://github.com/example", "x")).toBeNull();
});

test("reminder offset converts to UTC and rejects invalid dates", () => {
  const form = new FormData();
  form.set("title","Review a bookmarked recommendation");
  form.set("day","2026-12-05");
  form.set("time","00:10");
  form.set("offset","+05:30");
  expect(readReminderSchedule(form)?.due.toISOString()).toBe("2026-12-04T18:40:00.000Z");
  form.set("day","2026-02-30");
  expect(readReminderSchedule(form)).toBeNull();
});

test("Orbit uses only explicit relationships in the selected owner set", () => {
  const data = orbitGraph([{ id:"a",label:"One",status:"mutual" },{ id:"b",label:"Two",status:"following" }], [
    { contact_id:"a",key:"x",label:"Circle",kind:"circle",platform:null },
    { contact_id:"b",key:"x",label:"Circle",kind:"circle",platform:null },
    { contact_id:"forged",key:"y",label:"Foreign",kind:"tag",platform:null },
  ],false);
  expect(data.edges.map(({source,target})=>[source,target])).toEqual([
    ["owner","contact:a"],["owner","contact:b"],["contact:a","circle:x"],["contact:b","circle:x"],
  ]);
  expect(data.nodes.some(({label})=>label==="Foreign")).toBe(false);
});

test("Mutuals import rejects malformed, oversized and unrelated rows", () => {
  const empty = { schemaVersion:1, contacts:[], accounts:[], observations:[], reminders:[], circles:[],
    memberships:[], tags:[], tagAssignments:[], fandoms:[], bookmarks:[] };
  expect(parseMutualTransfer(JSON.stringify(empty)).contacts).toEqual([]);
  expect(() => parseMutualTransfer("{invalid")).toThrow("JSON");
  expect(() => parseMutualTransfer("x".repeat(512*1024+1))).toThrow("512");
  expect(() => parseMutualTransfer(JSON.stringify({ ...empty, bookmarks:[{
    contact_id:"1a8bfe70-6b46-43df-9bef-0159325873f4",bookmark_id:"fd1a8f63-691b-4fcd-b261-57bb1d8e445d",
  }] }))).toThrow("contact");
});

