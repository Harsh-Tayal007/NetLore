import Link from "next/link";
import { lostKinds, lostPath, lostStatuses, type LostStatus } from "../modules/lost/input";
import type { LostItem } from "../modules/lost/repository";
import { Card } from "./ui/card";
import { StatusMark } from "./ui/status-mark";

export function LostStatusBadge({ status }: { status: LostStatus }) {
  return <StatusMark status={status==="found" ? "available" : status==="possible_match" ? "review"
    : status==="unresolved" || status==="closed" ? "unavailable" : "unknown"} label={lostStatuses[status]} />;
}

export function LostCard({ item }: { item: LostItem }) {
  return <Card as="article" className="h-full min-w-0 space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <span className="text-meta text-ink-muted">{lostKinds[item.kind]}</span><LostStatusBadge status={item.status} />
    </div>
    <h2 className="text-subhead font-semibold"><Link className="record-title-link wrap-anywhere" href={`${lostPath}/${item.id}`} prefetch={false}>{item.title}</Link></h2>
    <p className="line-clamp-3 wrap-anywhere">{item.description}</p>
    {item.approximate && <p className="text-meta text-ink-muted">Approximate date {item.approximate}</p>}
    <LostTags tags={item.tags} />
  </Card>;
}

export function LostTags({ tags }: { tags: string[] }) {
  return tags.length > 0 && <ul className="flex flex-wrap gap-2 text-meta" aria-label="Tags">{tags.map((tag) => <li key={tag}>
    <Link className="record-title-link wrap-anywhere" href={`${lostPath}?${new URLSearchParams({ tag })}`} prefetch={false}>{tag}</Link>
  </li>)}</ul>;
}

export function LostSource({ url, label }: { url: string | null; label: string }) {
  return url && <div className="min-w-0"><span className="block text-meta text-ink-muted">{label}</span>
    <a className="record-title-link wrap-anywhere" href={url} rel="noreferrer nofollow">{url}</a></div>;
}
