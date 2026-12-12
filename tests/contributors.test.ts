import { expect, test, vi } from "vitest";
import { memberInput, staffInput } from "../src/modules/contributors/input";
import { compareCounts, engagementRate, readCount } from "../src/modules/tools/local-calculators";

function form(fields: Record<string,string>) {
  const data = new FormData();
  for (const [key,value] of Object.entries(fields)) data.set(key,value);
  return data;
}

test("profile, application and suggestion forms validate boundaries and references", () => {
  expect(memberInput(form({ action: "profile", visibility: "public", bio: "  Visible text  " }))).toMatchObject({ payload: { visibility: "public", bio: "Visible text" } });
  expect(memberInput(form({ action: "profile", visibility: "elsewhere", bio: "Bio" }))).toBeUndefined();
  const application = form({ action: "apply", motivation: "I review web references.", expertise: "Documentation", link: "https://www.iana.org/domains/?utm_source=fixture" });
  expect(memberInput(application)).toMatchObject({ payload: { links: ["https://www.iana.org/domains/"] } });
  application.append("link","http://127.0.0.1/internal");
  expect(memberInput(application)).toBeUndefined();
  expect(memberInput(form({ action: "suggest", title: "A suggestion", body: "x".repeat(2001) }))).toBeUndefined();
  expect(staffInput(form({ action: "invite", handle: "owner@example.test" }))).toBeUndefined();
  expect(staffInput(form({ action: "revoke_credit", id: "unknown" }))).toBeUndefined();
});

test("calculators preserve integer differences and handle missing and zero denominators locally", () => {
  const fetch = vi.spyOn(globalThis,"fetch");
  try {
    expect(readCount("999999999999999")).toBe(999999999999999);
    for (const bad of ["", "-1", "0.5", "1e3", "1,000", "1000000000000000"]) expect(readCount(bad)).toBeNull();
    expect(compareCounts(120,80)).toEqual({ delta: 40, multiplier: 1.5 });
    expect(compareCounts(80,120).delta).toBe(-40);
    expect(compareCounts(7,0)).toEqual({ delta: 7, multiplier: null });
    expect(compareCounts(7,null)).toEqual({ delta: null, multiplier: null });
    expect(engagementRate(50,1000)).toBe(5);
    expect(engagementRate(0,1000)).toBe(0);
    expect(engagementRate(50,0)).toBeNull();
    expect(engagementRate(50,null)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  } finally { fetch.mockRestore(); }
});
