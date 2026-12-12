"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../components/ui/button";
import { Icon } from "../../../components/ui/icon";
import { resolveLibraryDrop, type CollectionHierarchy, type DragSource, type DropOperation, type DropTarget } from "../../../modules/library/hierarchy";
import { MAX_COLLECTION_TITLE, type CollectionDto } from "../../../modules/library/types";
import { removeCollection, storeCollection, updateCollectionTitle } from "./actions";
import { CollectionOptions } from "./collection-options";
import type { CollectionCommand } from "./collection-panel";

export function CollectionEditor({ mode, folder, collections, onClose, onDone }: {
  mode: Exclude<CollectionCommand, "move">; folder: CollectionDto | null; collections: CollectionDto[];
  onClose: () => void; onDone: () => void;
}) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const title = mode === "new" ? (folder ? "New subcollection" : "New collection") : mode === "rename" ? "Rename collection" : "Delete collection";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    const form = new FormData(event.currentTarget);
    running.current = true;
    setPending(true);
    setMessage("");
    try {
      const result = await (mode === "new" ? storeCollection(form) : mode === "rename" ? updateCollectionTitle(form) : removeCollection(form));
      if (result.ok) onDone();
      else setMessage(result.message);
    } catch {
      setMessage("Could not reach NetLore. Try again.");
    } finally {
      running.current = false;
      setPending(false);
    }
  }
  return <Dialog.Root open onOpenChange={(open) => { if (!open && !running.current) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog-panel centered-dialog collection-editor space-y-3" onCloseAutoFocus={(event) => event.preventDefault()}>
        <Dialog.Title className="text-section font-display font-semibold">{title}</Dialog.Title>
        <Dialog.Description className="text-ink-muted">{mode === "delete"
          ? `Delete ${folder?.title}? Its bookmarks stay in your Library.`
          : mode === "rename" ? "Update the name shown for this folder." : "Choose a name and where the new folder belongs."}</Dialog.Description>
        <form method="post" onSubmit={submit} className="space-y-3">
          <input type="hidden" name="id" value={mode === "new" ? "" : folder?.id ?? ""} />
          {mode !== "delete" && <label className="field">Collection name
            <input name="title" className="input" required maxLength={MAX_COLLECTION_TITLE} disabled={pending}
              defaultValue={mode === "rename" ? folder?.title : undefined} />
          </label>}
          {mode === "new" && <label className="field">Parent folder
            <select name="parentId" className="input" defaultValue={folder?.id ?? ""} disabled={pending}>
              <option value="">Library root</option><CollectionOptions collections={collections} />
            </select>
          </label>}
          {message && <p role="alert" className="text-bad">{message}</p>}
          <div className="flex flex-wrap gap-2">
            <Button kind={mode === "delete" ? "danger" : "primary"} type="submit" disabled={pending}>
              {pending ? "Working…" : mode === "delete" ? "Confirm deletion" : "Save collection"}
            </Button>
            <Dialog.Close asChild><Button kind="ghost" disabled={pending}>Cancel</Button></Dialog.Close>
          </div>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function MoveDialog({ tree, source, busy, onApply, onClose, excludeCollectionId }: {
  tree: CollectionHierarchy; source: DragSource; busy: boolean; excludeCollectionId?: string;
  onApply: (operation: DropOperation) => Promise<string | null>; onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [placement, setPlacement] = useState<"inside" | "before" | "after">("inside");
  const [membership, setMembership] = useState<"move" | "add">("move");
  const [picked, setPicked] = useState("");
  const [limit, setLimit] = useState(80);
  const [message, setMessage] = useState("");
  const destinations = useMemo(() => {
    const item = source.kind === "bookmarks" && membership === "add" ? { ...source, from: null } : source;
    const choices: { id: string; label: string; target: DropTarget }[] = [];
    if (item.kind === "folder" && placement === "inside") choices.push({ id: "root", label: "Library root", target: { kind: "root" } });
    for (const folder of tree.ordered) {
      if (source.kind === "bookmarks" && (folder.id === source.from || folder.id === excludeCollectionId)) continue;
      choices.push({ id: folder.id, label: tree.trail(folder.id).map(({ title }) => title).join(" / "), target: { kind: placement, id: folder.id } });
    }
    return choices.flatMap(({ id, label, target }) => {
      const result = resolveLibraryDrop(tree, item, target);
      return result.ok ? [{ id, label, operation: result.operation }] : [];
    });
  }, [tree, source, placement, membership, excludeCollectionId]);
  const matching = destinations.filter(({ label }) => label.toLowerCase().includes(query.trim().toLowerCase()));
  const choice = matching.find(({ id }) => id === picked);

  return <Dialog.Root open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog-panel centered-dialog collection-editor space-y-3" onCloseAutoFocus={(event) => event.preventDefault()}>
        <Dialog.Title className="text-section font-display font-semibold">{source.kind === "folder" ? "Move collection" : "Organize bookmarks"}</Dialog.Title>
        <Dialog.Description className="text-ink-muted">{source.label}</Dialog.Description>
        <form onSubmit={async (event) => {
          event.preventDefault();
          if (!choice || busy) return;
          setMessage("");
          const problem = await onApply(choice.operation);
          if (problem) setMessage(problem);
          else onClose();
        }} className="space-y-3">
          {source.kind === "folder" && <label className="field">Place collection
            <select className="input" value={placement} disabled={busy} onChange={(event) => {
              const value = event.currentTarget.value;
              setPlacement(value === "before" || value === "after" ? value : "inside");
              setPicked("");
            }}>
              <option value="inside">Inside the selected folder or at root</option>
              <option value="before">Before the selected folder</option>
              <option value="after">After the selected folder</option>
            </select>
          </label>}
          {source.kind === "bookmarks" && source.from && <label className="field">Membership change
            <select className="input" value={membership} disabled={busy} onChange={(event) => {
              setMembership(event.currentTarget.value === "add" ? "add" : "move");
              setPicked("");
            }}>
              <option value="move">Move from this folder</option>
              <option value="add">Add to another folder and keep this membership</option>
            </select>
          </label>}
          <label className="field">Find a destination
            <input className="input" type="search" value={query} disabled={busy} onChange={(event) => {
              setQuery(event.currentTarget.value);
              setPicked("");
              setLimit(80);
            }} />
          </label>
          <fieldset className="library-move-options" disabled={busy}>
            <legend className="sr-only">Available destinations</legend>
            {!matching.length && <p className="text-ink-muted p-2">No matching destinations.</p>}
            {matching.slice(0, limit).map(({ id, label }) => <label key={id}>
              <input type="radio" name="move-destination" checked={picked === id} onChange={() => setPicked(id)} />
              <Icon name="folder" size={15} /><span className="wrap-anywhere">{label}</span>
            </label>)}
            {matching.length > limit && <Button kind="ghost" onClick={() => setLimit(limit + 80)}>More destinations</Button>}
          </fieldset>
          {message && <p role="alert" className="text-bad">{message}</p>}
          <div className="flex flex-wrap gap-2">
            <Button kind="primary" type="submit" disabled={!choice || busy}>{busy ? "Applying…" :
              source.kind === "folder" || (source.from && membership === "move") ? "Move" : "Add to collection"}</Button>
            <Dialog.Close asChild><Button kind="ghost" disabled={busy}>Cancel</Button></Dialog.Close>
          </div>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
