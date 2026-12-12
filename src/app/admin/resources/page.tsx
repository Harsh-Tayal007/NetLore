import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "../../../components/ui/card";
import { EmptyState } from "../../../components/ui/empty-state";
import { PageHeader } from "../../../components/ui/page-header";
import { readDirectoryFilters } from "../../../modules/directory/input";
import { listDirectory } from "../../../modules/directory/repository";
import { editorialMessage } from "../../../modules/editorial/messages";
import { currentStaff } from "../session";
import { StaffNotice } from "../staff-panels";

export default async function StaffResources({ searchParams }: { searchParams: Promise<{ after?: string; outcome?: string }> }) {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  if (staff.role === "moderator") notFound();
  const raw = await searchParams;
  const filters = readDirectoryFilters(raw);
  const rows = await listDirectory(staff.settings.db, filters).catch(() => null);
  const status = editorialMessage(raw.outcome);
  return <div className="staff-content-card space-y-4">
    <PageHeader title="Published resources" actions={<Link className="button button--primary" href="/discover/submit">Submit a resource</Link>} />
    {status && <StaffNotice announce>{status}</StaffNotice>}
    {!rows ? <EmptyState message="Published resources could not be loaded." /> : rows.items.length ? <Card><ul className="divide-y divide-rule">
      {rows.items.map(({ slug, title, host }) => <li key={slug}>
        <Link className="staff-queue-link" href={`/admin/resources/${slug}`} prefetch={false}>
          <span className="font-medium text-link">{title}</span><span className="font-mono text-evidence text-ink-muted">{host}</span>
        </Link>
      </li>)}
    </ul></Card> : <EmptyState message="No published resources." />}
    {rows?.nextCursor && <Link className="button" href={`/admin/resources?after=${rows.nextCursor}`}>Next page</Link>}
  </div>;
}
