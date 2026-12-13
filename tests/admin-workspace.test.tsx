import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";
import Overview from "../src/app/admin/page";
import Reviews from "../src/app/admin/reviews/page";
import Operations from "../src/app/admin/operations/page";
import ProposalReview from "../src/app/admin/reviews/[id]/page";
import { ReviewQueue, reviewFilter, reviewQueueHref } from "../src/app/admin/reviews/review-queue";
import { AuditTimeline } from "../src/app/admin/staff-panels";
import { staffGroups, staffLinks } from "../src/app/admin/staff-links";
import type { currentStaff } from "../src/app/admin/session";

const boundary = vi.hoisted(() => ({ staff: vi.fn(), snapshot: vi.fn(), queue: vi.fn(), links: vi.fn(), detail: vi.fn(), operations: vi.fn() }));
vi.mock("../src/modules/fandoms/repository", () => ({ pendingFandomAssociations: boundary.links }));
vi.mock("server-only", () => ({}));
vi.mock("../src/app/admin/session", () => ({ currentStaff: boundary.staff, staffSession: vi.fn() }));
vi.mock("../src/modules/platform/access", async (load) => ({
  ...await load<typeof import("../src/modules/platform/access")>(),
  platformSnapshot: boundary.snapshot,
}));
vi.mock("../src/modules/editorial/repository", async (load) => ({
  ...await load<typeof import("../src/modules/editorial/repository")>(),
  editorialQueue: boundary.queue, reviewDetail: boundary.detail,
}));
vi.mock("../src/modules/platform/health", () => ({ databaseReady: async () => true }));
vi.mock("../src/modules/platform/operations", () => ({ readOperations: boundary.operations }));

const id = "15d1d3ac-bd3b-4bf6-8d97-95155748d089";
const after = "4e5cb21a-6d8b-4ac0-834b-09df35f9e8bd";
const pool = { query: vi.fn(async () => ({ rows: [{ result: [] }] })) };
const ready = { state: "ready", role: "editor", sessionId: "fixture-session", settings: { pool } } as const;
const record = { title: "Example resource", canonicalUrl: "https://example.com/", description: "Example reference",
  categories: [], claims: [], alternatives: [] };
const params = Promise.resolve({ id });

beforeEach(() => {
  vi.resetAllMocks();
  boundary.staff.mockResolvedValue(ready);
  boundary.queue.mockResolvedValue([]);
  boundary.links.mockResolvedValue({ count: 0, rows: [], next: null });
});

test("staff menu groups expose the same protected routes for each role", () => {
  const editor = staffLinks("editor").map(({ href }) => href);
  const moderator = staffLinks("moderator").map(({ href }) => href);
  const owner = staffLinks("owner").map(({ href }) => href);
  expect(editor).toContain("/admin/reviews");
  expect(editor).not.toContain("/admin/reports");
  expect(editor).not.toContain("/admin/settings#staff-audit");
  expect(editor).not.toContain("/admin/operations");
  expect(moderator).toContain("/admin/reports");
  expect(moderator).toContain("/admin/contributors?tab=suggestions");
  expect(moderator).not.toContain("/admin/reviews");
  expect(owner).toEqual(expect.arrayContaining(["/admin#system-health", "/admin/settings#staff-audit", "/admin/rights", "/admin/operations"]));
  expect(staffGroups("owner").map(({ label }) => label)).toEqual(["Workspace", "Content", "Administration"]);
});

test("Content Studio groups the five module links without changing role visibility", () => {
  const modules = ["/admin/resources", "/admin/fandoms", "/admin/archive", "/admin/creators", "/admin/starter-packs"];
  for (const role of ["owner", "admin", "editor"] as const) {
    const links = staffGroups(role).flatMap(({ items }) => items);
    expect(links.find(({ href }) => href === "/admin/content")?.children?.map(({ href }) => href)).toEqual(modules);
    expect(links.some(({ href }) => modules.includes(href))).toBe(false);
    expect(staffLinks(role).map(({ href }) => href)).toEqual(expect.arrayContaining(modules));
  }
  expect(staffLinks("moderator").some(({ href }) => href === "/admin/content" || modules.includes(href))).toBe(false);
});

test("operations guards the snapshot and distinguishes recorded zero from missing data", async () => {
  const query = () => Operations({ searchParams: Promise.resolve({}) });
  await expect(query()).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  expect(boundary.operations).not.toHaveBeenCalled();

  boundary.staff.mockResolvedValue({ ...ready, role: "owner" });
  boundary.operations.mockResolvedValue({
    measuredAt: "2026-12-03T00:00:00Z", fetchReady: false, canRetry: false,
    queue: { queued: 0, running: 0, expired: 0, dead: 0, oldestQueuedAt: null },
    lastCompletedAt: null, lastCheckAt: null, lastSuccessAt: null,
    lastDelivery: { at: "2026-12-03T00:00:00Z", created: 0 },
    workers: [], recentJobs: [], deadJobs: [],
  });
  const html = renderToStaticMarkup(await query());
  expect(html).toContain("No heartbeat recorded");
  expect(html).toContain("No verified worker");
  expect(html).toContain("0 created");
  expect(html).toContain("No record");
  vi.stubEnv("NETLORE_WORKER_MODE", "scheduled");
  try {
    const scheduled = renderToStaticMarkup(await query());
    expect(scheduled).toContain("Awaiting first run");
    expect(scheduled).toContain("Next scheduled hour");
    expect(scheduled).not.toContain("No heartbeat recorded");
    expect(scheduled).not.toContain("Worker instances");
  } finally { vi.unstubAllEnvs(); }
});

test("operations shows the same inspection readiness gate as the network tools", async () => {
  const readyCheck = vi.fn().mockResolvedValue({ rows: [{ ready: true }] });
  boundary.staff.mockResolvedValue({ ...ready, role: "owner", settings: { pool: { query: readyCheck } } });
  boundary.operations.mockResolvedValue(null);
  const query = async () => renderToStaticMarkup(await Operations({ searchParams: Promise.resolve({}) }));
  vi.stubEnv("NETLORE_NETWORK_TOOLS_ENABLED", "0");
  try {
    expect(await query()).toContain("Disabled");
    expect(readyCheck).not.toHaveBeenCalledWith(expect.stringContaining("network_tools_ready"));
    vi.stubEnv("NETLORE_NETWORK_TOOLS_ENABLED", "1");
    readyCheck.mockResolvedValue({ rows: [{ ready: false }] });
    expect(await query()).toContain("Awaiting verified inspection worker");
    expect(readyCheck).toHaveBeenCalledWith("SELECT public.network_tools_ready() AS ready");
  } finally {
    vi.unstubAllEnvs();
  }
});

test("overview preserves measured zero and scopes activity to the authorized snapshot", async () => {
  const editor = renderToStaticMarkup(await Overview({ searchParams: Promise.resolve({}) }));
  expect(editor).toContain("Pending Resource proposals");
  expect(editor).toContain("Pending Fandom links");
  expect(editor).toContain("Your review queues are clear.");
  expect(editor).toMatch(/>0<\/p>/);
  expect(editor).toContain("Unconfigured");
  expect(editor).not.toContain("Recent activity");
  expect(boundary.snapshot).not.toHaveBeenCalled();

  boundary.staff.mockResolvedValue({ ...ready, role: "owner", settings: { pool: { query: async () => ({ rows: [{ result: [] }] }) } } });
  boundary.snapshot.mockResolvedValue({ audit: [{ id: "1", action: "role.grant", target: "alice", value: "editor", occurred_at: "2026-12-03T01:00:00Z" }] });
  const owner = renderToStaticMarkup(await Overview({ searchParams: Promise.resolve({}) }));
  expect(boundary.snapshot).toHaveBeenCalledOnce();
  expect(owner).toContain("Staff role granted");
  expect(owner).not.toContain("alice");
});

test("pending Fandom links remain visible with no Resource proposals and only managers see bulk approval", async () => {
  boundary.links.mockResolvedValue({ count: 1, rows: [{ slug: "example", title: "Example", pending: 1, approvable: 1 }], next: null });
  const props = { searchParams: Promise.resolve({}) };
  expect(renderToStaticMarkup(await Overview(props))).not.toContain("Your review queues are clear.");
  const renderReviews = async () => new Response(await renderToReadableStream(await Reviews(props))).text();
  const editor = await renderReviews();
  expect(editor).toMatch(/Pending Fandom associations(?:<!-- -->)? · 1<\/h2>/);
  expect(editor).toContain("/admin/fandoms/example#fandom-associations");
  expect(editor).not.toContain("/admin/content?view=review&amp;module=associations");
  boundary.staff.mockResolvedValue({ ...ready, role: "owner" });
  expect(await renderReviews()).toContain("/admin/content?view=review&amp;module=associations");
});

test("queue links preserve validated filters and current proposal", async () => {
  const filter = reviewFilter({ state: "published", after });
  expect(reviewQueueHref(filter, id)).toBe(`/admin/reviews/${id}?state=published&after=${after}`);
  expect(reviewFilter({ state: "bad", after: "bad" })).toEqual({ state: "pending", after: null });
  boundary.queue.mockResolvedValue([{ id, title: "Example resource", state: "published", highRisk: true, approvals: 2, createdAt: "2026-12-03T01:00:00Z" }]);
  const staff = ready as unknown as Extract<Awaited<ReturnType<typeof currentStaff>>, { state: "ready" }>;
  const html = renderToStaticMarkup(await ReviewQueue({ staff, selected: id, filter }));
  expect(boundary.queue).toHaveBeenCalledWith(pool, "fixture-session", "reviews", "published", after);
  expect(html).toContain(`/admin/reviews/${id}?state=published&amp;after=${after}`);
  expect(html).toContain("2 of 2 approvals");
});

test("proposal decisions still depend on the existing capability and revision state", async () => {
  boundary.staff.mockResolvedValue({ ...ready, role: "moderator" });
  await expect(ProposalReview({ params, searchParams: Promise.resolve({}) })).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  expect(boundary.detail).not.toHaveBeenCalled();

  boundary.staff.mockResolvedValue(ready);
  const detail = { id, state: "pending", payload: record, base: record, baseRevision: 1, currentRevision: 2,
    proposer: "alice", highRisk: false, assigned: false, assignedToMe: false, revertRevision: null, decisions: [] };
  boundary.detail.mockResolvedValue({ ...detail, canReview: true });
  const page = await ProposalReview({ params, searchParams: Promise.resolve({}) });
  // The authenticated queue streams as a sibling. Render just the resolved proposal pane.
  const html = renderToStaticMarkup(page?.props.children[1]);
  expect(html).toContain("The base revision is stale.");
  expect(html).toContain(">Reject</button>");
  expect(html).not.toContain(">Approve</button>");
  expect(html).not.toContain("Claim proposal");

  boundary.detail.mockResolvedValue({ ...detail, currentRevision: 1, canReview: false });
  const readOnly = await ProposalReview({ params, searchParams: Promise.resolve({}) });
  expect(renderToStaticMarkup(readOnly?.props.children[1])).not.toContain("Review reason");
  expect(renderToStaticMarkup(readOnly?.props.children[1])).not.toContain(">Reject</button>");

  boundary.detail.mockResolvedValue({ ...detail, canReview: false, canPublish: false, canRejectUnchanged: true });
  const unchanged = await ProposalReview({ params, searchParams: Promise.resolve({}) });
  const cleanup = renderToStaticMarkup(unchanged?.props.children[1]);
  expect(cleanup).toContain(">Reject</button>");
  expect(cleanup).toContain("matches its base revision");
  expect(cleanup).not.toContain("Claim proposal");
  expect(cleanup).not.toContain("Publish Resource");
});

test("full audit details keep the source and suppress raw account IDs", () => {
  const html = renderToStaticMarkup(<AuditTimeline events={[{
    id: "1", action: "account.delete", target_type: "account", reason_code: "account_request",
    target: "internal-account-id", value: "deleted", occurred_at: "2026-12-03T01:00:00Z",
  }]} />);
  expect(html).toContain("Account request");
  expect(html).toContain("Event details");
  expect(html).not.toContain("internal-account-id");
});
