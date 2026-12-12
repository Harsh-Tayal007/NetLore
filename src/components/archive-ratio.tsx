import { ratioRelations } from "../modules/archive/input";
import { manualRatioMultiplier } from "../modules/archive/ratio";
import type { ReviewedRatio } from "../modules/archive/repository";
import { ArchiveCitation, ArchiveSourceLink } from "./archive-citation";
import { Card } from "./ui/card";
import { SectionHeader } from "./ui/section-header";

const count = (value: bigint) => value.toLocaleString("en-US");
const zero = BigInt(0);
const basisPoints = BigInt(10000);

export function ArchiveRatio({ ratio, staffPreview = false }: { ratio: ReviewedRatio; staffPreview?: boolean }) {
  const showCounts = staffPreview || ratio.countsPublic;
  const original = showCounts && ratio.originalLikes !== null ? BigInt(ratio.originalLikes) : null;
  const compared = showCounts && ratio.responseLikes !== null ? BigInt(ratio.responseLikes) : null;
  const difference = original !== null && compared !== null ? compared - original : null;
  const scale = original !== null && compared !== null ? (original > compared ? original : compared) : zero;
  const posts = [
    { label: "Original post", href: ratio.originalUrl, likes: original },
    { label: "Compared post", href: ratio.responseUrl, likes: compared },
  ];
  return <Card as="section" aria-labelledby="ratio-observation" className="archive-comparison space-y-3">
    <SectionHeader id="ratio-observation" title="Manual ratio observation" />
    <p className="text-meta text-ink-muted">
      {ratioRelations[ratio.relation]} · Observed <time dateTime={ratio.observed}>{ratio.observed}</time> · <ArchiveCitation number={ratio.source} />
    </p>
    <ul className="archive-versus" role="list">
      {posts.map(({ label, href, likes }, index) => <li key={label} data-side={index === 0 ? "original" : "compared"}>
        <ArchiveSourceLink href={href} label={label} />
        {showCounts && <p><span className="archive-like-count">{likes === null ? "Unknown" : count(likes)}</span> <span className="text-meta text-ink-muted">recorded likes</span></p>}
        {scale > zero && likes !== null && <div className="archive-ratio-track" aria-hidden="true">
          <span style={{ inlineSize: `${Number((likes * basisPoints) / scale) / 100}%` }} />
        </div>}
      </li>)}
    </ul>
    {showCounts ? <>
      {staffPreview && <p className="text-meta text-ink-muted">
        {ratio.countsPublic ? "Counts approved for this revision." : "Counts are private to staff review."}
      </p>}
      <dl className="archive-comparison-totals">
        <div><dt>Compared ÷ original</dt><dd className="font-mono wrap-anywhere">{manualRatioMultiplier(ratio.originalLikes, ratio.responseLikes) ?? "Undefined"}</dd></div>
        <div><dt>Absolute like difference</dt><dd className="font-mono wrap-anywhere">{difference === null ? "Unknown" : count(difference < zero ? -difference : difference)}</dd></div>
      </dl>
    </> : <p className="text-meta text-ink-muted">Counts are unavailable in this publication.</p>}
  </Card>;
}
