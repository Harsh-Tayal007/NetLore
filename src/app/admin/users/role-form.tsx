"use client";

import { useRef, useState } from "react";
import { Field } from "../../../components/ui/field";
import { manageStaff } from "../actions";
import { PlatformConfirmation } from "../platform-confirmation";
import { StaffSubmit } from "../staff-submit";

export function RoleForm({ roles }: { roles: readonly string[] }) {
  const form = useRef<HTMLFormElement>(null);
  const [target, setTarget] = useState("");
  const [role, setRole] = useState(roles[0]);
  return <div className="space-y-2">
    <form ref={form} action={manageStaff} className="grid min-w-0 gap-3">
      <Field label="Profile handle or role assignment identifier">
        <input name="target" className="input text-base" maxLength={30} pattern="[A-Za-z0-9_]{3,30}" required
          value={target} onChange={(event) => setTarget(event.currentTarget.value)} />
      </Field>
      <Field label="Role">
        <select name="value" className="input text-base" value={role} onChange={(event) => setRole(event.currentTarget.value)}>
          {roles.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </Field>
      <StaffSubmit kind="primary" className="w-fit" name="action" value="role.grant">Grant</StaffSubmit>
    </form>
    <PlatformConfirmation trigger="Revoke" title="Revoke this role?" submitLabel="Revoke role"
      description={`This removes the ${role} role from the selected profile.`}
      fields={{ action: "role.revoke", target, value: role }} canOpen={() => form.current?.reportValidity() ?? false} />
  </div>;
}
