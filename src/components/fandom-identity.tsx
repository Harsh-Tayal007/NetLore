import type { ReactNode } from "react";
import { bannerPaths, communityIcons, fandomAccentStyle, resolveFandomAppearance, type FandomAppearance } from "../modules/fandoms/appearance";
import { BorderBeam } from "./ui/border-beam";
import { DotPattern } from "./ui/dot-pattern";
import { Icon, type IconName } from "./ui/icon";
import { PageHeader } from "./ui/page-header";
import { SpotlightCard } from "./ui/spotlight-card";

const icons: Record<string, IconName> = {
  anime: "play", manga: "docs", manhwa: "docs", gaming: "tools", games: "tools", music: "activity",
  movies: "play", television: "play", technology: "code", sports: "flag",
};
const fallbacks: IconName[] = ["globe", "chat", "layers", "grid", "flag"];

export function fandomIcon(category: string): IconName {
  return Object.hasOwn(icons, category) ? icons[category] : fallbacks[[...category].reduce((sum, key) => sum + key.charCodeAt(0), 0) % fallbacks.length];
}

const artwork = {
  orbit: <><ellipse cx="118" cy="62" rx="88" ry="33" transform="rotate(-17 118 62)" /><ellipse cx="118" cy="62" rx="68" ry="23" transform="rotate(18 118 62)" /><circle cx="184" cy="33" r="6" /><circle cx="64" cy="82" r="5" /></>,
  signal: <><path d="M0 76h38l18-28 21 52 31-73 17 39 21-17 17 27h77" /><path d="M0 94h56m92 0h92M24 28h55m100 0h32" strokeDasharray="4 5" /><circle cx="108" cy="27" r="5" /></>,
  atlas: <><path d="M0 76 44 30l36 20 31-26 38 54 32-33 59 22M0 105l59-36 38 30 56-25 41 32 46-17" /><path d="M44 30 59 69m21-19 17 49m14-75 42 50m28-29 13 61" strokeDasharray="4 5" /><circle cx="44" cy="30" r="4" /><circle cx="153" cy="74" r="5" /></>,
};

export function FandomEmblem({ icon, category }: { icon: string; category: string }) {
  if (icon.startsWith("text:")) return <span className="font-semibold">{icon.slice(5)}</span>;
  if (Object.hasOwn(communityIcons, icon)) {
    const [, path] = communityIcons[icon as keyof typeof communityIcons];
    return <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d={path} /></svg>;
  }
  return <Icon name={icon === "auto" ? fandomIcon(category) : icon as IconName} size={32} />;
}

export function FandomArtwork({ seed, category, appearance, beam = false }: {
  seed: string; category: string; appearance?: FandomAppearance; beam?: boolean;
}) {
  const { accent, banner, icon, pattern } = resolveFandomAppearance(seed, appearance);
  return <div className="fandom-artwork" data-accent={accent} data-banner={banner} data-pattern={pattern} style={fandomAccentStyle(accent)} aria-hidden="true">
    {pattern === "dots" && <DotPattern />}
    <svg className="fandom-illustration" viewBox="0 0 240 126" fill="none" stroke="currentColor" aria-hidden="true">
      {banner in artwork ? artwork[banner as keyof typeof artwork] : <path d={bannerPaths[banner as keyof typeof bannerPaths]} />}
    </svg>
    <span className="fandom-emblem"><FandomEmblem icon={icon} category={category} /></span>
    {beam && <BorderBeam />}
  </div>;
}

export function FandomIdentity({ title, description, category, seed, appearance, label, actions, info, children }: {
  title: string; description: string; category: string; seed?: string; appearance?: FandomAppearance; label?: string;
  actions?: ReactNode; info?: ReactNode; children?: ReactNode;
}) {
  const accent = resolveFandomAppearance(seed ?? category, appearance).accent;
  return <SpotlightCard as="section" className="fandom-identity" data-accent={accent} style={fandomAccentStyle(accent)}>
    <FandomArtwork seed={seed ?? category} category={category} appearance={appearance} beam />
    <div className="fandom-identity-content space-y-3">
      {label && <p className="text-meta text-ink-muted">{label}</p>}
      <PageHeader title={title} description={description} actions={actions} info={info} />
      {children}
    </div>
  </SpotlightCard>;
}
