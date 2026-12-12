import { notFound } from "next/navigation";
import { Card } from "../../../components/ui/card";
import { isGeneratedHandle } from "../../../components/profile-handle";
import { CopyButton } from "../../../components/ui/copy-button";
import { Disclosure } from "../../../components/ui/disclosure";
import { EmptyState } from "../../../components/ui/empty-state";
import { InfoTip } from "../../../components/ui/info-tip";
import { PageHeader } from "../../../components/ui/page-header";
import { SectionHeader } from "../../../components/ui/section-header";
import { StatusMark } from "../../../components/ui/status-mark";
import { assignableRoles, platformSnapshot } from "../../../modules/platform/access";
import { currentStaff } from "../session";
import { canManagePlatform } from "../staff-links";
import { RoleForm } from "./role-form";

export default async function UsersAndRoles() {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  if (!canManagePlatform(staff.role)) notFound();
  const snapshot = await platformSnapshot(staff.settings.pool, staff.sessionId).catch(() => null);
  return <section className="space-y-5">
    <PageHeader title="Users and roles" description="View and manage staff role assignments." info={<InfoTip topic="staff.roles" />} />
    {!Array.isArray(snapshot?.roles) ? <EmptyState message="Role assignments are temporarily unavailable." /> : <div className="staff-panel-grid">
      <Card as="section" aria-labelledby="role-assignments" className="space-y-3">
        <SectionHeader id="role-assignments" title="Role assignments" />
        {snapshot.roles.length ? <ul role="list" className="record-list">
          {snapshot.roles.map(({ handle, role }) => {
            const generated = isGeneratedHandle(handle);
            return <li key={`${handle}:${role}`} className="record-row">
              <div className="space-y-2">
                {generated ? <>
                  <p>No handle chosen</p>
                  <Disclosure label="Role assignment identifier">
                    <code className="block text-evidence">{handle}</code>
                    <CopyButton value={handle} label="role assignment identifier" />
                  </Disclosure>
                </> : <span className="font-mono">{handle}</span>}
              </div>
              <p><span className="sr-only">Role </span><StatusMark status="unknown" label={role.charAt(0).toUpperCase() + role.slice(1)} /></p>
            </li>;
          })}
        </ul> : <p>No staff assignments are available.</p>}
      </Card>
      <Card as="section" className="space-y-3">
        <SectionHeader title="Change an assignment" description="Use a profile handle or its role assignment identifier." />
        <RoleForm roles={staff.role === "owner" ? assignableRoles : ["editor", "moderator"]} />
      </Card>
    </div>}
  </section>;
}
