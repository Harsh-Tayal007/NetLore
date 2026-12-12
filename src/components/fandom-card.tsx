import Link from "next/link";
import type { ReactNode } from "react";
import { fandomHref } from "../modules/fandoms/input";
import type { FandomListing } from "../modules/fandoms/repository";
import { FandomArtwork } from "./fandom-identity";
import { Card } from "./ui/card";
import { Icon } from "./ui/icon";

export function FandomTags({ entry, query, category, limit }: { entry: FandomListing; query?: string; category?: string; limit?: number }) {
  return entry.tags.length > 0 && <ul className="fandom-tag-list" role="list" aria-label="Fandom tags">
    {entry.tags.slice(0, limit).map((name, index) => <li key={entry.tagSlugs[index]}>
      <Link className="fandom-tag record-title-link" href={fandomHref(query, category, undefined, entry.tagSlugs[index])} prefetch={false}>{name}</Link>
    </li>)}
  </ul>;
}

export function FandomCard({ entry, actions, recent = false, query, category }: {
  entry: FandomListing; actions?: ReactNode; recent?: boolean; query?: string; category?: string;
}) {
  return <Card as="article" variant="interactive" className="magic-bento__card fandom-card">
    <FandomArtwork seed={entry.slug} category={entry.category} appearance={entry.appearance} />
    <div className="fandom-card-body space-y-2">
      <p className="fandom-card-category">{entry.categoryName}
        {recent && entry.publishedAt && <> · <time dateTime={new Date(entry.publishedAt).toISOString()}>{new Date(entry.publishedAt).toISOString().slice(0, 10)}</time></>}
      </p>
      <h3 className="text-section font-semibold"><Link className="record-title-link fandom-card-link" href={"/fandoms/" + entry.slug} prefetch={false}>
        {entry.title}<Icon name="chevron" size={16} />
      </Link></h3>
      <p className="text-ink-muted">{entry.summary}</p>
      {!recent && <FandomTags entry={entry} query={query} category={category} limit={4} />}
      {actions}
    </div>
  </Card>;
}
