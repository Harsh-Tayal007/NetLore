import Link from "next/link";
import { DraftForm, SearchableTerms } from "./draft-form";
import { FandomArtwork, FandomIdentity } from "../../../components/fandom-identity";
import { FandomAppearanceFields } from "../../../components/fandom-appearance-fields";
import { automaticAppearance } from "../../../modules/fandoms/appearance";
import { Card } from "../../../components/ui/card";
import { Disclosure } from "../../../components/ui/disclosure";
import { EmptyState } from "../../../components/ui/empty-state";
import { InfoTip } from "../../../components/ui/info-tip";
import { PageHeader } from "../../../components/ui/page-header";
import { SectionHeader } from "../../../components/ui/section-header";
import { StatusMark } from "../../../components/ui/status-mark";
import type { StaffFandom, StaffFandomIndex } from "../../../modules/fandoms/repository";
import { searchFandomAssociationRecords, updateFandom } from "../../fandom-actions";
import { PublishedRecordPicker } from "../../../components/published-record-picker";
import { PlatformConfirmation } from "../platform-confirmation";
import { StaffSubmit } from "../staff-submit";

const outcomes: Record<string, string> = {
  published: "Fandom published.",
  ok: "Change saved.", invalid: "Check the fields and confirm the referenced records are available.", duplicate: "That name or association is already reserved.",
  denied: "You do not have permission for that change.",
  conflict: "This record changed or the action is no longer available. Review the current state.",
  self_review: "A different authorized person must publish this revision.",
  unchanged: "No change was needed.", unavailable: "The change could not be saved.", limit: "This section has reached its record limit.",
};
const mark = {
  draft: { status: "review", label: "Draft" }, published: { status: "available", label: "Published" }, withdrawn: { status: "unknown", label: "Withdrawn" },
} as const;
const input = "input";

function Outcome({ outcome }: { outcome?: string | string[] }) {
  if (typeof outcome !== "string" || !Object.hasOwn(outcomes, outcome)) return null;
  return <p role="status" className={outcome === "ok" || outcome === "published" ? undefined : "staff-notice"}>
    {outcomes[outcome]}
  </p>;
}

function Hidden({ fields }: { fields: Record<string, string> }) {
  return Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);
}

function EditorialFields({ data, fandom, part }: { data: StaffFandomIndex | StaffFandom; fandom?: StaffFandom; part?: "details" | "appearance" | "tags" }) {
  return <>
    {(!part || part === "appearance") && <FandomAppearanceFields key={fandom?.head ?? "create"} initial={fandom?.appearance ?? automaticAppearance} seed={fandom?.slug ?? "communities"} category={fandom?.category ?? "communities"} />}
    {(!part || part === "details") && <>
    <label className="grid gap-1">Display name<input name="title" required maxLength={100} defaultValue={fandom?.title} className={input} /></label>
    <label className="grid gap-1">Short description<textarea name="summary" required rows={2} maxLength={300} defaultValue={fandom?.summary} className={input} /></label>
    <label className="grid gap-1">Introduction<textarea name="introduction" required rows={5} maxLength={3000} defaultValue={fandom?.introduction} className={input} /></label>
    <label className="grid gap-1">Category<select name="category" defaultValue={fandom?.category ?? ""} className={input} required>
      <option value="" disabled>Select a category</option>
      {data.categories.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
    </select></label>
    <label className="grid gap-1">Search aliases<input name="aliases" maxLength={648} defaultValue={fandom?.aliases.join(", ")} className={input}
      aria-describedby="fandom-alias-guidance" /></label>
    <p id="fandom-alias-guidance" className="text-meta text-ink-muted">Enter up to eight comma-separated names using letters, numbers, spaces, or hyphens.</p>
    </>}
    {(!part || part === "tags") && data.tags.length > 0 && <Disclosure label={fandom?.draftTags.length ? "Tags · " + fandom.draftTags.length + " selected" : "Choose tags"}>
      <fieldset className="fandom-tag-choices">
        <legend className="text-meta">Select up to ten tags</legend>
        <SearchableTerms terms={data.tags} selected={fandom?.draftTags} name="tags" />
      </fieldset>
    </Disclosure>}
  </>;
}

export function FandomManagementIndex({ data, canCreate, canManage, scoped, after, outcome, mode, search, state, category, count }: {
  data: StaffFandomIndex; canCreate?: boolean; canManage?: boolean; scoped?: boolean; after?: string; outcome?: string | string[];
  mode?: string; search?: string; state?: string; category?: string; count?: number;
}) {
  const base = scoped ? "/account/fandoms/manage" : "/admin/fandoms";
  const rows = data.rows.slice(0, 25);
  return <div className="staff-content-card space-y-4">
    <PageHeader title={scoped ? "Assigned fandoms" : mode === "create" ? "Create fandom" : mode === "taxonomy" ? "Fandom taxonomy" : "Fandom management"}
      info={<InfoTip topic="fandoms.staff" />} actions={scoped ? undefined : mode ? <Link className="button" href={base}>Back to management</Link> : <>
        <Link className="button button--primary" href={base + "?mode=create"}>Create fandom</Link>
        {canManage && <Link className="button" href={base + "?mode=taxonomy"}>Manage taxonomy</Link>}
      </>} />
    <Outcome outcome={outcome} />
    {mode === "taxonomy" && canManage && <Card className="space-y-2">
      {(["category", "tag"] as const).map((term) => <form key={term} action={updateFandom} className="space-y-2 border-b border-rule py-3">
        <input type="hidden" name="operation" value={term} />
        <h2 className="text-subhead font-medium">{term === "category" ? "Add a category" : "Add a tag"}</h2>
        <label className="grid gap-1">Slug<input name="slug" required maxLength={80} className={input} /></label>
        <label className="grid gap-1">Name<input name="name" required maxLength={60} className={input} /></label>
        <StaffSubmit>Add {term}</StaffSubmit>
        <SearchableTerms terms={data[term === "category" ? "categories" : "tags"]} />
      </form>)}
      {data.tags.length > 0 && <form action={updateFandom} className="space-y-2 py-3">
        <input type="hidden" name="operation" value="tag_alias" />
        <h2 className="text-subhead font-medium">Add a tag alias</h2>
        <label className="grid gap-1">Canonical tag<select className={input} name="slug" required>
          {data.tags.map((tag) => <option key={tag.slug} value={tag.slug}>{tag.name}</option>)}
        </select></label>
        <label className="grid gap-1">Alias<input name="name" required maxLength={120} className={input} /></label>
        <StaffSubmit>Add alias</StaffSubmit>
      </form>}
    </Card>}
    {mode === "create" && canCreate && (data.categories.length ? <Card>
      <DraftForm create appearance={<EditorialFields data={data} part="appearance" />} associations={<EditorialFields data={data} part="tags" />}>
        <EditorialFields data={data} part="details" />
      </DraftForm>
    </Card> : <p>Add a category before creating a draft.</p>)}
    {!mode && <>
    {!scoped && <form action={base} className="archive-filterbar">
      <label>Search<input className="input" name="q" defaultValue={search} maxLength={120} /></label>
      <label>Status<select className="input" name="state" defaultValue={state ?? ""}>
        <option value="">All</option><option value="draft">Draft</option><option value="published">Published</option><option value="withdrawn">Withdrawn</option>
      </select></label>
      <label>Category<select className="input" name="category" defaultValue={category ?? ""}>
        <option value="">All categories</option>{data.categories.map((term) => <option key={term.slug} value={term.slug}>{term.name}</option>)}
      </select></label>
      <button className="button" type="submit">Filter</button>
      <Link className="button button--ghost" href={base}>Reset</Link>
    </form>}
    {count !== undefined && <p className="text-meta text-ink-muted">{count} matching fandoms</p>}
    {rows.length ? <Card><ul className="record-list" role="list">{rows.map((fandom) => <li className="record-row" key={fandom.slug}>
      <div>{fandom.appearance && <div className="fandom-admin-thumb"><FandomArtwork seed={fandom.slug} category={fandom.category ?? ""} appearance={fandom.appearance} /></div>}
        <Link className="record-title-link min-h-touch" href={base + "/" + fandom.slug} prefetch={false}>{fandom.title}</Link>
        <p className="text-meta text-ink-muted">{fandom.slug}{fandom.category && " · " + fandom.category}{fandom.updatedAt && " · " + fandom.updatedAt.slice(0, 10)}</p></div>
      <div className="space-y-2"><StatusMark {...mark[fandom.state]} />
        <Disclosure label="Actions"><Link className="record-title-link" href={base + "/" + fandom.slug + "?preview=1"} prefetch={false}>Preview draft</Link></Disclosure></div>
    </li>)}</ul></Card> : <EmptyState message={scoped ? "No assigned fandoms on this page." : "No fandoms on this page."} />}
    {(after || data.rows.length > 25) && <nav className="archive-filterbar" aria-label="Management pages">
      {after && <Link className="button" href={base}>First page</Link>}
      {data.rows.length > 25 && <Link className="button" href={base + "?" + new URLSearchParams({ after: rows[24].slug, q: search ?? "", state: state ?? "", category: category ?? "" })}>Next page</Link>}
    </nav>}
    </>}
  </div>;
}

export function FandomManagementRecord({ data, scoped, outcome, preview }: { data: StaffFandom; scoped?: boolean; outcome?: string | string[]; preview?: boolean }) {
  const fields = { slug: data.slug, expected: String(data.head), scope: scoped ? "assigned" : "staff" };
  const draftPending = data.head !== data.published;
  const path = (scoped ? "/account/fandoms/manage/" : "/admin/fandoms/") + data.slug;
  if (preview) return <article className="space-y-3">
    <p className="staff-notice">Draft preview · Revision {data.head}</p>
    <Link className="button" href={path}>Return to editor</Link>
    <FandomIdentity title={data.title} description={data.summary} category={data.category} appearance={data.appearance} seed={data.slug}
      label={data.categories.find(({ slug }) => slug === data.category)?.name}>
      <p>{data.tags.filter(({ slug }) => data.draftTags.includes(slug)).map(({ name }) => name).join(" · ")}</p>
    </FandomIdentity>
    <p className="whitespace-pre-wrap">{data.introduction}</p>
    <Disclosure label="Associated records"><ul>{data.links.map((link) => <li key={link.token}>{link.title ?? "Unavailable record"} · {link.approved ? "Approved" : "Pending"}</li>)}</ul></Disclosure>
  </article>;
  return <article className="staff-content-card space-y-4">
    <Link href={scoped ? "/account/fandoms/manage" : "/admin/fandoms"} className="record-title-link inline-flex min-h-touch items-center">Fandom management</Link>
    <PageHeader title={data.title} description={data.slug} actions={data.state === "published"
      ? <Link className="button" href={"/fandoms/" + data.slug} prefetch={false}>View public fandom</Link> : undefined} />
    <Outcome outcome={outcome} />
    <Link className="button" href={path + "?preview=1"} prefetch={false}>Preview draft</Link>
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center gap-3"><StatusMark {...mark[data.state]} />
        <p className="text-meta">{draftPending ? "Pending revision " + data.head : "Current revision " + data.head}</p>
      </div>
      {draftPending && !data.canPublish && <p className="text-meta text-ink-muted">Publishing depends on your staff role and the current editorial policy.</p>}
      <div className="archive-filterbar">
        {draftPending && data.canPublish && <PlatformConfirmation kind="primary" trigger="Publish Fandom"
          title="Publish this fandom revision?" description="The saved draft will become the public revision."
          fields={{ ...fields, operation: "publish" }} action={updateFandom} />}
        {data.canManage && data.state === "published" && <PlatformConfirmation trigger="Withdraw fandom" title="Withdraw this fandom?"
          description="This removes the fandom from public discovery and related records. Its draft history and private follow preferences are retained."
          fields={{ ...fields, operation: "withdraw" }} action={updateFandom} />}
      </div>
    </Card>
    <Disclosure label="Edit next revision">
      <DraftForm>
        <Hidden fields={{ ...fields, operation: "edit" }} />
        <EditorialFields data={data} fandom={data} />
      </DraftForm>
    </Disclosure>
    <Card as="section" className="space-y-3" aria-labelledby="fandom-associations">
      <SectionHeader id="fandom-associations" title="Resource and Archive associations" />
      <Disclosure label="Propose an association"><form action={updateFandom} className="space-y-2">
        <Hidden fields={{ ...fields, operation: "propose" }} />
        <PublishedRecordPicker kinds={["resource", "archive"]} search={searchFandomAssociationRecords} excluded={data.links.map(({ kind, slug }) => ({ kind, slug }))} />
        <label className="flex min-h-touch items-center gap-2"><input type="checkbox" name="spoiler" /> Conceal behind a spoiler disclosure</label>
        <StaffSubmit>Submit association</StaffSubmit>
      </form></Disclosure>
      {data.links.length ? <ul className="record-list" role="list">{data.links.map((row) => <li key={row.token} className="record-row">
        <div><p>{row.title ?? "Unavailable record"}</p><p className="text-meta text-ink-muted">{row.kind} · {row.approved ? "Approved" : "Pending"}{row.spoiler ? " · Spoiler" : ""}</p></div>
        <form action={updateFandom} className="archive-filterbar">
          <Hidden fields={{ ...fields, kind: row.kind, id: row.id, token: row.token }} />
          {row.canApprove && <StaffSubmit name="operation" value="approve">Approve</StaffSubmit>}
          <StaffSubmit kind="ghost" name="operation" value="remove">Remove association</StaffSubmit>
        </form>
      </li>)}</ul> : <p className="text-ink-muted">No associations yet.</p>}
    </Card>
    {data.canManage && <Disclosure label="Manage scoped moderators">
      <form action={updateFandom} className="space-y-2">
        <Hidden fields={fields} />
        <label className="grid gap-1">Profile handle<input className={input} name="handle" maxLength={80} required /></label>
        <div className="archive-filterbar"><StaffSubmit name="operation" value="assign">Assign moderator</StaffSubmit>
          <StaffSubmit name="operation" value="revoke">Revoke assignment</StaffSubmit></div>
      </form>
      <p className="mt-2 text-meta text-ink-muted">{data.moderators.join(", ") || "No scoped moderators assigned."}</p>
    </Disclosure>}
  </article>;
}
