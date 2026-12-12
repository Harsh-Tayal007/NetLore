import { expect, test } from "vitest";
import { lostLead, lostRequest, lostReview } from "../src/modules/lost/input";

const request = { title: "A missing publication", kind: "post", description: "A public post that was linked in an early reference.",
  original: "https://www.iana.org/lost", evidence: "", approximate: "2020-02", tags: "銀魂, Cafe\u0301, CAFÉ", archive: "" };

test("recovery inputs preserve Unicode tags and accept real approximate dates", () => {
  expect(lostRequest.parse(request)).toMatchObject({ approximate: "2020-02", tags: ["銀魂","CAFÉ"], evidence: null });
  expect(lostRequest.safeParse({ ...request, approximate: "2023-02-29" }).success).toBe(false);
  expect(lostRequest.safeParse({ ...request, approximate: "2024-02-29" }).success).toBe(true);
  expect(lostRequest.safeParse({ ...request, original: "", archive: "" }).success).toBe(false);
});

test("public evidence rejects query tokens, local hosts and missing provenance", () => {
  for (const original of ["http://127.0.0.1/","https://private.example/path","https://www.iana.org/?key=secret","https://user@www.iana.org/"]) {
    expect(lostRequest.safeParse({ ...request, original }).success).toBe(false);
  }
  expect(lostLead.safeParse({ id: "529801a4-438e-4dba-9a06-7aaf7a9d030d", evidence: "", detail: "A suggested match.", snapshot: "", archive: "", resource: "" }).success).toBe(false);
  expect(lostReview.safeParse({ id: "529801a4-438e-4dba-9a06-7aaf7a9d030d", version: "0", action: "found", lead: "", note: "Test" }).success).toBe(false);
});
