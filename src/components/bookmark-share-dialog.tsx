"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { previewSavedShare, publishSavedShare } from "../app/collection-share-actions";
import type { bookmarkShareChoices, previewBookmarkSnapshot } from "../modules/sharing/bookmark-snapshots";
import { Button, IconButton } from "./ui/button";
import { CopyButton } from "./ui/copy-button";
import { Field } from "./ui/field";
import { Icon } from "./ui/icon";
import { Select } from "./ui/select";

type Choices = NonNullable<Awaited<ReturnType<typeof bookmarkShareChoices>>>;
type Preview = NonNullable<Awaited<ReturnType<typeof previewBookmarkSnapshot>>>;

export function BookmarkShareDialog({ source, collection, replace, initial }: {
  source: Choices; collection: string | null; replace: string | null; initial: string[];
}) {
  const [open,setOpen] = useState(true);
  const [ids,setIds] = useState(initial);
  const [children,setChildren] = useState<string[]>([]);
  const [preview,setPreview] = useState<Preview>();
  const [url,setUrl] = useState("");
  const [consent,setConsent] = useState(false);
  const [message,setMessage] = useState("");
  const [pending,startTransition] = useTransition();
  const draft = useRef<FormData>(undefined);
  const visible = source.choices.filter(({ folders }) => !collection || folders.includes(collection) || folders.some((id) => children.includes(id)));
  const count = visible.filter(({id,safe}) => safe && ids.includes(id)).length;

  function invalidate() {
    setConsent(false);
    setPreview(undefined);
    draft.current = undefined;
  }

  function review(value: FormData) {
    invalidate();
    setMessage("");
    startTransition(async () => {
      const result = await previewSavedShare(value).catch(() => ({ message:"The preview request did not finish." }) as const);
      if ("preview" in result && result.preview) { draft.current = value; setPreview(result.preview); }
      else setMessage(result.message);
    });
  }

  function confirm() {
    const data = draft.current;
    if (!data || !preview || !consent) return;
    data.set("digest",preview.digest);
    data.set("consent","yes");
    setMessage("");
    startTransition(async () => {
      const result = await publishSavedShare(data).catch(() => ({ message:"The share request did not finish. Check Shared links before retrying." }) as const);
      if ("url" in result && result.url) setUrl(result.url);
      else { invalidate(); setMessage(result.message ?? "The link could not be created."); }
    });
  }

  return <Dialog.Root open={open} onOpenChange={(value) => { if (!pending) setOpen(value); }}>
    <Dialog.Trigger asChild><Button><Icon name="share" size={16} />{replace ? "Regenerate snapshot" : "Share bookmarks"}</Button></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog-panel centered-dialog bookmark-share-dialog space-y-3">
        <div className="flex items-start justify-between gap-2">
          <Dialog.Title className="text-section font-semibold">{replace ? "Regenerate snapshot" : "Share bookmarks"}</Dialog.Title>
          <Dialog.Close asChild><IconButton icon="close" label="Close sharing dialog" disabled={pending} /></Dialog.Close>
        </div>
        <Dialog.Description className="text-ink-muted">Anyone with the link can view the confirmed snapshot. Review the URLs and any included text for private information.</Dialog.Description>
        {url ? <div className="space-y-3">
          <p role="status">Your unlisted link is ready.</p>
          <Field label="Share link"><input readOnly value={url} className="input" onFocus={(event) => event.currentTarget.select()} /></Field>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton label="share link" value={url} />
            {typeof navigator.share === "function" && <Button kind="secondary" onClick={() => {
              void navigator.share({ title:preview?.title,url }).catch((error:unknown) => {
                if (!(error instanceof DOMException && error.name === "AbortError")) setMessage("Device sharing failed. You can copy the link instead.");
              });
            }}>Share via device</Button>}
            <Link href="/library/shares" className="button" prefetch={false} onNavigate={() => setOpen(false)}>Manage links</Link>
          </div>
        </div> : <>
          <form method="post" onSubmit={(event) => { event.preventDefault(); review(new FormData(event.currentTarget)); }}
            onChange={invalidate} className="space-y-3">
            <fieldset disabled={pending} className="min-w-0 space-y-3">
              <input type="hidden" name="collection" value={collection ?? ""} />
              <input type="hidden" name="replace" value={replace ?? ""} />
              <Field label="Public title (optional)"><input className="input" name="title" maxLength={100} placeholder="Shared bookmarks" /></Field>
              {!!source.children.length && <fieldset className="space-y-1">
                <legend className="font-medium">Include bookmarks from these direct subcollections</legend>
                {source.children.map(({id,title}) => <label key={id} className="share-check">
                  <input type="checkbox" name="child" value={id} checked={children.includes(id)}
                    onChange={(event) => setChildren(event.currentTarget.checked ? [...children,id] : children.filter((child) => child !== id))} />
                  <span>{title}</span>
                </label>)}
              </fieldset>}
              <fieldset>
                <legend className="font-medium">Choose bookmarks · {count} of 30 selected</legend>
                <div className="share-choice-list">
                  {visible.map(({id,label,host,safe}) => <label key={id} className="share-check">
                    <input type="checkbox" name="bookmark" value={id} disabled={!safe || count >= 30 && !ids.includes(id)}
                      checked={safe && ids.includes(id)}
                      onChange={(event) => setIds(event.currentTarget.checked ? [...ids,id] : ids.filter((item) => item !== id))} />
                    <span>{label}<small className="block text-ink-muted">{safe ? host : "This URL may be sensitive or private"}</small></span>
                  </label>)}
                </div>
              </fieldset>
              <div className="grid gap-1 sm:grid-cols-2">
                {([["titles","Bookmark titles"],["folderName","Collection names"],["notes","Notes"],["tags","Tags"]] as const).filter(([name]) =>
                  name !== "folderName" || !!source.title).map(([name,label]) => <label key={name} className="share-check">
                  <input type="checkbox" name={name} value="yes" />{label}
                </label>)}
              </div>
              <Field label="Expires"><Select name="expiry" defaultValue="never">
                <option value="never">When revoked</option><option value="7">After 7 days</option><option value="30">After 30 days</option>
              </Select></Field>
              <Button type="submit" kind="secondary" disabled={!count}>Preview snapshot</Button>
            </fieldset>
          </form>
          {preview && <section className="well space-y-2" aria-label="Public preview">
            <h3 className="font-semibold">{preview.title} · {preview.bookmarks.length} {preview.bookmarks.length === 1 ? "bookmark" : "bookmarks"}</h3>
            <ul className="share-choice-list space-y-2">{preview.bookmarks.map((bookmark,index) => <li key={index} className="wrap-anywhere">
              <p>{bookmark.title ?? bookmark.url}</p><p className="text-meta text-ink-muted">{bookmark.title && bookmark.url}</p>
              {bookmark.folder && <p className="text-meta">{bookmark.folder}</p>}
              {bookmark.note && <p className="whitespace-pre-wrap">{bookmark.note}</p>}
              {bookmark.tags?.length ? <p className="text-meta">{bookmark.tags.join(" · ")}</p> : null}
            </li>)}</ul>
            <label className="share-check"><input type="checkbox" checked={consent} disabled={pending}
              onChange={(event) => setConsent(event.currentTarget.checked)} />I confirm that anyone with this link may view this snapshot.</label>
            <Button kind="primary" disabled={!consent || pending} onClick={confirm}>{replace ? "Replace snapshot at this link" : "Create unlisted link"}</Button>
          </section>}
        </>}
        <p className="text-meta text-ink-muted" role="status">{pending ? "Working…" : message}</p>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
