import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "../../../components/ui/card";
import { Icon, type IconName } from "../../../components/ui/icon";
import { PageHeader } from "../../../components/ui/page-header";
import { InfoTip } from "../../../components/ui/info-tip";
import { bulkSelections, runBulkContent } from "../../../modules/fandoms/bulk-content";
import { loadBulkReview, type ManifestRow } from "../../../modules/fandoms/bulk-review";
import { readInitialContent } from "../../../modules/fandoms/initial-content";
import { ImportBatchForm, PublishBatchForm } from "../content-onboarding/forms";
import { EligibleDependencyImport } from "../content-onboarding/dependency-import";
import { currentStaff } from "../session";
import { canManagePlatform } from "../staff-links";
import { OnboardingGuide } from "./onboarding-guide";
import { PublishingPolicy } from "./publishing-policy";

const path = "/admin/content";
const modules = [
  ["resources", "Resources", "/admin/resources", "discover"], ["fandoms", "Fandoms", "/admin/fandoms", "chat"],
  ["archive", "Archive", "/admin/archive", "archive"], ["creators", "Creators", "/admin/creators", "account"],
  ["packs", "Starter Packs", "/admin/starter-packs", "layers"],
] as const satisfies readonly (readonly [string, string, string, IconName])[];
const tabs = [["overview", "Overview", "home"], ["all", "All content", "grid"], ["drafts", "Drafts", "docs"],
  ["review", "Review", "check"], ["published", "Published", "globe"], ["import", "Import", "database"],
  ["dependencies", "Dependencies", "layers"]] as const;
const size = 25;
const moduleLabels = { all: "All modules", foundation: "Foundation content", dependencies: "Dependent content",
  resources: "Resources", fandoms: "Fandoms", archive: "Archive", creators: "Creators", packs: "Starter Packs",
  associations: "Associations", alternatives: "Resource alternatives", taxonomy: "Taxonomy" };
const dependencyModules: readonly ManifestRow["module"][] = ["creators", "packs", "associations", "alternatives"];
const dependencyTarget = /^(resource|fandom|creator|archive|pack):([a-z0-9-]+)$/;
type InventoryRow = {
  module: ManifestRow["module"]; slug: string; title: string; state: "draft" | "published" | "withdrawn" | "hidden";
  href: string; updated: string | null;
};
type StudioRow = Omit<ManifestRow, "state"> & { state: ManifestRow["state"] | "withdrawn" | "hidden"; updated?: string | null };

export default async function ContentStudio({ searchParams }: PageProps<"/admin/content">) {
  const staff = await currentStaff();
  if (staff.state !== "ready" || staff.role === "moderator") notFound();
  const manage = canManagePlatform(staff.role);
  const query = await searchParams;
  const view = tabs.find(([key]) => key === query.view)?.[0] ?? "overview";
  const selection = bulkSelections.find((module) => module === query.module) ?? "all";
  const allDependencies = view === "dependencies" && (selection === "all" || selection === "dependencies");
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 120) : "";
  const page = typeof query.page === "string" && /^\d{1,2}$/.test(query.page) ? Math.max(1, Number(query.page)) : 1;
  const filter = (name: string, allowed: string[]) => allowed.find((value) => value === query[name]) ?? "";
  const state = filter("state", ["ready", "draft", "published", "pending", "conflict", "skipped", "reused", "withdrawn", "hidden"]);
  const source = filter("source", ["verified", "unverified"]);
  const dependency = filter("dependency", ["waiting", "clear"]);
  const sort = filter("sort", ["title", "module", "updated"]);
  const { pool } = staff.settings;
  const [report, policy, publicTotals, activity, inventory] = await Promise.all([
    manage ? runBulkContent(pool, staff.sessionId, readInitialContent(), {
      selection: view === "overview" ? "all" : allDependencies ? "eligible-dependencies" : selection,
      query: view === "overview" ? "" : q,
    }).catch(() => null) : null,
    view === "overview" || view === "review" ? pool.query<{ trusted: boolean | null }>(
      "SELECT public.editorial_publication_policy($1) AS trusted", [staff.sessionId]).catch(() => null) : null,
    view === "overview" ? pool.query<{ module: string; total: number }>(`
      SELECT 'resources' AS module,count(*)::int AS total FROM public.directory_resource
      UNION ALL SELECT 'fandoms',count(*)::int FROM public.fandom_catalog
      UNION ALL SELECT 'archive',count(*)::int FROM public.archive_catalog
      UNION ALL SELECT 'creators',count(*)::int FROM public.creator_catalog
      UNION ALL SELECT 'packs',count(*)::int FROM public.starter_pack_catalog`).then(({ rows }) => rows).catch(() => []) : [],
    view === "overview" && manage ? pool.query<{ data: { imports: { selection: string; at: string }[]; publications: { kind: string; value: string; at: string }[] } }>(
      "SELECT public.editorial_studio_activity($1) AS data", [staff.sessionId]).then(({ rows }) => rows[0]?.data).catch(() => undefined) : undefined,
    manage && ["overview", "all", "drafts", "published"].includes(view) ? pool.query<{ data: InventoryRow[] }>(
      "SELECT public.editorial_studio_inventory($1) AS data", [staff.sessionId]).then(({ rows }) => rows[0]?.data ?? null).catch(() => null) : null,
  ]);
  const manifest = report?.rows ?? [];
  const candidates: StudioRow[] = [...manifest];
  if (!query.batch && inventory) for (const entry of inventory.slice(0, 500)) {
    const key = (row: StudioRow) => row.module === entry.module && row.slug === entry.slug && row.state === entry.state;
    const prepared = candidates.find((row) => key(row) && (row.module !== "resources" || row.state !== "draft" || row.href === entry.href));
    if (prepared) prepared.updated = entry.updated;
    else if ((selection === "all" || selection === entry.module ||
      selection === "foundation" && ["resources", "fandoms", "archive"].includes(entry.module) ||
      selection === "dependencies" && ["creators", "packs"].includes(entry.module)) &&
      (!q || `${entry.slug} ${entry.title}`.normalize("NFC").toLowerCase().includes(q.normalize("NFC").toLowerCase()))) {
      candidates.push({ ...entry, id: entry.module + "/" + entry.href + "/" + entry.state });
    }
  }
  const matches = candidates.filter((row) =>
    (!source || row.sourceStatus === source) && (!dependency || (row.state === "pending") === (dependency === "waiting")));
  const rows = matches.filter((row) =>
    (!state || row.state === state) &&
    (view !== "published" || row.state === "published") &&
    ((view !== "review" && view !== "drafts") || row.state === "draft") &&
    (view !== "dependencies" || (allDependencies || dependencyModules.includes(row.module)) && (row.state === "pending" || row.state === "conflict")));
  if (sort === "title") rows.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === "module") rows.sort((a, b) => a.module.localeCompare(b.module) || a.title.localeCompare(b.title));
  if (sort === "updated") rows.sort((a, b) => (b.updated ?? "").localeCompare(a.updated ?? "") || a.title.localeCompare(b.title));
  const href = (next: number) => path + "?" + new URLSearchParams({ view, module: selection, q, state, source, dependency, sort, page: String(next),
    ...(report && query.batch ? { batch: report.batch } : {}) });
  const currentPage = view === "review" ? Math.min(page, Math.max(1, Math.ceil(rows.length / size))) : page;
  const visible = rows.slice((currentPage - 1) * size, currentPage * size);
  const reviewRows = view === "review" && manage ? await Promise.all(rows.map(async (row) => {
    const draft = await loadBulkReview(pool, staff.sessionId, { ...row, state: "draft" }).catch(() => null);
    const moduleIcon: IconName = modules.find(([key]) => key === row.module)?.[3] ?? "docs";
    return { id: row.id, value: row.id + "|" + (draft?.token ?? ""), title: draft?.title ?? row.title,
      module: moduleLabels[row.module], icon: row.module === "associations" ? "chat" as const : moduleIcon,
      href: draft?.href ?? row.href ?? "/admin/reviews", eligible: draft?.eligible ?? false,
      detail: draft?.detail ?? row.detail ?? "Eligibility could not be verified. Reload or open individual review.", evidence: draft?.evidence ?? [],
      context: draft?.context ?? [] };
  })) : [];
  const readyCount = view === "overview" && manage ? (await Promise.all(manifest.filter((row) => row.state === "draft")
    .map((row) => loadBulkReview(pool, staff.sessionId, row).catch(() => null)))).filter((row) => row?.eligible).length : 0;
  const foundation = [["taxonomy", "Taxonomy"], ["resources", "Resources"], ["fandoms", "Fandoms"], ["archive", "Archive"]] as const;
  const dependent = [["creators", "Creators"], ["packs", "Starter Packs"], ["associations", "Associations"], ["alternatives", "Alternatives"]] as const;
  const breakdown = (group: readonly (readonly [ManifestRow["module"], string])[], states: ManifestRow["state"][]) =>
    group.map(([key, label]) => ({ label, count: manifest.filter((row) => row.module === key && states.includes(row.state)).length }));
  const total = (counts: { count: number }[]) => counts.reduce((sum, { count }) => sum + count, 0);
  const toImport = breakdown(foundation, ["ready", "pending", "conflict"]);
  const foundationDrafts = breakdown(foundation.slice(1), ["draft"]);
  const toResolve = breakdown(dependent, ["ready", "pending", "conflict"]);
  const dependentDrafts = breakdown(dependent, ["draft"]);
  const readyToResolve = total(breakdown(dependent, ["ready"]));
  const importComplete = total(toImport) === 0;
  const foundationComplete = importComplete && total(foundationDrafts) === 0;
  const dependenciesComplete = foundationComplete && total(toResolve) === 0;
  const next = !report ? 0 : !importComplete ? 1 : !foundationComplete ? 2 : readyToResolve ? 3
    : total(dependentDrafts) ? 4 : !dependenciesComplete ? 3 : 5;
  const stages = [
    { title: "Prepare manifests", detail: `${report?.total ?? 0} entries validated. ${report?.counts.skipped ?? 0} excluded by source review.`,
      href: path + "?view=import", action: "View import plan", complete: !!report },
    { title: "Import foundation", detail: importComplete ? "Foundation drafts and taxonomy are in the workspace." : "Review the import plan and resolve any conflicts before importing.",
      href: path + "?view=import&module=foundation", action: "Open foundation import", complete: importComplete, breakdown: toImport },
    { title: "Publish foundation", detail: foundationComplete ? "Foundation records are published." : "Review the evidence and publish the eligible drafts that unlock dependent records.",
      href: path + "?view=review&module=foundation", action: "Review foundation drafts", complete: foundationComplete, breakdown: foundationDrafts },
    { title: "Resolve dependencies", detail: readyToResolve ? `${readyToResolve} dependents are ready to import.`
      : dependenciesComplete ? "Eligible dependents have been processed." : "Inspect the published targets required by each waiting record.",
      href: path + "?view=dependencies", action: "Open dependencies", complete: dependenciesComplete, breakdown: toResolve },
    { title: "Review dependent drafts", detail: "Publish eligible records and approve imported associations in Review.",
      href: path + "?view=review&module=dependencies", action: "Review dependent drafts",
      complete: dependenciesComplete && total(dependentDrafts) === 0, breakdown: dependentDrafts },
    { title: "Verify public integration", detail: "Check Discover, search, and linked community pages after publication.",
      href: "/discover", action: "Open Discover", complete: false },
  ];
  const trusted = policy?.rows[0]?.trusted ?? null;
  const waitingByTarget = new Map<string, typeof rows>();
  let manualReview = 0;
  if (view === "dependencies") for (const row of rows) {
    const targets = row.detail?.split(", ") ?? [];
    const needsReview = row.state === "conflict" || !targets.length || !targets.every((target) => dependencyTarget.test(target));
    if (needsReview) manualReview++;
    for (const target of needsReview ? ["Editorial review"] : targets) {
      const list = waitingByTarget.get(target) ?? [];
      list.push(row);
      waitingByTarget.set(target, list);
    }
  }
  const targetEditor = (target: string) => {
    const match = dependencyTarget.exec(target);
    if (!match) return;
    const [, kind, slug] = match;
    if (kind === "resource") return path + "?view=review&module=resources&q=" + encodeURIComponent(slug);
    const section = modules.find(([key]) => key === (kind === "archive" ? kind : kind + "s"));
    return section ? section[2] + "/" + slug : undefined;
  };
  return <section className="liquid-workspace liquid-studio space-y-4">
    <PageHeader title="Content Studio" info={<InfoTip topic="staff.content-onboarding" />}
      description="Manage drafts, publishing, imports and related records." />
    <nav aria-label="Content Studio" className="studio-tabs">
      {tabs.filter(([key]) => manage || key === "overview").map(([key, label, icon]) =>
        <Link key={key} href={path + "?view=" + key} aria-current={view === key ? "page" : undefined}
          className={`button ${view === key ? "button--primary" : "button--ghost"}`}><Icon name={icon} size={16} />{label}</Link>)}
    </nav>
    {(view === "overview" || view === "review") && <PublishingPolicy key={`${view}:${trusted}:${query.policy}`}
      trusted={trusted} owner={staff.role === "owner"} canPublish={manage} returnTo={href(currentPage)}
      outcome={typeof query.policy === "string" ? query.policy : undefined} />}
    {view === "overview" || !manage ? <div className="studio-overview">
      {manage && report && <>
        <ul className="studio-metrics" aria-label="Editorial counts">
          {[
            ["all", "Editorial records", inventory ? inventory.length > 500 ? "500+" : inventory.length : "—"],
            ["published", "Published sitewide", publicTotals.length ? publicTotals.reduce((sum, row) => sum + row.total, 0) : "—"],
            ["drafts", inventory && inventory.length <= 500 ? "Drafts" : "Intake drafts",
              inventory && inventory.length <= 500 ? inventory.filter(({ state }) => state === "draft").length : report.counts.draft],
            ["review", "Eligible to publish", readyCount],
            ["all&state=conflict", "Conflicts", report.counts.conflict],
            ["dependencies", "Waiting on dependencies", report.counts.pending],
          ].map(([destination, label, count]) => <li key={destination}><Link className="studio-metric" href={path + "?view=" + destination}>
            <strong>{count}</strong><span>{label}</span></Link></li>)}
        </ul>
        <OnboardingGuide stages={stages} next={next} />
      </>}
      <section className="space-y-2" aria-labelledby="studio-modules-title">
        <h2 className="text-subhead font-semibold" id="studio-modules-title">Content modules</h2>
        <ul className="studio-modules">{modules.map(([key, label, manageHref, icon]) => {
          const draftCount = inventory && inventory.length <= 500
            ? inventory.filter((row) => row.module === key && row.state === "draft").length
            : report ? manifest.filter((row) => row.module === key && row.state === "draft").length : undefined;
          return <li key={key} className="studio-module">
            <Link className="studio-module-link" href={manageHref}><Icon name={icon} />{label}</Link>
            <dl className="studio-module-counts">
              <div><dt>Published</dt><dd>{publicTotals.find((row) => row.module === key)?.total ?? "—"}</dd></div>
              {draftCount !== undefined && <div><dt>{inventory && inventory.length <= 500 ? "Drafts" : "Intake drafts"}</dt>
                <dd><Link className="link" href={path + "?view=drafts&module=" + key}>{draftCount}</Link></dd></div>}
            </dl>
          </li>;
        })}</ul>
      </section>
      {manage && activity && <div className="grid gap-2 sm:grid-cols-2">
          <Card><h2 className="font-semibold">Recent imports</h2>{activity.imports.length ? <ul>{activity.imports.map((item) =>
            <li key={item.at}>{item.selection} · {item.at.slice(0, 10)}</li>)}</ul> : <p>No staff import runs.</p>}</Card>
          <Card><h2 className="font-semibold">Recent publication decisions</h2>{activity.publications.length ? <ul>{activity.publications.map((item, index) =>
            <li key={index}>{item.kind} · {item.at.slice(0, 10)}</li>)}</ul> : <p>No publication decisions recorded.</p>}</Card>
        </div>}
    </div> : !report ? <p role="status">Content Studio is temporarily unavailable. Apply the current database migration and reload.</p> : <>
      {view !== "import" && <form className="studio-review-filters" action={path}>
        <input type="hidden" name="view" value={view} />
        <div className="studio-review-filter-row">
          <label>Search<input className="input" name="q" defaultValue={q} maxLength={120} /></label>
          <label>Module<select className="input" name="module" defaultValue={selection}>
            {bulkSelections.map((value) => <option key={value} value={value}>{moduleLabels[value]}</option>)}</select></label>
          <button className="button">Apply filters</button>
        </div>
        <details open={!!(state || source || dependency || query.batch || sort) || undefined}>
          <summary>Advanced filters</summary>
          <div className="studio-review-filter-row">
        {view !== "review" && <label>State<select className="input" name="state" defaultValue={state}>
          <option value="">All states</option>{["ready", "draft", "published", "pending", "conflict", "skipped", "withdrawn", "hidden"].map((value) => <option key={value}>{value}</option>)}
        </select></label>}
        <label>Source<select className="input" name="source" defaultValue={source}><option value="">Any source</option><option value="verified">Checked</option><option value="unverified">Unverified</option></select></label>
        <label>Dependencies<select className="input" name="dependency" defaultValue={dependency}><option value="">Any</option><option value="waiting">Waiting</option><option value="clear">Clear</option></select></label>
        <label>Batch<select className="input" name="batch" defaultValue={typeof query.batch === "string" ? query.batch : ""}>
          <option value="">All prepared records</option><option value={report.batch}>Initial editorial intake</option>
        </select></label>
        <label>Sort<select className="input" name="sort" defaultValue={sort}><option value="">Default</option><option value="title">Title</option><option value="module">Module</option><option value="updated">Recently updated</option></select></label>
          </div>
        </details>
      </form>}
      {view === "import" && (process.env.NETLORE_EDITORIAL_BACKUP_DIR
        ? <ImportBatchForm batch={report.batch} selections={bulkSelections} value={query.module ? selection : ""} />
        : <p>Configure a verified local backup to enable draft imports.</p>)}
      {view === "dependencies" && <div className="space-y-2">
        {process.env.NETLORE_EDITORIAL_BACKUP_DIR ? <EligibleDependencyImport batch={report.batch} />
          : <p>Configure a verified local backup to enable draft imports.</p>}
        <p>{matches.filter((row) => (allDependencies || dependencyModules.includes(row.module)) && row.state === "ready").length} ready to import · {rows.length - manualReview} waiting on publication · {manualReview} need editorial review</p>
        {[...waitingByTarget].sort(([a], [b]) => a.localeCompare(b)).slice((page - 1) * size, page * size).map(([target, list]) => {
          const editor = targetEditor(target);
          return <details key={target} open={target === "Editorial review" || undefined} className="border-b border-rule pb-2"><summary>{target} · {list.length}</summary>
            {editor && <Link className="link" href={editor}>Open blocking record</Link>}
            <ul className="list-disc pl-5">{list.map((row) => {
              const revisionSlug = row.module === "alternatives" ? /^\/admin\/resources\/([a-z0-9-]+)$/.exec(row.href ?? "")?.[1] : undefined;
              return <li key={row.id}>{row.title} · {moduleLabels[row.module]}
                {target === "Editorial review" && <><p>{row.detail}</p>{revisionSlug
                  ? <Link className="link" href={`/discover/submit?resource=${revisionSlug}`}>Propose an edit</Link>
                  : row.href && <Link className="link" href={row.href}>Open record</Link>}</>}
              </li>;
            })}</ul></details>;
        })}
      </div>}
      {view === "review" && <section aria-labelledby="content-review-heading" className="space-y-3">
        <h2 className="text-subhead font-semibold" id="content-review-heading" tabIndex={-1}>{moduleLabels[selection]} review</h2>
        <PublishBatchForm key={`${href(1)}:${trusted}`} batch={report.batch} page={currentPage} associations={selection === "associations"}
          published={matches.filter(({ module, state }) => modules.some(([key]) => key === module) &&
            (state === "published" || state === "reused")).length}
          pending={reviewRows.length} blocked={reviewRows.filter(({ eligible }) => !eligible).length}
          rows={reviewRows.slice((currentPage - 1) * size, currentPage * size)}
          previous={currentPage > 1 ? href(currentPage - 1) : undefined}
          nextPage={currentPage * size < reviewRows.length ? href(currentPage + 1) : undefined} />
      </section>}
      {["all", "drafts", "published"].includes(view) && <div className="space-y-2">
        <p>{rows.length} matching records. {inventory && inventory.length > 500 && "The inventory shows the latest 500 records. "}
          <Link className="link" href={path + "?view=review&module=" + selection}>Review intake drafts</Link></p>
        <ul className="divide-y divide-rule">{visible.map((row) => <li key={row.id} className="grid gap-1 py-2 md:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_auto] md:items-center">
          <strong className="wrap-anywhere">{row.title}</strong><span>{row.module}</span><span className="capitalize">{row.state}</span>
          <span>{row.sourceStatus ?? row.detail ?? "—"}{row.updated && <time className="block text-meta text-ink-muted" dateTime={row.updated}>{row.updated.slice(0, 10)}</time>}</span>
          {row.href && ["draft", "published", "withdrawn", "hidden"].includes(row.state) && <Link className="link" href={row.href}>Open record</Link>}
        </li>)}</ul>
      </div>}
      {view !== "import" && view !== "review" && <nav className="flex flex-wrap gap-2" aria-label="Content pages">
        {page > 1 && <Link className="button" href={href(page - 1)}>Previous page</Link>}
        {page * size < (view === "dependencies" ? waitingByTarget.size : rows.length) && <Link className="button" href={href(page + 1)}>Next page</Link>}
      </nav>}
    </>}
  </section>;
}
