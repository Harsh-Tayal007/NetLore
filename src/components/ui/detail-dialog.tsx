"use client";

import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import type { Theme } from "../theme";

export function DetailDialog({
  trigger,
  triggerClassName = "button",
  title,
  description,
  theme,
  children,
}: {
  trigger: ReactNode;
  triggerClassName?: string;
  title: string;
  description: string;
  theme?: Theme;
  children: ReactNode;
}) {
  return (
    <Dialog.Root>
      <Dialog.Trigger className={triggerClassName}>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-panel centered-dialog space-y-4"
          data-theme={theme}
        >
          <div className="space-y-1">
            <Dialog.Title className="text-section font-semibold">{title}</Dialog.Title>
            <Dialog.Description className="text-description text-ink-muted">
              {description}
            </Dialog.Description>
          </div>
          {children}
          <Dialog.Close className="button">Close</Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
