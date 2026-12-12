"use client";

import { reviewResource } from "../editorial-actions";
import { PlatformConfirmation } from "../platform-confirmation";

export function ReviewDecisionForm({ id, base, stale, canPublish, canReject, highRisk, reasonRequired }: {
  id: string; base: number | null; stale: boolean; canPublish: boolean; canReject: boolean; highRisk: boolean; reasonRequired: boolean;
}) {
  const fields = { id, base: String(base ?? "") };
  return <div className="flex flex-wrap gap-2">
      {canPublish && !stale && <PlatformConfirmation trigger={highRisk ? "Record approval" : "Publish Resource"}
        title={highRisk ? "Approve this proposal?" : "Publish this Resource?"} kind="primary"
        description={highRisk ? "The revision becomes public after two independent approvals." : "The proposed Resource and its source references will become public."}
        fields={{ ...fields, decision: "approve" }} reasonRequired={reasonRequired}
        confirmation={highRisk ? "Confirm approval" : undefined} action={reviewResource} />}
      {canReject && <PlatformConfirmation trigger="Reject" title="Reject this proposal?"
        description="The proposal will be marked rejected and the decision and reason recorded."
        fields={{ ...fields, decision: "reject" }} reasonRequired action={reviewResource} />}
  </div>;
}
