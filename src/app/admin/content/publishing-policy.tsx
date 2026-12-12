"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { changePublicationPolicy } from "../content-onboarding/actions";
import { StaffSubmit } from "../staff-submit";

export function PublishingPolicy({ trusted, canPublish, owner, returnTo, outcome }: {
  trusted: boolean | null; canPublish: boolean; owner: boolean; returnTo: string; outcome?: string;
}) {
  const mode = trusted === null ? "Unavailable" : trusted ? "Trusted publishing" : "Independent review";
  const next = trusted ? "Independent review" : "Trusted publishing";
  return <aside className="studio-policy" aria-label="Publishing policy">
    <div className="min-w-0 space-y-1">
      <h2 className="font-semibold">Publishing policy · {mode}</h2>
      <p className="text-meta text-ink-muted">{trusted === null ? "Reload the workspace to check the current policy."
        : trusted ? "Owners and Admins can publish their own eligible routine drafts. Protected decisions still require independent review."
          : "A different Owner or Admin must publish the draft. Protected decisions keep their separate safeguards."}</p>
      <p className="text-meta">{canPublish ? "Your role can publish eligible drafts." : "An Owner or Admin must publish drafts from this account."}</p>
      {outcome && <p role="status" className="text-meta">{outcome === "ok" ? "Policy saved. Eligibility is up to date."
        : outcome === "unchanged" ? "This policy was already active." : "Could not change the policy. Reload and try again."}</p>}
    </div>
    {owner && trusted !== null && <Dialog.Root>
      <Dialog.Trigger className="button">Change policy</Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-panel site-search-dialog space-y-3">
          <Dialog.Title className="text-section font-semibold">Switch to {next}?</Dialog.Title>
          <Dialog.Description>{trusted ? "A different Owner or Admin will need to publish routine drafts."
            : "Owners and Admins will be able to publish their own eligible routine drafts. Protected review rules still apply."}</Dialog.Description>
          <form className="flex flex-wrap gap-2" action={changePublicationPolicy}>
            <input type="hidden" name="returnTo" value={returnTo} />
            <input type="hidden" name="policy" value={trusted ? "independent" : "trusted"} />
            <Dialog.Close className="button">Cancel</Dialog.Close>
            <StaffSubmit kind="primary">Confirm policy change</StaffSubmit>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>}
  </aside>;
}
