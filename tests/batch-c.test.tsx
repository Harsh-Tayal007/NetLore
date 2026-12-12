import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import ToolPage, { generateMetadata } from "../src/app/(public)/tools/[slug]/page";
import ToolsPage from "../src/app/(public)/tools/page";
import { tools } from "../src/app/(public)/tools/catalog";
import { loadNetworkReport } from "../src/app/(public)/tools/network-actions";
import StaffSettings from "../src/app/admin/settings/page";
import { staffLinks } from "../src/app/admin/staff-links";
import UsersAndRoles from "../src/app/admin/users/page";
import { isGeneratedHandle } from "../src/components/profile-handle";

const boundary = vi.hoisted(() => ({ staff: vi.fn(), snapshot: vi.fn(), pool: vi.fn(), ready: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../src/modules/platform/auth/runtime", () => ({ getAuthRuntime: () => null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("../src/app/(public)/tools/network-runtime", () => ({
  networkPool: boundary.pool, networkToolsAvailable: boundary.ready,
}));
vi.mock("../src/app/admin/session", () => ({ currentStaff: boundary.staff, staffSession: vi.fn() }));
vi.mock("../src/modules/platform/access", async (load) => ({
  ...await load<typeof import("../src/modules/platform/access")>(),
  platformSnapshot: boundary.snapshot,
}));

test("each tool has a local example, a live result region, and a link to its exact docs topic", async () => {
  for (const slug of Object.keys(tools)) {
    const html = renderToStaticMarkup(await ToolPage({ params: Promise.resolve({ slug }) }));
    expect(html).toContain("Try an example");
    expect(html).toMatch(/aria-live="polite"|role="status"/);
    expect(html).toContain(`href="/docs/tools#${slug}"`);
    expect(html).toContain("How it works");
    expect(html).toContain("Limits");
    expect(html).toContain("Privacy");
  }
});

test("network tools show a disabled state and are excluded from indexing without a ready checker", async () => {
  boundary.ready.mockResolvedValue(false);
  const hub = renderToStaticMarkup(await ToolsPage());
  expect(hub).toContain('aria-label="Find a tool"');
  expect(hub).toContain("Network checker unavailable");
  expect(hub).toContain("Runs in your browser");
  for (const slug of ["website-status", "redirect-checker", "website-metadata"]) {
    const props = { params: Promise.resolve({ slug }) };
    expect(renderToStaticMarkup(await ToolPage(props))).toContain("unavailable until an isolated network checker is online");
    expect(await generateMetadata(props)).toMatchObject({ robots: { index: false } });
  }
  const form = new FormData();
  form.set("slug", "mdn-web-docs");
  boundary.pool.mockReturnValue(undefined);
  await expect(loadNetworkReport({ state: "idle" }, form)).resolves.toEqual({ state: "disabled" });
  const query = vi.fn();
  boundary.pool.mockReturnValue({ query });
  form.set("slug", "https://arbitrary.example.org/");
  await expect(loadNetworkReport({ state: "idle" }, form)).resolves.toEqual({ state: "invalid" });
  expect(query).not.toHaveBeenCalled();
});

test("staff navigation and management pages enforce the existing roles", async () => {
  for (const role of ["editor", "moderator"] as const) {
    const hrefs = staffLinks(role).map(({ href }) => href);
    expect(hrefs).not.toContain("/admin/users");
    expect(hrefs).not.toContain("/admin/settings");
    boundary.staff.mockResolvedValue({ state: "ready", role });
    for (const page of [UsersAndRoles, StaffSettings]) {
      await expect(page()).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    }
  }
  for (const state of ["anonymous", "needs_mfa", "denied", "unavailable"]) {
    boundary.staff.mockResolvedValue({ state });
    await expect(UsersAndRoles()).resolves.toBeNull();
    await expect(StaffSettings()).resolves.toBeNull();
  }
  expect(boundary.snapshot).not.toHaveBeenCalled();
  for (const role of ["owner", "admin"] as const) {
    expect(staffLinks(role).map(({ href }) => href)).toEqual(expect.arrayContaining(["/admin/users", "/admin/settings"]));
  }
});

test("the generated handle pattern does not obscure ordinary handles", () => {
  expect(isGeneratedHandle("user_0123456789abcdef01234567")).toBe(true);
  expect(isGeneratedHandle("user_editor")).toBe(false);
  expect(isGeneratedHandle("alice")).toBe(false);
});
