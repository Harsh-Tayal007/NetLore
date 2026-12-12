import { notFound } from "next/navigation";
import { Card } from "../../../components/ui/card";
import { EmptyState } from "../../../components/ui/empty-state";
import { InfoTip } from "../../../components/ui/info-tip";
import { PageHeader } from "../../../components/ui/page-header";
import { SectionHeader } from "../../../components/ui/section-header";
import { StatusMark } from "../../../components/ui/status-mark";
import { platformSnapshot } from "../../../modules/platform/access";
import { manageStaff } from "../actions";
import { PlatformConfirmation } from "../platform-confirmation";
import { currentStaff } from "../session";
import { canManagePlatform } from "../staff-links";
import { AuditTimeline } from "../staff-panels";
import { StaffSubmit } from "../staff-submit";

export default async function StaffSettings() {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  if (!canManagePlatform(staff.role)) notFound();
  const snapshot = await platformSnapshot(staff.settings.pool, staff.sessionId).catch(() => null);
  const open = staff.settings.registrationOpen && snapshot?.registrationEnabled === true;
  return <div className="space-y-5">
    <PageHeader title="Settings" description="Manage local registration and review staff activity." />
    {!Array.isArray(snapshot?.roles) ? <EmptyState message="Staff settings are temporarily unavailable." /> : <div className="staff-panel-grid">
      <Card as="section" className="space-y-3" aria-labelledby="registration-heading">
        <SectionHeader id="registration-heading" title="Local registration" action={<InfoTip topic="staff.registration" />} />
        <StatusMark status={open ? "available" : "unavailable"} label={open ? "Open" : "Closed"} />
        {!staff.settings.registrationOpen ? <p>Opening registration requires the local environment opt-in.</p> : open ? <div>
          <PlatformConfirmation trigger="Close registration" title="Close local registration?"
            description="New local accounts will be blocked until registration is reopened. Existing members can still sign in."
            fields={{ action: "flag.set", value: "false" }} />
        </div> : <form action={manageStaff}>
          <input type="hidden" name="action" value="flag.set" />
          <StaffSubmit name="value" value="true" kind="primary">Open registration</StaffSubmit>
        </form>}
      </Card>
      <AuditTimeline events={snapshot.audit} />
    </div>}
  </div>;
}
