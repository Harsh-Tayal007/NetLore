import Link from "next/link";
import { notFound } from "next/navigation";
import { ResourceAvailability } from "../../../../components/resource-availability";
import { FandomRecordLinks } from "../../../../components/fandom-record-links";
import { RelatedCommunity } from "../../../../components/related-community";
import { PublishedShare } from "../../../../components/published-share";
import { ChipLink } from "../../../../components/ui/chip";
import { monogram } from "../../../../components/ui/monogram";
import { Card } from "../../../../components/ui/card";
import { Disclosure } from "../../../../components/ui/disclosure";
import { DocHelp } from "../../../../components/ui/doc-help";
import { Icon } from "../../../../components/ui/icon";
import { InfoTip } from "../../../../components/ui/info-tip";
import { PageHero } from "../../../../components/ui/page-hero";
import { SectionHeader } from "../../../../components/ui/section-header";
import { StatusMark } from "../../../../components/ui/status-mark";
import { Timeline } from "../../../../components/ui/timeline";
import { directoryUrl } from "../../../../modules/directory/input";
import { loadPublicResource } from "../../../../modules/directory/pages";
import { sharedRecordMetadata } from "../../../../modules/sharing/metadata";
import { readResourceMonitoring } from "../../../../modules/directory/monitoring";
import { networkToolsConfigured } from "../../../../modules/tools/network-readiness";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { DirectoryUnavailable } from "../../directory-list";
import { ResourceLinks } from "../../resource-card";
import { Feedback } from "./feedback";
import { WatchControl } from "./watch-control";
import { creditNames } from "../../../../modules/contributors/repository";

type Props = { params: Promise<{ slug: string }>; searchParams?: Promise<{ feedback?: string; watch?: string }> };
const statusLabels = { documented: "Documented", uncertain: "Uncertain", disputed: "Disputed" };
const claimMarks = { documented: "available", uncertain: "unknown", disputed: "review" } as const;

export async function generateMetadata({ params }: Props) {
  const resource = await loadPublicResource((await params).slug);
  if (resource === null) notFound();
  if (!resource) return { title: "Directory temporarily unavailable | NetLore", robots: { index: false } };
  return sharedRecordMetadata({ kind:"resource",key:resource.slug }, resource.title, resource.description);
}

export default async function Resource({ params, searchParams }: Props) {
  const resource = await loadPublicResource((await params).slug);
  if (resource === null) notFound();
  if (!resource) return <DirectoryUnavailable />;
  const query = await searchParams;
  const runtime = getAuthRuntime();
  const monitoring = runtime ? await readResourceMonitoring(runtime.pool, resource.id, resource.revision).catch(() => undefined) : undefined;
  return <article className="resource-detail space-y-5">
    <Link href="/discover" className="button button--ghost button--compact">Back to Discover</Link>
    <PageHero title={resource.title} description={resource.description} info={<InfoTip topic="discover.overview" />} aside={<div className="well space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-meta text-ink-muted">
        <span className="entry-monogram" aria-hidden="true">{monogram(resource.title)}</span>
        <span className="font-mono wrap-anywhere">{resource.host}</span>
        {resource.history[0] && <span>Last published <time className="font-mono" dateTime={resource.history[0].publishedAt.toISOString()}>
          {resource.history[0].publishedAt.toISOString().slice(0, 10)}</time></span>}
      </div>
      {resource.categories.length > 0 && <nav aria-label="Resource categories" className="flex flex-wrap gap-1">
        {resource.categories.map(({ slug, name }) => <ChipLink key={slug} href={`/categories/${slug}`}>{name}</ChipLink>)}
      </nav>}
    </div>} />
    <div className="resource-detail-grid">
    <aside className="resource-action-rail" aria-label="Resource actions">
      <div className="glass resource-action-panel p-3">
        <div className="resource-primary-actions"><ResourceLinks resource={resource} /></div>
        <div className="resource-action-links">
          <PublishedShare record={{ kind:"resource",key:resource.slug }} title={resource.title} />
          <a className="button button--ghost button--compact" href="#resource-vote"><Icon name="ratio" size={16} />Vote</a>
          {resource.alternatives.length > 0 && <a className="button button--ghost button--compact" href="#resource-alternatives">
            <Icon name="layers" size={16} />Alternatives</a>}
          <a className="button button--ghost button--compact" href="#community"><Icon name="flag" size={16} />Report or suggest an edit</a>
        </div>
        <WatchControl resource={resource} outcome={query?.watch} />
      </div>
    </aside>
    <div className="resource-detail-flow space-y-5">
    <ResourceAvailability monitoring={monitoring} liveChecks={networkToolsConfigured()} />
    <FandomRecordLinks kind="resource" slug={resource.slug} />
    <RelatedCommunity kind="resource" slug={resource.slug} />
    <Card as="section" className="space-y-2" aria-labelledby="resource-evidence">
      <SectionHeader id="resource-evidence" title="Claims and sources" />
      {resource.claims.length ? <ul role="list" className="record-list">
          {resource.claims.map((claim, index) => {
            const evidence = directoryUrl(claim.evidenceUrl);
            return <li key={`${claim.type}-${index}`} className="record-row">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-x-1">
                  <h3 className="font-medium">{claim.type}</h3>
                  {!resource.claims.slice(0, index).some((prior) => prior.type === claim.type) &&
                    <InfoTip topic="discover.status-and-evidence" label={`${claim.type} claims`} />}
                </div>
                <p>{claim.value}</p>
              </div>
              <div className="space-y-1 text-meta text-ink-muted">
                <StatusMark status={claimMarks[claim.status]} label={statusLabels[claim.status]} />
                <p>Observed <time className="font-mono" dateTime={claim.observedAt}>{claim.observedAt}</time></p>
                {evidence && <a href={evidence.href} rel="noreferrer" className="inline-block min-h-touch content-center text-link underline wrap-anywhere">
                  Source on {evidence.host}<Icon name="external" size={14} className="external-link-icon" />
                </a>}
              </div>
            </li>;
          })}
      </ul> : <p>No source claims have been published for this resource.</p>}
    </Card>
    {resource.alternatives.length > 0 && <Card as="section" id="resource-alternatives" className="space-y-2" aria-labelledby="resource-alternatives-heading">
      <SectionHeader id="resource-alternatives-heading" title="Alternatives" />
      <ul role="list" className="record-list">
        {resource.alternatives.map((alternative) => <li key={alternative.slug} className="record-row">
          <div>
            <h3 className="font-medium"><Link href={`/resources/${alternative.slug}`} className="record-title-link inline-flex min-h-touch items-center">{alternative.title}</Link></h3>
            <p className="font-mono text-evidence text-ink-muted">{alternative.host}</p>
          </div>
          <p>{alternative.reason}</p>
        </li>)}
      </ul>
    </Card>}
    {resource.history.length > 0 && <Disclosure label="Publication history">
      <Timeline items={resource.history.map((row) => ({
        id: String(row.revision), title: `Revision ${row.revision}`, at: row.publishedAt.toISOString(),
        description: <p className="wrap-anywhere">{row.summary}</p>,
      }))} />
    </Disclosure>}
    {resource.credits.length > 0 && <Card as="section" variant="subtle" className="space-y-2" aria-labelledby="resource-credits">
      <SectionHeader id="resource-credits" title="Recent contributor credits" />
      <ul className="divide-y divide-rule border-y border-rule">
        {resource.credits.map((credit) => <li key={`${credit.handle}:${credit.revision}:${credit.type}`} className="py-2">
          <Link href={`/u/${credit.handle}`} className="text-link underline">{credit.displayName}</Link> · {creditNames[credit.type]} · Revision {credit.revision}
        </li>)}
      </ul>
    </Card>}
    <Feedback slug={resource.slug} score={resource.communityScore} outcome={query?.feedback} />
    <DocHelp topic="discover.status-and-evidence" label="How to read status and evidence" />
    </div>
    </div>
  </article>;
}
