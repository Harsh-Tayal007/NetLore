import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import Stepper, { Step, stepperGliderBounds, usesStepperRail } from "../src/components/vendor/react-bits-stepper";
import { DraftSteps, PublicationSteps } from "../src/app/admin/content-onboarding/editorial-stepper";
import { editorialResultStep, extendEditorialSelection, lockEditorialRequest } from "../src/app/admin/content-onboarding/workflow-state";
import { OnboardingGuide } from "../src/app/admin/content/onboarding-guide";
import { PublishingPolicy } from "../src/app/admin/content/publishing-policy";
import { PublishBatchForm } from "../src/app/admin/content-onboarding/forms";
import { EligibleDependencyImport } from "../src/app/admin/content-onboarding/dependency-import";
import { dependencyImportPlan, nextDependencyBatch } from "../src/modules/fandoms/dependency-import";

vi.mock("../src/app/admin/content-onboarding/actions", () => ({ changePublicationPolicy: vi.fn() }));

test("dependency batches retain the confirmed scope and use refreshed eligibility", () => {
  const rows = Array.from({ length: 90 }, (_, index) => ({ id: `deps/${index}`, title: `Draft ${index}`, module: "creators" as const, state: "ready" }));
  const initial = dependencyImportPlan(rows);
  const pending = new Set(initial.ready.map(({ id }) => id));
  const first = nextDependencyBatch(initial, pending);
  expect(first).toHaveLength(50);
  first.forEach((id) => pending.delete(id));
  const refreshed = dependencyImportPlan([...rows.slice(0, 1), ...rows.slice(50, 89),
    { id: "deps/new", title: "Newly eligible", module: "packs", state: "ready" }]);
  const next = nextDependencyBatch(refreshed, pending);
  expect(next).toEqual(rows.slice(50, 89).map(({ id }) => id));
});

test("the Dependencies workspace starts with one draft import action", () => {
  const html = renderToStaticMarkup(<EligibleDependencyImport batch="initial-123456abcdef" />);
  expect(html).toContain("Process all eligible dependencies");
  expect(html).not.toContain("Confirm draft import");
});

test("routine publication uses one confirmation with an initially collapsed optional note", () => {
  const dialog = renderToStaticMarkup(<form><PublicationSteps description="This Resource will become public." submitLabel="Publish Resource" /></form>);
  expect(dialog).toContain("This Resource will become public.");
  expect(dialog).toMatch(/<input type="checkbox"[^>]*required[^>]*>/);
  expect(dialog).toMatch(/<details><summary[^>]*>Add an editorial note \(optional\)<\/summary>/);
  expect(dialog).not.toMatch(/<textarea[^>]*required/);
  expect(dialog).toContain(">Publish Resource</span>");
  expect(dialog).not.toContain(">Continue</span>");

  const protectedDialog = renderToStaticMarkup(<form><PublicationSteps description="Confirm approval." submitLabel="Record approval" reasonRequired /></form>);
  expect(protectedDialog).toMatch(/<textarea[^>]*required/);
  expect(protectedDialog).not.toContain("<details>");
});

test("only the Owner sees the policy change action while Admins can publish", () => {
  const policy = { trusted: true, canPublish: true, returnTo: "/admin/content?view=review" };
  const admin = renderToStaticMarkup(<PublishingPolicy {...policy} owner={false} />);
  expect(admin).toContain("Trusted publishing");
  expect(admin).toContain("Your role can publish eligible drafts.");
  expect(admin).not.toContain("Change policy");
  const owner = renderToStaticMarkup(<PublishingPolicy {...policy} owner trusted={false} />);
  expect(owner).toContain("Independent review");
  expect(owner).toContain("Change policy");
});

test("pending Fandom links offer explicit approval in the association queue", () => {
  const html = renderToStaticMarkup(<PublishBatchForm associations batch="fixture" page={1} pending={1} published={0} blocked={0} rows={[
    { id: "associations/demo:reference", value: "associations/demo:reference|1:token", title: "Demo · Reference",
      href: "/admin/fandoms/demo#fandom-associations", module: "Associations", icon: "chat", eligible: true,
      detail: "Ready to approve.", evidence: [], context: [] },
  ]} />);
  expect(html).toContain("1 pending review · 0 blocked");
  expect(html).toContain("Approve selected");
  expect(html).toContain("Ready to approve");
  expect(html).not.toContain("0 published");
});

test("a blocked review page shows the recorded reason and disables publication", () => {
  const detail = "The base revision changed. Open the record and prepare an updated proposal.";
  const html = renderToStaticMarkup(<PublishBatchForm batch="fixture" page={1} pending={1} published={2} blocked={1} rows={[
    { id: "resources/stale", value: "resources/stale|1", title: "Stale Resource", href: "/admin/reviews/stale",
      module: "Resources", icon: "discover", eligible: false, detail, evidence: [], context: [] },
  ]} />);
  expect(html).toContain("2 published · 1 pending review · 1 blocked");
  expect(html).toContain(detail);
  expect(html).toMatch(/<button[^>]*disabled[^>]*>Publish selected<\/button>/);
});

test("selection keeps distinct drafts across pages within the server publication limit", () => {
  const first = Array.from({ length: 20 }, (_, id) => ({ id: String(id), token: "1" }));
  const second = Array.from({ length: 10 }, (_, index) => ({ id: String(index + 19), token: "2" }));
  const selected = extendEditorialSelection(first, second, (row) => row.id);
  expect(selected).toHaveLength(25);
  expect(selected[19]).toEqual({ id: "19", token: "2" });
  expect(selected.at(-1)?.id).toBe("24");
});

test("controlled Stepper renders the supplied stage and disables inaccessible future stages", () => {
  const html = renderToStaticMarkup(<Stepper step={2} linear width="100%">
    <Step title="Select">Selection pane</Step>
    <Step title="Validate">Validation pane</Step>
    <Step title="Publish">Publication pane</Step>
  </Stepper>);
  expect(html).toContain("Validation pane");
  expect(html).toContain('aria-current="step"');
  expect(html).toMatch(/aria-label="Step 3: Publish"[^>]*disabled/);
  expect(html).not.toContain("Publication pane");
});

test("a confirmation request is exclusive and an error leaves the active step unchanged", () => {
  const lock = { current: false };
  expect(lockEditorialRequest(lock)).toBe(true);
  expect(lockEditorialRequest(lock)).toBe(false);
  expect(editorialResultStep(3, { })).toBe(3);
  expect(editorialResultStep(3, { details: [] })).toBe(4);
});

test("draft steps keep form controls mounted and remove inactive fields from keyboard navigation", () => {
  const html = renderToStaticMarkup(<form><DraftSteps stages={[
    { title: "Details", content: <input name="title" required defaultValue="Saved while navigating" /> },
    { title: "Evidence", content: <textarea name="evidence" defaultValue="An existing source" /> },
  ]} /></form>);
  expect(html).toMatch(/data-draft-step="2"[^>]*hidden[^>]*inert/);
  expect(html).toContain('name="title"');
  expect(html).toContain("Saved while navigating");
  expect(html).toContain('name="evidence"');
  expect(html).toContain("An existing source");
  expect(html.indexOf('name="evidence"')).toBeLessThan(html.indexOf(">Continue</span>"));
});

test("onboarding indicators reflect recorded progress and show one contextual action", () => {
  const stages = [
    { title: "Import", complete: true, detail: "Drafts imported", href: "/admin/content?view=import", action: "View import" },
    { title: "Review", complete: false, detail: "Review eligible drafts", href: "/admin/content?view=review", action: "Review drafts",
      breakdown: [{ label: "Fandoms", count: 19 }] },
    { title: "Verify", complete: false, detail: "Check the public results", href: "/discover", action: "Open Discover" },
  ];
  const html = renderToStaticMarkup(<OnboardingGuide stages={stages} next={1} />);
  expect(html).toMatch(/data-complete="" aria-label="Step 1: Import">/);
  expect(html).toMatch(/aria-label="Step 2: Review" aria-current="step"/);
  expect(html).toMatch(/aria-label="Step 3: Verify"[^>]*disabled/);
  expect(html).toContain("<dt>Fandoms</dt><dd>19</dd>");
  expect(html).toContain(">Review drafts</a>");
  expect(html.match(/<a\b/g)).toHaveLength(1);
  expect(html).not.toContain(">Continue</span>");
  expect(html).not.toContain(">Back</span>");
});

test("the onboarding rail uses available workspace width after sidebar and padding", () => {
  const width = (viewport: number, collapsed = false) => {
    const sidebar = viewport >= 896 ? collapsed ? 64 : 232 : 0;
    const padding = Math.max(16, Math.min(viewport * 0.024, 32));
    return Math.min(880, viewport - sidebar - padding * 2);
  };
  const viewports = [320, 375, 430, 768, 1024, 1366, 1920];
  expect(viewports.map((viewport) => usesStepperRail("vertical", width(viewport))))
    .toEqual([false, false, false, true, true, true, true]);
  expect(usesStepperRail("vertical", width(900))).toBe(false);
  expect(usesStepperRail("vertical", width(900, true))).toBe(true);
  expect(usesStepperRail("vertical", 639)).toBe(false);
  expect(usesStepperRail("vertical", 640)).toBe(true);
  expect(viewports.every((viewport) => !usesStepperRail("horizontal", width(viewport)))).toBe(true);
});

test("the glider fits inside both a narrow row and a wrapped vertical track", () => {
  const rail = { left: 100.5, top: 60.5, width: 160.5, height: 210 };
  expect(stepperGliderBounds(rail, { left: 104.5, top: 170.5, width: 152.5, height: 64 }))
    .toEqual({ x: 4, y: 110, width: 152.5, height: 64 });
  expect(stepperGliderBounds(rail, { left: 105, top: 250, width: 200, height: 62 }))
    .toEqual({ x: 0, y: 148, width: 160.5, height: 62 });
  const row = { left: 20, top: 80, width: 260, height: 52 };
  expect(stepperGliderBounds(row, { left: 250, top: 80, width: 43, height: 44 }))
    .toEqual({ x: 217, y: 0, width: 43, height: 44 });
});
