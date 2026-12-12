import Link from "next/link";
import { FandomArtwork } from "./fandom-identity";
import { Avatar } from "./ui/avatar";
import { Icon, type IconName } from "./ui/icon";
import { Card } from "./ui/card";
import { Disclosure } from "./ui/disclosure";
import { PageHeader } from "./ui/page-header";
import type { CreatorEntry } from "../modules/creators/repository";
import { quickSaveHref } from "./site-nav";

const icon: Record<string,IconName> = { x:"chat", youtube:"play", twitch:"play", github:"code", instagram:"grid", tumblr:"docs", bluesky:"chat", website:"globe" };
const paths = { fandom:"/fandoms/", resource:"/resources/", archive:"/archive/" };
export function CreatorCards({ entries, compact }: { entries: CreatorEntry[]; compact?: boolean }) {
  return <ul role="list" className={compact ? "grid gap-2" : "archive-records"}>
    {entries.map((entry) => <li key={entry.slug}>
      <Card as="article" variant="interactive" className="h-full space-y-2">
        {!compact && <FandomArtwork seed={entry.slug} category={entry.classifications[0]} />}
        <div className="flex items-center gap-3"><Avatar name={entry.title} />
          <h3 className="min-w-0 wrap-anywhere font-semibold"><Link className="record-title-link" href={"/creators/" + entry.slug} prefetch={false}>{entry.title}</Link></h3>
        </div>
        <p>{entry.summary}</p>
        <p className="text-meta text-ink-muted">{entry.classifications.join(" · ")}</p>
        {entry.accounts[0] && <p className="flex items-center gap-2 text-meta"><Icon name={icon[entry.accounts[0].platform]} size={16} className="shrink-0" />
          <span className="min-w-0 wrap-anywhere">{entry.accounts[0].handle} · {entry.accounts[0].platform}</span></p>}
        <p className="text-meta text-ink-muted">{entry.links.filter(({ kind }) => kind === "fandom").map(({ title,slug }) => title ?? slug).join(" · ")}</p>
      </Card>
    </li>)}
  </ul>;
}

export function CreatorProfile({ entry, preview = false }: { entry: CreatorEntry; preview?: boolean }) {
  return <article className="fandom-workspace space-y-4">
    <FandomArtwork seed={entry.slug} category={entry.classifications[0]} beam />
    <div className="flex items-start gap-3"><Avatar name={entry.title} /><PageHeader title={entry.title} description={entry.summary} /></div>
    <p className="text-meta text-ink-muted">Editorial listing of public creator accounts</p>
    {entry.aliases.length>0 && <p>Also known as {entry.aliases.join(", ")}</p>}
    <p className="whitespace-pre-wrap">{entry.description}</p>
    <p className="text-meta">{[...entry.classifications,...entry.tags].join(" · ")}</p>
    <Card as="section" className="space-y-2">
      <h2 className="text-section font-semibold">Public accounts</h2>
      <ul className="divide-y divide-rule">{entry.accounts.map((account) => <li className="py-2" key={account.url}>
        <a href={account.url} rel="noreferrer" className="record-title-link inline-flex items-center gap-2"><Icon name={icon[account.platform]} />
          {account.handle} · {account.platform}{account.primary ? " · Primary" : ""}<Icon name="external" size={14} /></a>
        {account.observed && <p className="text-meta text-ink-muted">Recorded <time dateTime={account.observed}>{account.observed}</time></p>}
      </li>)}</ul>
    </Card>
    {entry.links.length>0 && <Card as="section" className="space-y-2"><h2 className="text-section font-semibold">Related records</h2>
      <ul>{entry.links.map(({ kind,slug,title }) => <li key={kind+slug}>
        <Link className="record-title-link inline-flex min-h-touch items-center" href={paths[kind]+slug}>{title ?? slug}</Link> · {kind}
      </li>)}</ul></Card>}
    <Disclosure label="Editorial sources"><ul className="space-y-2">{entry.evidence.map(({ url,note }) =>
      <li key={url}><p>{note}</p><a className="text-link underline wrap-anywhere" href={url} rel="noreferrer">{url}</a></li>)}</ul></Disclosure>
    {entry.author_handle && entry.author_name && <p className="text-meta">Edited by <Link className="text-link underline" href={"/u/"+entry.author_handle}>{entry.author_name}</Link></p>}
    {!preview && <div className="archive-filterbar">
      <Link href={quickSaveHref + "&creator=" + entry.slug} className="button" prefetch={false}>Save to Library</Link>
      <Link href="/suggestions" className="button button--ghost">Suggest a correction</Link>
    </div>}
  </article>;
}
