import type { Pool } from "pg";
import { staffArchiveEntry } from "../archive/repository";
import { changeCreator, creatorHasUnavailableLinks, creatorStaff, type CreatorDraft } from "../creators/repository";
import { directoryUrl } from "../directory/input";
import { editorialNoteInput } from "../editorial/input";
import { publicationReason } from "../editorial/messages";
import { editorialResult, reviewDetail } from "../editorial/repository";
import { mutatePack, packHasUnavailableRecords, staffPacks, type StaffPack } from "../starter-packs/repository";
import type { runBulkContent } from "./bulk-content";
import { fandomStaff, mutateFandom } from "./repository";

export type ManifestRow = Awaited<ReturnType<typeof runBulkContent>>["rows"][number];
type Evidence = { text: string; href?: string };
type ReviewItem = {
  token: string; title: string; href: string; eligible: boolean; detail: string; evidence: Evidence[]; context?: Evidence[];
  reasonRequired?: boolean;
  publish: (note: string) => Promise<string>;
};

function source(text: string, href?: string): Evidence {
  return { text, href: href ? directoryUrl(href)?.href : undefined };
}

export async function loadBulkReview(pool: Pool, session: string, row: ManifestRow): Promise<ReviewItem | null> {
  const { module, slug, title, href } = row;
  if (!href || row.state !== "draft") return null;
  if (module === "associations" && row.association) {
    const { fandom, resource } = row.association;
    const community = await fandomStaff(pool, session, fandom, null, false);
    const link = community?.links.find((item) => item.kind === "resource" && item.slug === resource);
    if (!community || !link || link.approved) return null;
    const published = community.state === "published" && community.published !== null;
    return {
      token: `${community.head}:${link.token}`, title: `${community.title} · ${link.title}`,
      href: href + "#fandom-associations", eligible: published && community.canManage && link.canApprove,
      detail: !published ? "The fandom must be published first." : !community.canManage ? "Owner or Admin access required."
        : !link.canApprove ? "A different reviewer must approve this link under the current policy." : "Ready to approve.",
      evidence: [source(link.title ?? resource, row.source)],
      context: [source(`Fandom · ${community.title}`), source(link.spoiler ? "Spoiler disclosure enabled" : "Visible without a spoiler disclosure")],
      publish: () => mutateFandom(pool, session, { operation: "approve", slug: fandom, expected: community.head,
        payload: { kind: link.kind, id: link.id, token: link.token } }),
    };
  }
  if (module === "resources" || module === "alternatives") {
    const id = /^\/admin\/reviews\/([a-f0-9-]{36})$/.exec(href)?.[1];
    const draft = id ? await reviewDetail(pool, session, id) : null;
    if (!id || !draft || draft.state !== "pending") return null;
    const check = draft.highRisk ? "individual_review" : draft.publicationStatus ??
      await editorialResult(pool, "SELECT public.editorial_studio_resource_check($1,$2) AS result", [session, id]);
    const eligible = check === "ok";
    return { token: id, title: draft.payload.title, href, eligible,
      reasonRequired: draft.reasonRequired,
      detail: publicationReason(check),
      evidence: draft.payload.claims.slice(0, 3).map((claim) => source(claim.value, claim.evidenceUrl)),
      context: [source(draft.payload.description), source("Canonical URL", draft.payload.canonicalUrl),
        source("Categories · " + draft.payload.categories.join(", ")),
        ...(draft.base ? [source("Current revision " + draft.baseRevision + " · " + draft.base.title),
          source("Changed fields · " + (["title", "description", "canonicalUrl", "categories", "claims", "alternatives"] as const)
            .filter((field) => JSON.stringify(draft.base?.[field]) !== JSON.stringify(draft.payload[field])).join(", "))] : []),
        ...draft.decisions.slice(-3).map((item) => source(item.decision + " · " + item.reviewer + " · " + item.reason))],
      publish: (reason) => editorialResult(pool, "SELECT public.editorial_review($1,$2,$3,'approve',$4) AS result",
        [session, id, draft.baseRevision, reason || draft.automaticReason]) };
  }
  if (module === "archive") {
    const entry = await staffArchiveEntry(pool, session, slug, null);
    const draft = entry?.selected;
    if (!entry || !draft || draft.state !== "pending") return null;
    return { token: String(draft.number), title: draft.document.title, href: href + "?revision=" + draft.number,
      eligible: draft.canPublish && entry.state !== "hidden" && draft.base === entry.current && entry.kind !== "ratio",
      detail: entry.kind === "ratio" ? "Open individual review to publish this ratio." : entry.state === "hidden" ? "This entry is withdrawn."
        : draft.base !== entry.current ? publicationReason("stale") : "Open individual review to check the author and publishing policy.",
      evidence: draft.document.sources.slice(0, 3).map((item) => source(item.context, item.url)),
      context: [source(draft.document.summary), ...(entry.current ? [source("Current revision " + entry.current)] : [])],
      publish: (note) => editorialResult(pool, "SELECT public.decide_archive($1,$2,$3,'publish',$4) AS result", [session, slug, draft.number, note]) };
  }
  if (module === "fandoms") {
    const draft = await fandomStaff(pool, session, slug, null, false);
    if (!draft || draft.head === draft.published || draft.state === "withdrawn") return null;
    return { token: String(draft.head), title: draft.title, href, eligible: draft.canPublish,
      detail: "Open the fandom editor to check the author and publishing policy.", evidence: [source(draft.summary, row.source)],
      context: [source("Category · " + draft.category), ...draft.draftTags.map((tag) => source(tag))],
      publish: (note) => mutateFandom(pool, session, { operation: "publish", slug, expected: draft.head, payload: { publicationNote: note } }) };
  }
  if (module === "creators") {
    const draft = await creatorStaff<CreatorDraft>(pool, session, slug);
    if (!draft || draft.head === draft.current || draft.state === "withdrawn") return null;
    const unavailable = draft.canPublish && await creatorHasUnavailableLinks(pool, draft);
    return { token: String(draft.head), title: draft.title, href, eligible: draft.canPublish && !unavailable,
      detail: unavailable ? "Publish or replace the unavailable linked record." : "Open the Creator editor to check the author and publishing policy.",
      evidence: draft.evidence.slice(0, 3).map((item) => source(item.note, item.url)),
      context: [source(draft.summary), ...draft.accounts.slice(0, 3).map((account) => source(account.handle, account.url))],
      publish: (note) => changeCreator(pool, session, "publish", slug, draft.head, { publicationNote: note }) };
  }
  if (module === "packs") {
    const draft = await staffPacks<StaffPack>(pool, session, slug);
    if (!draft || draft.head === draft.current || draft.state === "withdrawn") return null;
    const unavailable = packHasUnavailableRecords(draft);
    return { token: String(draft.head), title: draft.title || title, href, eligible: draft.canPublish && !unavailable,
      detail: unavailable ? "Publish or replace the unavailable record or fandom." : "Open the Starter Pack editor to check the author and publishing policy.",
      evidence: [source(draft.description), ...draft.items.slice(0, 3).map((item) => source(item.title ?? item.slug))],
      publish: (note) => mutatePack(pool, session, "publish", slug, draft.head, { publicationNote: note }) };
  }
  return null;
}

export async function reviewBulkSelection(pool: Pool, session: string, rows: ManifestRow[], selection: string[], note = "") {
  const { rows: [actor] } = await pool.query<{ staff_role: string }>("SELECT staff_role FROM public.platform_context($1)", [session]);
  if (!actor || !["owner", "admin"].includes(actor.staff_role)) throw new Error("An owner or administrator must review this selection.");
  const parsed = editorialNoteInput.safeParse(note);
  if (!selection.length || selection.length > 25 || !parsed.success) {
    throw new Error("Select up to 25 drafts. Editorial notes can contain up to 500 characters.");
  }
  const byId = new Map(rows.map((row) => [row.id, row]));
  const results = [];
  for (const selected of new Set(selection)) {
    const [id, token] = selected.split("|");
    const row = byId.get(id);
    if (!row) { results.push({ id, title: id, status: "missing" }); continue; }
    try {
      const draft = await loadBulkReview(pool, session, row);
      const status = !draft || draft.token !== token ? "changed" : !draft.eligible ? "ineligible" : await draft.publish(parsed.data);
      results.push({ id, title: draft?.title ?? row.title, status, detail: status === "ineligible" ? draft?.detail
        : status === "ok" && row.module === "associations" ? "Association approved" : undefined });
    } catch {
      results.push({ id, title: row.title, status: "unavailable" });
    }
  }
  return results;
}
