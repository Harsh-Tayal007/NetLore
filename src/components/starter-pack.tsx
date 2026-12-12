import Link from "next/link";
import { recordLabels } from "../modules/published-records";
import { packAppearance, type PackDetail, type PackSummary, type PackTag } from "../modules/starter-packs/repository";
import { FandomArtwork, FandomIdentity } from "./fandom-identity";
import { Card } from "./ui/card";
import { EmptyState } from "./ui/empty-state";
import { Icon } from "./ui/icon";
import { SectionHeader } from "./ui/section-header";

const recordRoutes = { creator: "/creators/", fandom: "/fandoms/", resource: "/resources/", archive: "/archive/" };

export function StarterPackCards({ packs }: { packs: PackSummary[] }) {
  return <ul className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3" role="list">
    {packs.map((pack) => <li key={pack.slug} className="min-w-0">
      <Card variant="editorial" className="starter-pack-card interactive-surface h-full space-y-3">
        <FandomArtwork seed={pack.slug} category="starter-pack" appearance={packAppearance(pack.banner)} />
        {pack.fandom_title && <p className="text-meta text-ink-muted">{pack.fandom_title}</p>}
        <h3 className="font-display text-subhead font-semibold">
          <Link className="record-title-link" href={"/starter-packs/" + pack.slug}>{pack.title}</Link>
        </h3>
        <p className="text-meta text-ink-muted line-clamp-3">{pack.description}</p>
      </Card>
    </li>)}
  </ul>;
}

export function StarterPackContent({ pack, tags, preview = false }: { pack: PackDetail; tags: PackTag[]; preview?: boolean }) {
  const recommended = pack.items.filter(({ account }) => account?.url.startsWith("https://"));
  return <article className="fandom-workspace space-y-5">
    <FandomIdentity title={pack.title} description={pack.description} label="Starter pack" category="starter-pack"
      seed={pack.slug} appearance={packAppearance(pack.banner)}>
      {pack.fandom && pack.fandom_title && <Link className="record-title-link" href={"/fandoms/" + pack.fandom}>{pack.fandom_title}</Link>}
      {pack.tags.length > 0 && <ul className="fandom-tag-list" aria-label="Pack tags">
        {tags.filter(({ slug }) => pack.tags.includes(slug)).map(({ slug, name }) => <li key={slug}>
          <Link className="fandom-tag" href={"/starter-packs?" + new URLSearchParams({ tag: slug })}>{name}</Link>
        </li>)}
      </ul>}
      {pack.author_name && pack.author_handle && <p className="text-meta text-ink-muted">Curated by{" "}
        <Link className="text-link underline" href={"/u/" + pack.author_handle}>{pack.author_name}</Link>
      </p>}
    </FandomIdentity>
    <section aria-labelledby="pack-records" className="space-y-3">
      <SectionHeader id="pack-records" title="Curated records" />
      {pack.items.length ? <ol className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {pack.items.map(({ kind, slug, title, summary }) => <li key={kind+":"+slug} className="min-w-0">
          <Card className="starter-pack-card h-full space-y-1">
            <p className="text-meta text-ink-muted">{recordLabels[kind]}</p>
            <h3 className="font-semibold">{title
              ? <Link className="record-title-link" href={recordRoutes[kind]+slug}>{title}</Link>
              : preview ? slug : null}</h3>
            <p className="text-meta text-ink-muted">{summary ?? (preview ? "This record is no longer published." : "")}</p>
          </Card>
        </li>)}
      </ol> : <EmptyState message="There are no currently published records in this pack." />}
    </section>
    {recommended.length > 0 && <section aria-labelledby="pack-accounts" className="space-y-3">
      <SectionHeader id="pack-accounts" title="Recommended accounts" />
      <Card><ul className="record-list">{recommended.map(({ slug, title, account }) => account &&
        <li className="record-row" key={slug}>
          <Link className="record-title-link" href={"/creators/"+slug}>{title}</Link>
          <a className="record-title-link inline-flex items-center gap-1" href={account.url} rel="noreferrer">
            {account.handle} · {account.platform}<Icon name="external" size={14} />
          </a>
        </li>)}</ul></Card>
    </section>}
  </article>;
}
