import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "../../../components/ui/button";
import { Icon } from "../../../components/ui/icon";
import { mutualPlatforms, relationshipLabels, relationships, type MutualAccountInput, type MutualDetails } from "../../../modules/mutuals/input";

export const platformLabels = { x: "X", youtube: "YouTube", twitch: "Twitch", github: "GitHub", instagram: "Instagram",
  tumblr: "Tumblr", bluesky: "Bluesky", website: "Other website", reddit: "Reddit", discord: "Discord" } as const;

export function MutualPrivacy() {
  return <p className="flex items-center gap-2 text-meta text-ink-muted"><Icon name="shield" /> Private to your account</p>;
}

export function MutualBack({ href = "/mutuals", children = "Back to Mutuals" }: { href?: string; children?: ReactNode }) {
  return <Link className="record-title-link inline-flex min-h-touch items-center" href={href}>{children}</Link>;
}

export function MutualOutcome({ outcome }: { outcome: unknown }) {
  if (outcome === "saved") return <p role="status">Changes saved.</p>;
  if (outcome === "unavailable") return <p role="alert" className="text-bad">Could not save the change. Check the values, selected record, or duplicates.</p>;
  return null;
}

export function MutualIdentity({ details, quick = false }: { details?: MutualDetails; quick?: boolean }) {
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1">Private nickname<input className="input" name="nickname" maxLength={200} defaultValue={details?.nickname ?? ""} /></label>
      <label className="grid gap-1">Known display name<input className="input" name="display_name" maxLength={200} defaultValue={details?.display_name ?? ""} /></label>
    </div>
    <p className="text-meta text-ink-muted">{quick ? "Optional when a profile or handle is supplied." : "Enter at least one name. Use the spelling you recognize."}</p>
    <label className="grid gap-1">Recognition cue<textarea className="input" rows={2} name="recognition" maxLength={1000} defaultValue={details?.recognition ?? ""} /></label>
    <label className="grid gap-1">Why you followed<textarea className="input" rows={2} name="follow_reason" maxLength={1000} defaultValue={details?.follow_reason ?? ""} /></label>
    {!quick && <>
      <label className="grid gap-1">Avatar description<input name="avatar_description" className="input" maxLength={500} defaultValue={details?.avatar_description ?? ""} /></label>
      <label className="grid gap-1">Private notes<textarea className="input" rows={5} name="notes" maxLength={8000} defaultValue={details?.notes ?? ""} /></label>
      <label className="grid gap-1">How you found them<input className="input" name="discovery" maxLength={1000} defaultValue={details?.discovery ?? ""} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">When you followed<input className="input" name="followed_on" placeholder="YYYY or YYYY-MM" maxLength={10} defaultValue={details?.followed_on ?? ""} /></label>
        <label className="grid gap-1">Mutual since<input className="input" name="mutual_since" placeholder="YYYY or YYYY-MM" maxLength={10} defaultValue={details?.mutual_since ?? ""} /></label>
      </div>
      <p className="text-meta text-ink-muted">Leave dates blank if unknown. A year, month, or full date is accepted.</p>
      <label className="grid gap-1">Relationship<select className="input" name="relationship" defaultValue={details?.relationship ?? "unknown"}>
        {relationships.map((value) => <option key={value} value={value}>{relationshipLabels[value]}</option>)}
      </select></label>
      <label className="flex min-h-touch items-center gap-2"><input name="favorite" type="checkbox" defaultChecked={details?.favorite} /> Favorite</label>
    </>}
  </>;
}

export function MutualAccountFields({ account, quick = false }: { account?: MutualAccountInput & { is_primary: boolean }; quick?: boolean }) {
  return <>
    <label className="grid gap-1">{quick ? "Public profile URL or handle" : "Public HTTPS profile URL"}
      <input className="input" name="profile" maxLength={2048} defaultValue={account?.url ?? ""} autoComplete="off" />
    </label>
    {!quick && <label className="grid gap-1">Known handle<input className="input" name="handle" maxLength={200} defaultValue={account?.handle ?? ""} autoComplete="off" /></label>}
    <label className="grid gap-1">Platform<select className="input" name="platform" defaultValue={account?.platform ?? ""}>
      <option value="">Detect from URL</option>
      {mutualPlatforms.map((p) => <option key={p} value={p}>{platformLabels[p]}</option>)}
    </select></label>
    {!quick && <>
      <label className="grid gap-1">Private account label<input className="input" name="label" maxLength={200} defaultValue={account?.label ?? ""} /></label>
      <label className="flex min-h-touch items-center gap-2"><input name="primary" type="checkbox" defaultChecked={account?.is_primary} /> Primary account</label>
    </>}
  </>;
}

export function AttachmentSelect({ label, options, children }: {
  label: string; options: { id: string; label: string }[]; children?: ReactNode;
}) {
  if (!options.length) return null;
  return <>
    {children}
    <label className="grid gap-1">{label}<select className="input" name="target" defaultValue="" required>
      <option value="" disabled>Select a record</option>
      {options.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
    </select></label>
    <Button type="submit">Attach</Button>
  </>;
}

