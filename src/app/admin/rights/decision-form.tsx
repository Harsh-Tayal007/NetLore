"use client";

import { useRef, useState } from "react";
import { Field } from "../../../components/ui/field";
import { decideRightsRequest } from "../../release-actions";
import { PlatformConfirmation } from "../platform-confirmation";
import { StaffSubmit } from "../staff-submit";

export function RightsDecisionForm({ id, restores }: { id: string; restores: boolean }) {
  const form = useRef<HTMLFormElement>(null);
  const [reason, setReason] = useState("");
  return <div className="space-y-2">
    <form ref={form} action={decideRightsRequest} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <Field label="Decision reason"><textarea name="reason" className="input py-2 text-base" rows={3} maxLength={500} required
        value={reason} onChange={(event) => setReason(event.currentTarget.value)} /></Field>
      <div className="flex flex-wrap gap-2">
        {restores && <StaffSubmit name="decision" value="accept">Accept and restore resource</StaffSubmit>}
        <StaffSubmit name="decision" value="decline">Decline request</StaffSubmit>
      </div>
    </form>
    {!restores && <PlatformConfirmation trigger="Accept and hide resource" title="Hide this resource?"
      description="Accepting the request removes the resource from the public directory."
      fields={{ id, decision: "accept", reason }} action={decideRightsRequest} canOpen={() => form.current?.reportValidity() ?? false} />}
  </div>;
}
