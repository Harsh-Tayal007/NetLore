import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArchiveRecord } from "../../../../components/archive-document";
import { ArchiveRatio } from "../../../../components/archive-ratio";
import { Card } from "../../../../components/ui/card";
import { Disclosure } from "../../../../components/ui/disclosure";
import { EmptyState } from "../../../../components/ui/empty-state";
import { InfoTip } from "../../../../components/ui/info-tip";
import { PageHeader } from "../../../../components/ui/page-header";
import { SectionHeader } from "../../../../components/ui/section-header";
import { archiveKinds, archiveRevision } from "../../../../modules/archive/input";
import { staffArchiveEntry } from "../../../../modules/archive/repository";
import { directorySlug } from "../../../../modules/directory/input";
import { PlatformConfirmation } from "../../platform-confirmation";
import { currentStaff } from "../../session";
import { canManagePlatform } from "../../staff-links";
import { StaffNotice } from "../../staff-panels";
import { decideArchive } from "../actions";
import { ArchiveDraftForm } from "../draft-form";

const outcomes: Record<string, string> = {
  saved: "Draft saved for independent review.",
  publish: "Revision published.",
  reject: "Revision rejected.",
  hide: "Entry withdrawn from the public archive.",
  hide_counts: "Counts withdrawn. The entry and source links are still public.",
  conflict: "The entry or its current revision changed. Review the latest revision.",
  self_review: "A different authorized staff member must review this draft.",
  denied: "Your account lacks permission for this action.",
  unavailable: "The archive could not save the decision. Try again.",
  invalid: "The counts could not be published. Check the recorded figures, observation date, and source links.",
  counts_unavailable: "This revision has no public counts.",
};

export default async function ReviewArchive({ params, searchParams }: PageProps<"/admin/archive/[slug]">) {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  if (staff.role === "moderator") notFound();
  const slug = directorySlug.safeParse((await params).slug);
  if (!slug.success) notFound();
  const query = await searchParams;
  const revision = archiveRevision.safeParse(query.revision);
  const entry = await staffArchiveEntry(staff.settings.pool, staff.sessionId, slug.data, revision.data ?? null).catch(() => undefined);
  if (entry === null) notFound();
  if (!entry) return <EmptyState message="The archive is temporarily unavailable." />;

  const { selected } = entry;
  const shareable = selected?.ratio && (selected.ratio.originalLikes !== null || selected.ratio.responseLikes !== null);
  const message = typeof query.outcome === "string" && Object.hasOwn(outcomes, query.outcome) ? outcomes[query.outcome] : null;
  const path = "/admin/archive/" + entry.slug;
  return <section className="space-y-5">
    <Link href="/admin/archive" className="inline-flex min-h-touch items-center text-link underline">Back to Archive</Link>
    <PageHeader title={selected?.document.title ?? entry.slug} description={archiveKinds[entry.kind] + " · " + entry.state}
      info={<InfoTip topic="archive.publishing" />} />
    {message && <StaffNotice announce>{message}</StaffNotice>}
    <Card className="space-y-3">
      <SectionHeader title="Revisions" />
      <ul className="flex flex-wrap gap-2">
        {entry.revisions.map((item) => <li key={item.number}>
          <Link href={path + "?revision=" + item.number} className="button" aria-current={selected?.number === item.number ? "page" : undefined}>
            Revision {item.number} · {entry.current === item.number ? "current" : item.state}
          </Link>
        </li>)}
      </ul>
      {entry.state === "published" && <div className="flex flex-wrap gap-3">
        <Link className="button" href={"/archive/" + entry.slug}>View published entry</Link>
        {canManagePlatform(staff.role) && entry.current && <PlatformConfirmation kind="danger"
          trigger="Withdraw entry" title="Withdraw this archive entry?"
          description="The entry will disappear from the public archive and sitemap. Staff can still review its revisions."
          fields={{ slug: entry.slug, revision: String(entry.current), decision: "hide" }} action={decideArchive} />}
      </div>}
    </Card>
    {!selected ? <EmptyState message="This revision could not be found." /> : <>
      <Card className="space-y-3">
        <SectionHeader title={"Revision " + selected.number} description={selected.document.summary} />
        {entry.state === "published" && selected.number === entry.current && selected.ratio?.countsPublic
          && canManagePlatform(staff.role) && <PlatformConfirmation kind="danger" trigger="Withdraw counts"
            title="Withdraw the public ratio counts?"
            description="The figures and multiplier will disappear from the public page. Readers can still see the entry and source links."
            fields={{ slug: entry.slug, revision: String(selected.number), decision: "hide_counts" }} action={decideArchive} />}
        {entry.state !== "hidden" && selected.state === "pending" && (!selected.canReview && !selected.canPublish
          ? <p className="text-meta">Check the publishing policy and your role for this draft.</p>
          : <div className="flex flex-wrap items-center gap-2">
            {selected.canPublish && selected.base === entry.current && <>
              <PlatformConfirmation kind="primary" trigger={shareable ? "Publish without counts" : "Publish"} title="Publish this archive revision?"
                description="The summary, sources, and timeline will become public."
                fields={{ slug: entry.slug, revision: String(selected.number), decision: "publish" }} action={decideArchive} />
              {shareable && canManagePlatform(staff.role) && <PlatformConfirmation kind="primary" trigger="Publish with counts"
                title="Publish these manually observed counts?"
                description="Confirm that the source terms and permissions allow publishing these figures."
                submitLabel="Confirm permission and publish"
                fields={{ slug: entry.slug, revision: String(selected.number), decision: "publish", "share-counts": "true" }} action={decideArchive} />}
            </>}
            {selected.base !== entry.current && <p className="text-meta">The base revision changed. Propose a new revision to publish these edits.</p>}
            {selected.canReview && <PlatformConfirmation kind="danger" trigger="Reject draft" title="Reject this archive draft?"
              description="The draft decision will be recorded."
              fields={{ slug: entry.slug, revision: String(selected.number), decision: "reject" }} action={decideArchive} />}
          </div>)}
      </Card>
      {selected.ratio && <ArchiveRatio ratio={selected.ratio} staffPreview />}
      <ArchiveRecord document={selected.document} />
      {entry.state !== "hidden" && <Card><Disclosure label={"Start a draft from revision " + selected.number}>
        <ArchiveDraftForm key={selected.number} request={randomUUID()}
          entry={{ slug: entry.slug, kind: entry.kind, base: entry.current, document: { ...selected.document, ratio: selected.ratio } }} />
      </Disclosure></Card>}
    </>}
  </section>;
}
