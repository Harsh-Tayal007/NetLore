import Link from "next/link";
import { Icon, type IconName } from "../../components/ui/icon";

const modules = [
  { key: "discover", title: "Discover", href: "/discover", icon: "discover", tone: "violet", description: "Search a public directory of useful websites." },
  { key: "library", title: "Library", href: "/library", icon: "library", tone: "blue", description: "Collect and organize your private bookmarks." },
  { key: "tools", title: "Tools", href: "/tools", icon: "tools", tone: "green", description: "Clean URLs, work with bookmark files, and convert timestamps." },
  { key: "archive", title: "Archive", href: "/archive", icon: "archive", tone: "violet", description: "Trace internet culture through published sources." },
  { key: "ratios", title: "Insane Ratios", href: "/culture/ratios", icon: "ratio", tone: "amber", description: "Compare sourced engagement snapshots." },
  { key: "rewind", title: "Internet Rewind", href: "/culture/rewind", icon: "clock", tone: "blue", description: "Browse dated events in internet history." },
  { key: "graveyard", title: "Graveyard", href: "/culture/graveyard", icon: "layers", tone: "green", description: "Find sources editors marked as removed." },
  { key: "contributors", title: "Contributors", href: "/contributors", icon: "account", tone: "amber", description: "Meet the people who improve the directory." },
] as const satisfies ReadonlyArray<{ key: string; title: string; href: string; icon: IconName; tone: string; description: string }>;

const sketches = {
  discover: <><circle cx="103" cy="52" r="47" /><circle cx="103" cy="52" r="31" /><circle cx="103" cy="52" r="14" /><path d="M51 52h104M103 1v102m0-51 30-31" /><circle cx="133" cy="21" r="4" fill="currentColor" /></>,
  library: <><path d="M40 87V25h33l10 12h72v50zM48 79V48h99m-79 9h64M68 68h51" /><path d="M48 25v-9h39l12 12h44" /></>,
  tools: <><rect x="43" y="18" width="108" height="70" rx="9" /><path d="M43 36h108m-87 13 11 10-11 10m23 0h32M54 27h1m8 0h1m8 0h1" /></>,
  archive: <><rect x="40" y="21" width="116" height="17" rx="4" /><path d="M48 38v52h100V38m-100 21h100m-69-10h36m-36 22h36" /><path d="M60 21V10h74v11" /></>,
  ratios: <><path d="M42 88h115m-101 0V58h19v30m13 0V42h19v46m13 0V20h19v68" /><path d="m49 48 49-14 38-21" strokeDasharray="3 5" /></>,
  rewind: <><path d="M50 52h104M65 35v34m35-45v56m35-45v34" /><circle cx="65" cy="52" r="5" fill="currentColor" /><circle cx="100" cy="52" r="8" /><circle cx="135" cy="52" r="5" fill="currentColor" /></>,
  graveyard: <><path d="M51 89V21h62l26 24v44zM113 21v24h26m-68 9h30m-30 12h21m-21 12h34" strokeDasharray="5 4" /><path d="m109 61 15 15m0-15-15 15" /></>,
  contributors: <><path d="m63 45 36 25 36-36M63 45l72-11" /><circle cx="63" cy="45" r="13" /><circle cx="99" cy="70" r="14" /><circle cx="135" cy="34" r="12" /></>,
};

// Grid cells, decorative artwork and layered links adapted from React Bits Magic Bento.
export function HomeModules() {
  return <section aria-labelledby="home-modules" className="space-y-3">
    <h2 id="home-modules" className="home-section-title">Explore NetLore</h2>
    <ul className="magic-bento" role="list">
      {modules.map(({ key, title, href, icon, tone, description }) => <li className="magic-bento__cell" data-module={key} key={key}>
        <Link href={href} prefetch={href === "/library" ? false : undefined} className="magic-bento__card" data-tone={tone}>
          <span className="magic-bento__border" aria-hidden="true" />
          <svg viewBox="0 0 180 100" aria-hidden="true" focusable="false" className="magic-bento__art"
            fill="none" stroke="currentColor" strokeWidth="1.4">{sketches[key]}</svg>
          <span className="magic-bento__icon"><Icon name={icon} size={20} /></span>
          <span className="magic-bento__text">
            <span className="font-display text-subhead font-semibold">{title}</span>
            <span className="block text-meta text-ink-muted">{description}</span>
          </span>
          <Icon name="arrow" size={18} className="magic-bento__arrow" />
        </Link>
      </li>)}
    </ul>
  </section>;
}
