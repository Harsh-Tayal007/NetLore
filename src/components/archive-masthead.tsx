import Link from "next/link";
import type { ReactNode } from "react";
import { archiveListHref } from "../modules/archive/links";
import { graveyardPath, rewindPath } from "../modules/archive/feeds";
import { hallOfFameHref, hallOfFamePath } from "../modules/archive/rankings";
import { Card } from "./ui/card";
import { DotPattern } from "./ui/dot-pattern";
import { Icon, type IconName } from "./ui/icon";
import { PageHeader } from "./ui/page-header";

export type ArchiveArtwork = "archive" | "trend" | "meme" | "ratio" | "rank" | "rewind" | "graveyard" | "thread";
export const archiveIcons: Record<ArchiveArtwork, IconName> = {
  archive: "archive", trend: "activity", meme: "grid", ratio: "ratio", rank: "flag", rewind: "clock", graveyard: "layers", thread: "chat",
};

export function ArchiveMasthead({ title, description, tone, info, actions, context, children }: {
  title: string; description: string; tone: ArchiveArtwork; info?: ReactNode; actions?: ReactNode; context?: ReactNode; children?: ReactNode;
}) {
  return <Card as="section" className="archive-masthead" data-archive-art={tone}>
    <div className="archive-masthead-art" aria-hidden="true"><DotPattern /><Icon name={archiveIcons[tone]} size={76} /></div>
    <div className="archive-masthead-content space-y-3">
      {context}
      <PageHeader title={title} description={description} actions={actions} info={info} editorial />
      {children}
    </div>
  </Card>;
}

const editions: { tone: ArchiveArtwork; href: string; title: string; description: string }[] = [
  { tone: "trend", href: archiveListHref("", null, "trend"), title: "Trends and origins", description: "Trace how documented trends spread." },
  { tone: "meme", href: archiveListHref("", null, "meme"), title: "Memes", description: "Read sourced accounts of meme origins." },
  { tone: "ratio", href: "/culture/ratios", title: "Insane Ratios", description: "Compare recorded post engagement." },
  { tone: "rank", href: hallOfFamePath, title: "Hall of Fame", description: "See notable posts ranked by community votes." },
  { tone: "rewind", href: rewindPath, title: "Internet Rewind", description: "Browse dated events across the archive." },
  { tone: "graveyard", href: graveyardPath, title: "Internet Graveyard", description: "Find source references editors marked removed." },
];

export function ArchiveEditions() {
  return <nav className="archive-editions" aria-label="Explore the Archive">
    {editions.map(({ tone, href, title, description }) => <div key={href} className="magic-bento__cell" data-archive-art={tone}>
      <Link href={href} prefetch={false} className="magic-bento__card archive-edition">
        <span className="magic-bento__border" aria-hidden="true" />
        <span className="archive-edition-icon"><Icon name={archiveIcons[tone]} size={25} /></span>
        <span className="archive-edition-text"><strong>{title}</strong><span>{description}</span></span>
      </Link>
      {tone === "rank" && <Link className="record-title-link archive-ranking-link" href={hallOfFameHref(20)} prefetch={false}>Top 20 editorial rankings</Link>}
    </div>)}
  </nav>;
}
