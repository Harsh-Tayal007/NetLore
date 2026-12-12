import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "../../../components/ui/card";
import { Disclosure } from "../../../components/ui/disclosure";
import { EmptyState } from "../../../components/ui/empty-state";
import { InfoTip } from "../../../components/ui/info-tip";
import { PageHeader } from "../../../components/ui/page-header";
import { staffArchiveList } from "../../../modules/archive/repository";
import { directorySlug } from "../../../modules/directory/input";
import { BatchReviewLink } from "../content-onboarding/review-link";
import { currentStaff } from "../session";
import { canManagePlatform } from "../staff-links";
import { ArchiveDraftForm } from "./draft-form";

export default async function StaffArchive({ searchParams }: PageProps<"/admin/archive">) {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  if (staff.role === "moderator") notFound();
  const after = directorySlug.safeParse((await searchParams).after);
  const page = await staffArchiveList(staff.settings.pool, staff.sessionId, after.data ?? null).catch(() => null);
  return <section className="space-y-5">
    <PageHeader title="Archive" description="Write and review source-based entries." info={<InfoTip topic="archive.publishing" />}
      actions={<>{canManagePlatform(staff.role) && <BatchReviewLink module="archive" />}<Link href="/archive" className="button">Public archive</Link></>} />
    {!page ? <EmptyState message="Archive entries could not be loaded." /> : <>
      <Card><Disclosure label="Create an archive draft"><ArchiveDraftForm request={randomUUID()} /></Disclosure></Card>
      {page.items.length ? <Card>
        <ul className="divide-y divide-rule">
          {page.items.map(({ slug, title, state }) => <li key={slug}>
            <Link className="staff-queue-link" href={"/admin/archive/" + slug}>
              <span className="font-medium text-link">{title}</span>
              <span className="capitalize text-meta text-ink-muted">{state}</span>
            </Link>
          </li>)}
        </ul>
      </Card> : <EmptyState message="No archive entries on this page." />}
      {page.next && <Link className="button" href={"/admin/archive?after=" + page.next}>Next page</Link>}
      {after.success && <Link className="button" href="/admin/archive">First page</Link>}
    </>}
  </section>;
}
