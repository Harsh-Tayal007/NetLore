import { Icon, type IconName } from "../../../components/ui/icon";

const knownHosts = [
  { domains: ["x.com", "twitter.com"], glyph: "activity", tone: "blue" },
  { domains: ["github.com", "github.io"], glyph: "code", tone: "violet" },
  { domains: ["reddit.com", "redd.it"], glyph: "chat", tone: "amber" },
  { domains: ["youtube.com", "youtu.be"], glyph: "play", tone: "amber" },
] as const satisfies { domains: readonly string[]; glyph: IconName; tone: string }[];

export function BookmarkIdentity({ host }: { host: string }) {
  const known = knownHosts.find(({ domains }) => domains.some((domain) => host === domain || host.endsWith(`.${domain}`)));
  const initials = (host.replace(/^www\./, "").match(/[\p{L}\p{N}]/gu) ?? ["?"]).slice(0, 2).join("").toUpperCase();
  return <span className="bookmark-identity" data-tone={known?.tone ?? "blue"} aria-hidden="true">
    {known ? <Icon name={known.glyph} size={17} /> : initials}
  </span>;
}
