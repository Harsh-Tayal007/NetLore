import Link from "next/link";
import { archiveKinds } from "../modules/archive/input";
import type { ArchiveListing } from "../modules/archive/repository";
import { archiveIcons } from "./archive-masthead";
import { Card } from "./ui/card";
import { Icon } from "./ui/icon";

export function ArchiveListingRows({ entries }: { entries: ArchiveListing[] }) {
  return <ul className="archive-records" role="list">
    {entries.map((entry) => {
      const tone = entry.kind === "iconic" ? "rank" : entry.kind;
      return <li key={entry.slug} data-archive-art={tone}>
        <Card as="article" variant="editorial" className="archive-list-card">
          <Icon name={archiveIcons[tone]} size={22} />
          <div className="min-w-0 space-y-1">
            <p className="text-meta text-ink-muted">{archiveKinds[entry.kind]}</p>
            <h2 className="archive-list-title text-section font-semibold"><Link className="record-title-link" href={"/archive/" + entry.slug} prefetch={false}>{entry.title}</Link></h2>
            <p className="wrap-anywhere">{entry.summary}</p>
          </div>
        </Card>
      </li>;
    })}
  </ul>;
}
