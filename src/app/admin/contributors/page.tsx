import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Card } from "../../../components/ui/card";
import { EmptyState } from "../../../components/ui/empty-state";
import { PageHeader } from "../../../components/ui/page-header";
import { StatusMark } from "../../../components/ui/status-mark";
import { contributorMessage } from "../../../modules/contributors/messages";
import { applicationsOpen, contributorQueue, creditNames } from "../../../modules/contributors/repository";
import { directoryUrl } from "../../../modules/directory/input";
import { manageContributors } from "../../contributor-actions";
import { PlatformConfirmation } from "../platform-confirmation";
import { currentStaff } from "../session";
import { StaffNotice, WorkflowStatus } from "../staff-panels";
import { StaffSubmit } from "../staff-submit";

const tabs = z.enum(["invites","applications","credits","suggestions"]);
type Staff = Extract<Awaited<ReturnType<typeof currentStaff>>, { state: "ready" }>;
const field = "input py-2";

function NextPage({ tab, rows }: { tab: string; rows: { id: string }[] }) {
  return rows.length > 25 ? <Link className="button" href={`/admin/contributors?tab=${tab}&after=${rows[24].id}`}>Next page</Link> : null;
}

async function Invites({ staff, after }: { staff: Staff; after: string | null }) {
  const rows = await contributorQueue(staff.settings.pool,staff.sessionId,"invites",after).catch(() => null);
  if (!rows) return <EmptyState message="Invitations are temporarily unavailable." />;
  return <>
    <Card className="space-y-2">
      <form action={manageContributors} className="flex flex-wrap items-end gap-2">
        <input name="action" type="hidden" value="invite" />
        <label className="field">Profile handle<input name="handle" className={field} required maxLength={30} pattern="[A-Za-z0-9_]{3,30}" /></label>
        <StaffSubmit kind="primary">Send editor invitation</StaffSubmit>
      </form>
      <p className="text-meta text-ink-muted">Invitations appear on the recipient’s Account page and expire after seven days.</p>
    </Card>
    {rows.length ? <Card><ul className="divide-y divide-rule">
      {rows.slice(0,25).map((invite) => <li key={invite.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <div className="min-w-0 space-y-1">
          <p className="wrap-anywhere font-medium">{invite.handle}</p>
          <div className="flex flex-wrap items-center gap-2 text-meta text-ink-muted"><WorkflowStatus value={invite.state} />
            <span>Expires <time dateTime={invite.expiresAt}>{invite.expiresAt.slice(0,10)} UTC</time></span>
          </div>
        </div>
        {invite.state === "pending" && <PlatformConfirmation trigger="Revoke invitation" title="Revoke this invitation?"
          description="The recipient will no longer be able to accept this invitation."
          fields={{ action: "revoke_invite", id: invite.id }} action={manageContributors} />}
      </li>)}
    </ul></Card> : <EmptyState message="No editor invitations have been sent." />}
    <NextPage tab="invites" rows={rows} />
  </>;
}

async function Applications({ staff, after }: { staff: Staff; after: string | null }) {
  const data = await Promise.all([applicationsOpen(staff.settings.pool),contributorQueue(staff.settings.pool,staff.sessionId,"applications",after)]).catch(() => null);
  if (!data?.[1]) return <EmptyState message="Applications are temporarily unavailable." />;
  const [open,rows] = data;
  return <>
    <Card className="space-y-2">
      <div className="flex flex-wrap items-center gap-2"><p>Contributor applications</p><StatusMark status={open ? "available" : "unavailable"} label={open ? "Open" : "Closed"} /></div>
      {!open && staff.role === "owner" && <p>Open applications when you have staff available to review them.</p>}
      {staff.role === "owner" && (open ? <PlatformConfirmation trigger="Close applications" title="Close contributor applications?"
        description="Members will be unable to send new applications until they reopen."
        fields={{ action: "flag", enabled: "false" }} action={manageContributors} /> : <form action={manageContributors}>
        <input name="action" type="hidden" value="flag" /><input name="enabled" type="hidden" value="true" />
        <StaffSubmit kind="primary">Open applications</StaffSubmit>
      </form>)}
    </Card>
    {rows.length ? <ul className="space-y-3">
      {rows.slice(0,25).map((row) => <li key={row.id}><Card as="article" className="space-y-3 wrap-anywhere">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-section font-semibold">{row.handle}</h2>
          <time className="font-mono text-evidence text-ink-muted" dateTime={row.createdAt}>{row.createdAt.slice(0,10)}</time>
        </header>
        <dl className="staff-details">
          <div><dt className="font-medium">Motivation</dt><dd className="whitespace-pre-wrap">{row.motivation}</dd></div>
          <div><dt className="font-medium">Experience</dt><dd className="whitespace-pre-wrap">{row.expertise}</dd></div>
          {row.links.length > 0 && <div><dt className="font-medium">Samples</dt><dd><ul className="list-disc pl-5">
            {row.links.map((link,index) => {
              const url = directoryUrl(link);
              return <li key={index}>{url ? <a className="text-link underline" href={url.href} rel="noreferrer">{url.href}</a> : "Unavailable link"}</li>;
            })}
          </ul></dd></div>}
        </dl>
        {row.canReview && <form action={manageContributors} className="space-y-2">
          <input name="action" type="hidden" value="application" /><input name="id" type="hidden" value={row.id} />
          <label className="grid gap-1">Private review reason<textarea name="reason" className={field} rows={3} maxLength={500} required /></label>
          <div className="flex flex-wrap gap-2">
            <StaffSubmit name="decision" value="approved" kind="primary">Approve and invite</StaffSubmit>
            <StaffSubmit name="decision" value="declined">Decline application</StaffSubmit>
          </div>
        </form>}
      </Card></li>)}
    </ul> : <EmptyState message="No pending applications." />}
    <NextPage tab="applications" rows={rows} />
  </>;
}

async function Credits({ staff, after }: { staff: Staff; after: string | null }) {
  const rows = await contributorQueue(staff.settings.pool,staff.sessionId,"credits",after).catch(() => null);
  if (!rows) return <EmptyState message="Credits are temporarily unavailable." />;
  return <>
    {rows.length ? <Card><ul className="divide-y divide-rule">
      {rows.slice(0,25).map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <div className="wrap-anywhere"><Link className="text-link underline" href={`/resources/${row.slug}`}>{row.title}</Link>
          <p>{row.handle ?? "Removed profile"} · {creditNames[row.type]} · Revision {row.revision}</p></div>
        <PlatformConfirmation trigger="Revoke credit" title="Revoke this contribution credit?"
          description="This credit will no longer appear on the public contribution record."
          fields={{ action: "revoke_credit", id: row.id }} action={manageContributors} />
      </li>)}
    </ul></Card> : <EmptyState message="No active credits." />}
    <NextPage tab="credits" rows={rows} />
  </>;
}

async function Suggestions({ staff, after }: { staff: Staff; after: string | null }) {
  const rows = await contributorQueue(staff.settings.pool,staff.sessionId,"suggestions",after).catch(() => null);
  if (!rows) return <EmptyState message="Suggestions are temporarily unavailable." />;
  return <>
    {rows.length ? <ul className="space-y-3">
      {rows.slice(0,25).map((row) => <li key={row.id}><Card as="article" className="space-y-2 wrap-anywhere">
        <h2 className="text-section font-semibold">{row.title}</h2><p className="whitespace-pre-wrap">{row.body}</p>
        {row.canReview && <form action={manageContributors} className="space-y-2">
          <input name="action" type="hidden" value="respond" /><input name="id" type="hidden" value={row.id} />
          <label className="grid gap-1">Reply to the author<textarea name="response" className={field} rows={3} maxLength={1000} required /></label>
          <StaffSubmit kind="primary">Send private reply</StaffSubmit>
        </form>}
      </Card></li>)}
    </ul> : <EmptyState message="No pending suggestions." />}
    <NextPage tab="suggestions" rows={rows} />
  </>;
}

export default async function AdminContributors({ searchParams }: { searchParams: Promise<{ tab?: string; after?: string; outcome?: string }> }) {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  if (staff.role === "editor") notFound();
  const raw = await searchParams;
  const tab = tabs.safeParse(raw.tab).data ?? (staff.role === "moderator" ? "suggestions" : "invites");
  if (staff.role === "moderator" && tab !== "suggestions") notFound();
  const visibleTabs = staff.role === "moderator" ? ["suggestions"] : tabs.options;
  const after = z.uuid().safeParse(raw.after).data ?? null;
  const status = contributorMessage(raw.outcome);
  return <div className="staff-content-card space-y-4">
    <PageHeader title="Contributor management" />
    <Card variant="subtle"><nav aria-label="Contributor management" className="flex flex-wrap gap-2">
      {visibleTabs.map((key) => <Link key={key} aria-current={key === tab ? "page" : undefined}
        href={`/admin/contributors?tab=${key}`} className="staff-filter-link capitalize">{key}</Link>)}
    </nav></Card>
    {status && <StaffNotice announce>{status}</StaffNotice>}
    {tab === "invites" ? <Invites staff={staff} after={after} /> : tab === "applications" ? <Applications staff={staff} after={after} />
      : tab === "credits" ? <Credits staff={staff} after={after} /> : <Suggestions staff={staff} after={after} />}
  </div>;
}
