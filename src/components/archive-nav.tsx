import Link from "next/link";
import { graveyardPath, rewindPath } from "../modules/archive/feeds";
import { archivePath } from "../modules/archive/links";
import { hallOfFamePath } from "../modules/archive/rankings";

const links = [
  { href: archivePath, label: "Archive" },
  { href: "/culture/ratios", label: "Ratios" },
  { href: hallOfFamePath, label: "Hall of Fame" },
  { href: rewindPath, label: "Internet Rewind" },
  { href: graveyardPath, label: "Graveyard" },
  { href: "/lost-and-found", label: "Lost & Found" },
] as const;

export function ArchiveNav({ current }: { current?: typeof links[number]["href"] }) {
  return <nav className="archive-filterbar border-b border-rule pb-2" aria-label="Archive sections">
    {links.map(({ href, label }) => <Link key={href} className="directory-tab" href={href}
      aria-current={current === href ? "page" : undefined}>{label}</Link>)}
  </nav>;
}
