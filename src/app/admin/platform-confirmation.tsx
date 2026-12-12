"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Button, IconButton } from "../../components/ui/button";
import { manageStaff } from "./actions";
import { PublicationNote, PublicationSteps } from "./content-onboarding/editorial-stepper";
import { StaffSubmit } from "./staff-submit";

export function PlatformConfirmation({ trigger, title, description, fields, canOpen, action = manageStaff, submitLabel = trigger,
  kind = "danger", reasonRequired = false, confirmation }: {
  trigger: string; title: string; description: string; fields: Record<string, string>;
  canOpen?: () => boolean; action?: (form: FormData) => void | Promise<void>; submitLabel?: string; kind?: "primary" | "danger";
  reasonRequired?: boolean; confirmation?: string;
}) {
  const [open, setOpen] = useState(false);
  const guided = fields.operation === "publish" || fields.decision === "publish" || fields.decision === "approve";
  return <Dialog.Root open={open} onOpenChange={(next) => {
    if (!next || !canOpen || canOpen()) setOpen(next);
  }}>
    <Dialog.Trigger asChild><Button kind={kind}>{trigger}</Button></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className={`dialog-panel site-search-dialog space-y-3 ${guided ? "studio-dialog" : ""}`}>
        <header className="flex items-start justify-between gap-2">
          <Dialog.Title className="text-section font-semibold">{title}</Dialog.Title>
          {guided && <Dialog.Close asChild><IconButton icon="close" label="Close dialog" /></Dialog.Close>}
        </header>
        <Dialog.Description className={guided ? "sr-only" : "wrap-anywhere text-ink-muted"}>{description}</Dialog.Description>
        <form action={action} className={guided || reasonRequired ? "space-y-3" : "flex flex-wrap gap-2"}>
          {Object.entries(fields).map(([name, value]) => <input key={name} name={name} value={value} type="hidden" />)}
          {guided ? <GuidedSubmit description={description} label={submitLabel} reasonRequired={reasonRequired} confirmation={confirmation} /> : <>
            {reasonRequired && <PublicationNote required />}
            <div className="flex flex-wrap gap-2">
              <Dialog.Close asChild><Button>Cancel</Button></Dialog.Close>
              <StaffSubmit kind={kind}>{submitLabel}</StaffSubmit>
            </div>
          </>}
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

function GuidedSubmit({ description, label, reasonRequired, confirmation }: {
  description: string; label: string; reasonRequired: boolean; confirmation?: string;
}) {
  const { pending } = useFormStatus();
  return <PublicationSteps description={description} submitLabel={label} confirmation={confirmation}
    reasonRequired={reasonRequired} pending={pending} frame={false} />;
}
