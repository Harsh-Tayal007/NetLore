import Link from "next/link";
import { ResourceLinks } from "../app/(public)/resource-card";
import { archiveKinds, originStatuses } from "../modules/archive/input";
import { archiveDatePrecision } from "../modules/archive/feeds";
import { manualRatioMultiplier } from "../modules/archive/ratio";
import type { FandomFeedCard as FeedCard } from "../modules/fandoms/repository";
import { ArchiveCitation } from "./archive-citation";
import { AvailabilityMark } from "./resource-availability";
import { quickSaveHref } from "./site-nav";
import { Disclosure } from "./ui/disclosure";
import { Icon, type IconName } from "./ui/icon";

const icons: Record<FeedCard["kind"], IconName> = { resource: "globe", trend: "activity", meme: "grid", iconic: "flag", ratio: "ratio", thread: "chat" };

function RatioPreview({ card }: { card: Extract<FeedCard, { ratio: unknown }> }) {
  const ratio = card.ratio;
  if (!ratio) return null;
  const [original, compared] = ratio.countsPublic ? [ratio.originalLikes, ratio.responseLikes] : [null, null];
  const max = original !== null && compared !== null ? Math.max(Number(original), Number(compared)) : 0;
  return <div className="fandom-feed-inset space-y-1">
    <p className="text-meta">Recorded on <time dateTime={ratio.observed}>{ratio.observed}</time></p>
    {ratio.countsPublic ? <>
      <dl className="fandom-feed-ratio">
        {([["Original", original], ["Compared", compared]] as const).map(([label, value]) => <div key={label}>
          <dt>{label} likes</dt><dd>{value !== null ? BigInt(value).toLocaleString("en") : "Unknown"}</dd>
          {max > 0 && value !== null && <div className="archive-ratio-track" aria-hidden="true">
            <span style={{ width: (Number(value) / max * 100) + "%" }} />
          </div>}
        </div>)}
      </dl>
      {manualRatioMultiplier(original, compared) && <p className="text-meta">Compared ÷ original · {manualRatioMultiplier(original, compared)}</p>}
    </> : <p className="text-meta text-ink-muted">Likes are unavailable in this publication.</p>}
  </div>;
}

export function FandomFeedCard({ card }: { card: FeedCard }) {
  const resource = card.kind === "resource";
  const path = (resource ? "/resources/" : "/archive/") + card.slug;
  return <article className="fandom-feed-card space-y-3" data-content-kind={card.kind}>
    <div className="fandom-feed-identity">
      <span className="fandom-feed-icon"><Icon name={icons[card.kind]} size={19} /></span>
      <p className="text-meta text-ink-muted">{resource ? card.host : archiveKinds[card.kind]}</p>
    </div>
    <h3 className="text-section font-semibold"><Link className="record-title-link" href={path} prefetch={false}>{card.title}</Link></h3>
    <p className="wrap-anywhere">{card.summary}</p>
    {resource ? <AvailabilityMark state={card.availability ?? "unknown"} /> : <>
      {card.kind !== "ratio" && card.origin !== "unknown" && <p className="text-meta">Origin · {originStatuses[card.origin]}</p>}
      {card.kind === "ratio" && <RatioPreview card={card} />}
      {card.event?.date && <div className="fandom-feed-inset space-y-1">
        <p className="flex flex-wrap items-center gap-x-2 text-meta"><Icon name="clock" size={16} />
          <time dateTime={card.event.date}>{card.event.date}</time><span>{archiveDatePrecision(card.event.date)}</span>
        </p>
        <p>{card.event.detail}</p>
        <ArchiveCitation number={card.event.source} slug={card.slug} />
      </div>}
    </>}
    <Disclosure label="More actions">
      <div className="flex flex-wrap items-center gap-2">
        {resource ? <>
          <ResourceLinks resource={{ slug: card.slug, title: card.title, canonicalUrl: card.url }} compact />
          <Link className="button button--ghost" href={path + "#resource-vote"} prefetch={false}>Vote</Link>
          <Link className="button button--ghost" href={path + "#community"} prefetch={false}>Report or suggest edit</Link>
        </> : <>
          <Link className="button button--ghost" href={quickSaveHref + "&archive=" + card.slug} prefetch={false}>Save to Library</Link>
          <Link className="button button--ghost" href={path + "#archive-sources"} prefetch={false}>Sources</Link>
          {card.kind === "iconic" && <Link className="button button--ghost" href={path + "#notable-votes"} prefetch={false}>Vote</Link>}
        </>}
      </div>
    </Disclosure>
  </article>;
}
