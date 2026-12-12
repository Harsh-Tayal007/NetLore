import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { CollectionShareForm } from "../../../../components/collection-share-form";
import { BookmarkShareDialog } from "../../../../components/bookmark-share-dialog";
import { Button } from "../../../../components/ui/button";
import { Card } from "../../../../components/ui/card";
import { CopyButton } from "../../../../components/ui/copy-button";
import { EmptyState } from "../../../../components/ui/empty-state";
import { Field } from "../../../../components/ui/field";
import { PageHeader } from "../../../../components/ui/page-header";
import { currentContributor } from "../../../../modules/contributors/session";
import { collectionShareSelection,listCollectionShares,shareItemLimit } from "../../../../modules/sharing/collections";
import { shareTargets } from "../../../../modules/sharing/model";
import { bookmarkShareChoices, listShareLinks } from "../../../../modules/sharing/bookmark-snapshots";
import { publishCollectionShare, removeCollectionShare } from "../../../collection-share-actions";

export const dynamic = "force-dynamic";
export const metadata = { title:"Shared collections | NetLore", robots:{ index:false,follow:false } };

export default async function CollectionSharesPage({ searchParams }: PageProps<"/library/shares">) {
  const session = await currentContributor();
  if (!session) redirect("/login");
  const query = await searchParams;
  const { db,origin } = session.runtime;
  const newer = await listShareLinks(db,session.userId).catch(() => null);
  const replace = newer?.find((share) => share.token === query.replace && share.saved && share.status === "active");
  const collection = replace ? replace.collection_id : z.uuid().safeParse(query.collection).data ?? null;
  const selected = replace?.source_bookmarks ?? z.array(z.uuid()).max(30).safeParse(
    typeof query.bookmarks === "string" ? query.bookmarks.split(",") : [],
  ).data ?? [];
  const [selection,choices,legacy] = await Promise.all([
    collection && query.curated === "1" ? collectionShareSelection(db,session.userId,collection,origin).catch(() => undefined) : undefined,
    newer && (collection || selected.length) ? bookmarkShareChoices(db,session.userId,origin,collection,collection ? [] : selected).catch(() => null) : null,
    newer ? null : listCollectionShares(db,session.userId).catch(() => null),
  ]);
  const shares = newer ?? legacy?.map((share) => ({ ...share, saved:false, status:"active" as const, created_at:null, expires_at:null }));
  if (collection && selection===null) notFound();
  return <section className="space-y-4 max-w-reading">
    <Link href={collection ? `/library/collections/${collection}` : "/library"} className="record-title-link">Back to Library</Link>
    <PageHeader title="Shared links" description="Anyone with an unlisted link can open its snapshot. Revoking the link disables the hosted copy. It cannot retract content already copied or downloaded." />
    {query.created==="1" && <p role="status">Share created. Copy its link below.</p>}
    {query.revoked==="1" && <p role="status">Share revoked.</p>}
    {choices && <BookmarkShareDialog key={replace?.token ?? collection ?? selected.join(",")} source={choices}
      collection={collection} replace={replace?.token ?? null} initial={selected} />}
    {!newer && (collection || selected.length > 0) && <EmptyState message="Bookmark snapshots become available after applying migration 046." />}
    {newer && !choices && (collection || selected.length > 0) && <EmptyState message="This selection is unavailable." />}
    {collection && query.curated !== "1" && <Link href={`/library/shares?collection=${collection}&curated=1`} className="button button--ghost">Share published NetLore records</Link>}
    {collection && query.curated === "1" && (selection ? <Card as="section" className="space-y-3" aria-label="Create a curated share">
      <h2 className="text-subhead font-semibold">Share from {selection.folder.title}</h2>
      <p className="text-meta text-ink-muted">Only matching published NetLore records are eligible. Your bookmark titles, raw URLs, notes, and tags stay private. Anyone with the link can view the selected records and the public title you enter.</p>
      {selection.records.length ? <CollectionShareForm action={publishCollectionShare}>
        <input type="hidden" name="collection" value={collection} />
        <Field label="Public title"><input className="input w-full" name="title" maxLength={100} required /></Field>
        <fieldset className="space-y-2">
          <legend className="font-medium">Choose up to {shareItemLimit} records</legend>
          <div className="max-h-72 overflow-auto rounded-control border border-rule px-2">
            {selection.records.map(({ kind,key,title }) => <label key={`${kind}:${key}`} className="flex min-h-touch items-center gap-2 border-b border-rule wrap-anywhere last:border-0">
              <input type="checkbox" name="record" value={`${kind}:${key}`} /> <span>{title} <span className="text-meta text-ink-muted">· {shareTargets[kind].label}</span></span>
            </label>)}
          </div>
        </fieldset>
        <label className="flex min-h-touch items-center gap-2"><input type="checkbox" name="consent" value="yes" required />I want to share this selection by unlisted link.</label>
        <Button kind="primary" type="submit">Create unlisted link</Button>
      </CollectionShareForm> : <p>No bookmarks in this collection match published records.</p>}
    </Card> : <EmptyState message="This collection is temporarily unavailable." />)}
    <section className="space-y-2" aria-label="Share links">
      <h2 className="text-subhead font-semibold">Your links</h2>
      {shares?.length ? <ul role="list" className="space-y-2">{shares.map(({ token,title,status,saved,created_at,expires_at }) => <li key={token}>
        <Card className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-semibold wrap-anywhere">{title}</h3>
            <p className="text-meta text-ink-muted">{saved ? "Bookmark snapshot" : "Published records"} · {status}
              {created_at && <> · Created <time dateTime={created_at.toISOString()}>{created_at.toISOString().slice(0,10)}</time></>}
              {expires_at && <> · Expires <time dateTime={expires_at.toISOString()}>{expires_at.toISOString().slice(0,10)}</time></>}
            </p>
          </div>
          {status === "active" && <div className="flex flex-wrap items-center gap-1">
            <Link href={`/shared/${token}`} prefetch={false} className="button button--compact">Preview link</Link>
            <CopyButton label={`link for ${title}`} value={new URL(`/shared/${token}`,origin).href} text="Copy link" />
            {saved && <Link href={`/library/shares?replace=${token}`} prefetch={false} className="button button--ghost button--compact">Regenerate</Link>}
            <CollectionShareForm action={removeCollectionShare}>
              <input type="hidden" name="token" value={token} /><input type="hidden" name="type" value={saved ? "saved" : "curated"} />
              <Button type="submit" kind="danger" size="compact">Revoke link</Button>
            </CollectionShareForm>
          </div>}
        </Card>
      </li>)}</ul> : <EmptyState message={shares ? "No active share links. Open a collection to create one." : "Your shares are temporarily unavailable."} />}
    </section>
  </section>;
}
