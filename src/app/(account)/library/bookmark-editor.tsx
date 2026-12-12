"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { IconButton } from "../../../components/ui/button";
import { Card } from "../../../components/ui/card";
import { CopyButton } from "../../../components/ui/copy-button";
import { Icon } from "../../../components/ui/icon";
import { InfoTip } from "../../../components/ui/info-tip";
import {
  MAX_NOTE, MAX_TAGS, MAX_TITLE, type BookmarkDto, type BookmarkPreview, type BookmarkRevision, type CollectionDto,
} from "../../../modules/library/types";
import { MAX_URL_BYTES } from "../../../shared/private-url";
import { applyBulkChange, deleteBookmark, reviewBookmark, storeBookmark } from "./actions";
import { CollectionOptions } from "./collection-options";
import { BookmarkIdentity } from "./bookmark-identity";

export function BookmarkEditor({ bookmark, collections, activeCollection, collectionNames, onChanged, onNotice, suggestedUrl, quickSave = false, onQuickSaveDismiss, onOrganize, initialDetails = false, onDetailsClose }: {
  bookmark?: BookmarkDto; collections: CollectionDto[]; activeCollection?: string; onChanged: (notice?: string) => void;
  quickSave?: boolean; onQuickSaveDismiss?: () => void; suggestedUrl?: string; collectionNames?: ReadonlyMap<string, string>;
  onOrganize?: (mode: "add" | "move", opener: HTMLElement | null) => void;
  onNotice?: (message: string) => void;
  initialDetails?: boolean; onDetailsClose?: () => void;
}) {
  const [open, setOpen] = useState(initialDetails);
  const [draft, setDraft] = useState<{
    url: string; title: string; note: string; tags: string; collectionId: string; revision?: BookmarkRevision;
  }>();
  const [details, setDetails] = useState(initialDetails);
  const [preview, setPreview] = useState<BookmarkPreview>();
  const [saved, setSaved] = useState<BookmarkRevision>();
  const [deleteRevision, setDeleteRevision] = useState<BookmarkRevision>();
  const [message, setMessage] = useState("");
  const [localNotice, setLocalNotice] = useState("");
  const setMenuNotice = onNotice ?? setLocalNotice;
  const [pending, startTransition] = useTransition();
  const rowTrigger = useRef<HTMLButtonElement>(null);
  const dialogOpener = useRef<HTMLButtonElement>(null);
  const menuOpenedDialog = useRef(false);
  const editing = Boolean(bookmark);
  const title = deleteRevision ? "Delete bookmark everywhere" : details ? "Bookmark details" : editing ? "Edit bookmark" : "Save a link";
  const fields = draft ?? {
    url: bookmark?.originalUrl ?? (quickSave ? suggestedUrl : undefined) ?? "",
    title: bookmark?.title ?? "",
    note: bookmark?.note ?? "",
    tags: bookmark?.tags.join(", ") ?? "",
    collectionId: editing ? "" : activeCollection ?? "",
    revision: bookmark,
  };
  const { revision } = fields;

  function changeField(name: "url" | "title" | "note" | "tags" | "collectionId", value: string) {
    setDraft({ ...fields, [name]: value });
    setPreview(undefined);
    setMessage("");
  }

  function changeOpen(next: boolean) {
    if (pending) return;
    setOpen(next);
    if (!next) {
      if (quickSave) onQuickSaveDismiss?.();
      if (saved) {
        setDraft(undefined);
        setPreview(undefined);
      }
      setSaved(undefined);
      setDeleteRevision(undefined);
      setMessage("");
    }
  }

  function openBookmark(showDetails: boolean, opener: HTMLButtonElement | null) {
    dialogOpener.current = opener;
    setDetails(showDetails);
    changeOpen(true);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || saved) return;
    const save = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "save";
    if (save && (!preview || preview.duplicate)) return;
    const form = new FormData(event.currentTarget);
    setDraft(fields);
    if (revision) {
      form.set("id", revision.id);
      form.set("updatedAt", revision.updatedAt);
    }
    setMessage("");
    startTransition(async () => {
      try {
        if (!save) {
          setPreview(undefined);
          const result = await reviewBookmark(form);
          if (result.ok) setPreview(result.data);
          else setMessage(result.message);
          return;
        }
        const result = await storeBookmark(form);
        if (!result.ok) {
          setMessage(result.message);
        } else {
          if (editing) {
            setDraft(undefined);
            setPreview(undefined);
            setOpen(false);
          }
          else {
            setSaved(result.data);
            setMessage("Bookmark saved.");
          }
          onChanged(editing ? "Bookmark updated." : undefined);
        }
      } catch {
        setMessage("Could not reach NetLore. Try again.");
      }
    });
  }

  function remove(target: BookmarkRevision) {
    const form = new FormData();
    form.set("id", target.id);
    form.set("updatedAt", target.updatedAt);
    startTransition(async () => {
      try {
        const result = await deleteBookmark(form);
        if (!result.ok) {
          setMessage(result.message);
        } else if (saved) {
          setSaved(undefined);
          setPreview(undefined);
          setMessage("Save undone.");
        } else {
          setDeleteRevision(undefined);
          setOpen(false);
        }
        if (result.ok) onChanged(saved ? undefined : "Bookmark permanently deleted.");
      } catch {
        setMessage("Could not reach NetLore. Try again.");
      }
    });
  }

  function removeMembership(bookmark: BookmarkDto, collectionId: string) {
    const form = new FormData();
    form.set("kind", "remove_collection");
    form.set("collectionId", collectionId);
    form.set("revisions", JSON.stringify([{ id: bookmark.id, updatedAt: bookmark.updatedAt }]));
    setMenuNotice("");
    startTransition(async () => {
      try {
        const result = await applyBulkChange(form);
        if (result.ok) onChanged("Removed from this collection. The bookmark is still in Library.");
        else setMenuNotice(result.message);
      } catch { setMenuNotice("The bookmark could not be removed. Try again."); }
    });
  }

  async function copyUrl(url: string) {
    setMenuNotice("");
    try {
      await navigator.clipboard.writeText(url);
      setMenuNotice("URL copied.");
    } catch { setMenuNotice("Clipboard unavailable. Open bookmark details to select the URL."); }
  }

  return (
    <Dialog.Root open={open || quickSave} onOpenChange={changeOpen}>
      {bookmark ? !initialDetails && <div className="bookmark-card-actions">
        <Menu.Root modal={false}>
        <Menu.Trigger asChild>
          <IconButton ref={rowTrigger} icon="more" label={`Actions for ${bookmark.title ?? bookmark.host}`} />
        </Menu.Trigger>
        <Menu.Portal><Menu.Content className="site-menu" align="end" sideOffset={5} collisionPadding={12}
          onCloseAutoFocus={(event) => {
            if (menuOpenedDialog.current) event.preventDefault();
            menuOpenedDialog.current = false;
          }}>
          <Menu.Item className="site-menu-item" onSelect={() => { menuOpenedDialog.current = true; openBookmark(true, rowTrigger.current); }}>
            Bookmark details
          </Menu.Item>
          <Menu.Item className="site-menu-item" onSelect={() => { menuOpenedDialog.current = true; openBookmark(false, rowTrigger.current); }}>
            Edit bookmark
          </Menu.Item>
          <Menu.Item asChild><a className="site-menu-item" href={bookmark.originalUrl}
            target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open link in a new tab</a></Menu.Item>
          <Menu.Item className="site-menu-item" onSelect={() => void copyUrl(bookmark.originalUrl)}>Copy URL</Menu.Item>
          <Menu.Item asChild><Link className="site-menu-item" href={`/library/shares?bookmarks=${bookmark.id}`} prefetch={false}>Share bookmark</Link></Menu.Item>
          {onOrganize && <>
            <Menu.Item className="site-menu-item" disabled={pending} onSelect={() => {
              menuOpenedDialog.current = true;
              onOrganize("add", rowTrigger.current);
            }}>Add to collection…</Menu.Item>
            {activeCollection && <Menu.Item className="site-menu-item" disabled={pending} onSelect={() => {
              menuOpenedDialog.current = true;
              onOrganize("move", rowTrigger.current);
            }}>Move to collection…</Menu.Item>}
          </>}
          {activeCollection && <Menu.Item className="site-menu-item" disabled={pending}
            onSelect={() => removeMembership(bookmark, activeCollection)}>Remove from this collection</Menu.Item>}
          <Menu.Separator className="site-menu-separator" />
          <Menu.Item className="site-menu-item library-destructive" disabled={pending} onSelect={() => {
            menuOpenedDialog.current = true;
            setDeleteRevision(bookmark);
            openBookmark(false, rowTrigger.current);
          }}>Delete bookmark everywhere…</Menu.Item>
        </Menu.Content></Menu.Portal>
      </Menu.Root>{!onNotice && <span role="status" className="sr-only">{localNotice}</span>}</div> : <Dialog.Trigger className="button button--primary"><Icon name="plus" size={17} />Save a link</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className={`dialog-panel ${editing ? "library-drawer" : "centered-dialog"} bookmark-detail space-y-4`}
          onOpenAutoFocus={(event) => {
            const input = event.currentTarget instanceof HTMLElement && event.currentTarget.querySelector<HTMLInputElement>('input[name="url"]');
            if (input) { event.preventDefault(); input.focus(); }
          }}
          onEscapeKeyDown={(event) => {
            const popover = document.querySelector<HTMLElement>(".info-popover:popover-open");
            if (popover?.closest(".dialog-panel")) { event.preventDefault(); popover.hidePopover(); }
          }}
          onCloseAutoFocus={(event) => {
            if (!editing) return;
            event.preventDefault();
            const previous = dialogOpener.current;
            if (previous?.isConnected) previous.focus();
            else document.getElementById("library-query")?.focus();
            if (initialDetails) onDetailsClose?.();
          }}>
          <div className="bookmark-detail-header">
            {bookmark && <BookmarkIdentity host={bookmark.host} />}
            <Dialog.Title className="text-section font-display font-semibold">{title}</Dialog.Title>
            {!editing && <InfoTip topic="library.saving" />}
          </div>
          {deleteRevision && bookmark ? <>
            <Dialog.Description className="wrap-anywhere">
              Permanently delete {bookmark.title ?? bookmark.host} from Library. It will disappear from every collection
              {bookmark.collectionIds.length ? ` (${bookmark.collectionIds.length} linked ${bookmark.collectionIds.length === 1 ? "collection" : "collections"})` : ""}.
              Its notes and tags will be removed from the bookmark.
            </Dialog.Description>
            <p role="status">{pending ? "Deleting…" : message}</p>
            <div className="flex flex-wrap gap-2">
              <Dialog.Close className="button" disabled={pending}>Cancel</Dialog.Close>
              <button type="button" className="button button--danger" disabled={pending} onClick={() => remove(deleteRevision)}>Delete everywhere</button>
            </div>
          </> : details && bookmark ? <>
            <Dialog.Description className="wrap-anywhere font-medium">{bookmark.title ?? bookmark.host}</Dialog.Description>
            <div className="flex flex-wrap items-center gap-2">
              <a className="button button--primary" href={bookmark.originalUrl} target="_blank" rel="noopener noreferrer"
                referrerPolicy="no-referrer">Open link<Icon name="external" size={16} /></a>
              <CopyButton value={bookmark.originalUrl} label="bookmark URL" />
            </div>
            <dl className="bookmark-detail-fields">
              <div><dt className="text-meta text-ink-muted">Saved URL</dt><dd className="wrap-anywhere font-mono text-evidence">{bookmark.originalUrl}</dd></div>
              <div><dt className="text-meta text-ink-muted">Saved on</dt><dd><time dateTime={bookmark.savedAt}>{bookmark.savedAt.slice(0, 10)} UTC</time></dd></div>
              {bookmark.note && <div><dt className="text-meta text-ink-muted">Note</dt><dd className="wrap-anywhere whitespace-pre-wrap">{bookmark.note}</dd></div>}
              {bookmark.tags.length > 0 && <div><dt className="text-meta text-ink-muted">Tags</dt><dd className="wrap-anywhere">{bookmark.tags.join(", ")}</dd></div>}
              {bookmark.collectionIds.length > 0 && <div><dt className="text-meta text-ink-muted">Collections</dt>
                <dd className="wrap-anywhere">{bookmark.collectionIds.map((id) => collectionNames?.get(id)).filter(Boolean).join(", ")}</dd></div>}
            </dl>
          </> : <>
          <Dialog.Description className="text-ink-muted">{editing ? "Update the details of this private bookmark." : "Review the URL before saving it to your private library."}</Dialog.Description>
          <form method="post" onSubmit={submit}>
            <fieldset disabled={pending || Boolean(saved) || Boolean(deleteRevision)} className="space-y-3">
              <label className="block space-y-1">
                <span className="block font-medium">URL</span>
                <input className="input" name="url" type="url" autoComplete="url" required maxLength={MAX_URL_BYTES}
                  value={fields.url} onChange={(event) => changeField("url", event.currentTarget.value)} />
              </label>
              <label className="block space-y-1">
                <span className="block font-medium">Title (optional)</span>
                <input className="input" name="title" maxLength={MAX_TITLE} value={fields.title}
                  onChange={(event) => changeField("title", event.currentTarget.value)} />
              </label>
              <label className="block space-y-1">
                <span className="block font-medium">Note (optional)</span>
                <textarea className="input py-2" name="note" rows={3} maxLength={MAX_NOTE} value={fields.note}
                  onChange={(event) => changeField("note", event.currentTarget.value)} />
              </label>
              {(collections.length > 0 || Boolean(fields.collectionId)) && <label className="block space-y-1">
                <span className="block font-medium">{editing ? "Add to collection" : "Collection (optional)"}</span>
                <select name="collectionId" className="input" value={fields.collectionId}
                  onChange={(event) => changeField("collectionId", event.currentTarget.value)}>
                  <option value="">{editing ? "Keep current collections" : "Inbox only"}</option>
                  {fields.collectionId && !collections.some(({ id }) => id === fields.collectionId) &&
                    <option value={fields.collectionId}>Collection unavailable</option>}
                  <CollectionOptions collections={collections} />
                </select>
              </label>}
              <label className="block space-y-1">
                <span className="block font-medium">Tags (optional)</span>
                <input className="input" name="tags" maxLength={1000} value={fields.tags}
                  onChange={(event) => changeField("tags", event.currentTarget.value)} />
                <span className="block text-meta text-ink-muted">Separate up to {MAX_TAGS} tags with commas.</span>
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="submit" value="preview" className="button">Review URL</button>
                <button type="submit" value="save" className="button button--primary disabled:opacity-60" disabled={!preview || preview.duplicate}>
                  {editing ? "Save changes" : "Save bookmark"}
                </button>
              </div>
            </fieldset>
          </form>
          {preview && <Card variant="subtle" className="space-y-1" aria-live="polite">
            <p className="font-medium">Normalized URL</p>
            <p className="wrap-anywhere font-mono text-evidence">{preview.normalizedUrl}</p>
            {preview.duplicate && <p>That link is already in your library.</p>}
          </Card>}
          <div role="status" className={pending || message ? "library-notice" : "sr-only"}>
            {saved && <span className="save-spark" aria-hidden="true"><Icon name="check" size={17} /></span>}
            {pending ? "Working…" : message}
          </div>
          </>}
          {!deleteRevision && <div className="flex flex-wrap gap-2">
            {details && <button type="button" className="button" onClick={() => setDetails(false)}>Edit bookmark</button>}
            {saved && <button type="button" className="button" disabled={pending} onClick={() => remove(saved)}>Undo save</button>}
            <Dialog.Close className="button" disabled={pending}>Close</Dialog.Close>
          </div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
