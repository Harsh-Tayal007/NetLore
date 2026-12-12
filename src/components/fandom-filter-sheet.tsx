"use client";

import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { Button, IconButton } from "./ui/button";
import { Icon } from "./ui/icon";

export function FandomFilterSheet({ children }: { children: ReactNode }) {
  return <Dialog.Root>
    <Dialog.Trigger asChild><Button className="fandom-mobile-filters"><Icon name="search" />Search and filters</Button></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog-panel site-sheet site-sheet--navigation fandom-filter-sheet space-y-3">
        <div className="site-sheet-title flex items-center justify-between gap-2">
          <Dialog.Title className="text-section font-semibold">Search fandoms</Dialog.Title>
          <Dialog.Close asChild><IconButton icon="close" label="Close filters" /></Dialog.Close>
        </div>
        <Dialog.Description className="text-meta text-ink-muted">Find published fandoms by name, alias, or tag.</Dialog.Description>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
