import Link from "next/link";
import { quickSaveHref } from "../../components/site-nav";
import { ChipLink } from "../../components/ui/chip";
import { EvidenceHost } from "../../components/ui/evidence-host";
import { Icon } from "../../components/ui/icon";
import { hueFor, monogram } from "../../components/ui/monogram";
import { AvailabilityMark } from "../../components/resource-availability";
import { directoryUrl } from "../../modules/directory/input";
import type { DirectoryPage } from "../../modules/directory/repository";

export function ResourceLinks({ resource, compact = false }: {
  resource: Pick<DirectoryPage["items"][number], "canonicalUrl" | "slug" | "title">; compact?: boolean;
}) {
  const site = directoryUrl(resource.canonicalUrl);
  return <>
    {site && <a href={site.href} rel="noreferrer" aria-label={`Visit ${resource.title} on ${site.host}`}
      className={compact ? "button button--ghost" : "button button--primary"}>
      {compact ? "Visit" : "Visit website"}<Icon name="external" size={15} />
    </a>}
    <Link href={`${quickSaveHref}&resource=${resource.slug}`} prefetch={false} className={compact ? "button button--ghost button--compact" : "button button--secondary"}
      aria-label={`Save ${resource.title} to Library`}><Icon name="bookmark" size={15} />{compact ? "Save" : "Save to Library"}</Link>
  </>;
}

export function EntryCard({ resource, heading: Heading = "h2", compact = false, featured = false, categorySuffix = "", showCommunity = false }: {
  resource: DirectoryPage["items"][number]; heading?: "h2" | "h3"; compact?: boolean; featured?: boolean; categorySuffix?: string; showCommunity?: boolean;
}) {
  const path = `/resources/${resource.slug}`;
  const availability = resource.availability !== "unknown" ? resource.availability : undefined;
  return <article className="entry-card glass-tile" data-hue={hueFor(resource.slug)} data-featured={featured || undefined}>
    <div className="directory-card-identity">
      <span className="entry-monogram" aria-hidden="true">{monogram(resource.title)}</span>
      <div className="min-w-0">
        <Heading className="text-row font-semibold wrap-anywhere">
          <Link href={path} className="record-title-link entry-card-link" prefetch={false}>{resource.title}</Link>
        </Heading>
        <span className="font-mono text-evidence text-ink-muted wrap-anywhere"><EvidenceHost host={resource.host} /></span>
      </div>
    </div>
    {!compact && <p className="entry-description wrap-anywhere">{resource.description}</p>}
    {(availability || resource.publishedAt || !!resource.categories?.length) && <div className="directory-card-meta">
      {availability && <AvailabilityMark state={availability} />}
      {resource.publishedAt && <time dateTime={resource.publishedAt} className="text-meta text-ink-muted">{resource.publishedAt.slice(0, 10)}</time>}
      {resource.categories?.map(({ slug, name }) => <ChipLink key={slug} href={`/categories/${slug}${categorySuffix}`}>{name}</ChipLink>)}
    </div>}
    <div className="directory-card-actions">
      <ResourceLinks resource={resource} compact />
      {showCommunity && typeof resource.score === "number" && <Link href={`${path}#resource-vote`} prefetch={false}
        className="button button--ghost" aria-label={`Vote on ${resource.title}. NetLore score ${resource.score}`}>
        <Icon name="ratio" size={15} />Vote {resource.score !== 0 && <span className="text-meta text-ink-muted">{resource.score}</span>}
      </Link>}
    </div>
  </article>;
}
