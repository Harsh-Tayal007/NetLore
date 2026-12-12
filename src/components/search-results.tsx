import Link from "next/link";
import { reportTargets } from "../modules/moderation/input";
import type { PublicSearchResult } from "../modules/search/public";
import { Icon, type IconName } from "./ui/icon";

export const publicSearchTargets = { ...reportTargets, lost: { label: "Lost & Found", publicPath: "/lost-and-found/" } } as const;
const icons: Record<PublicSearchResult["kind"],IconName> = {
  resource:"globe", archive:"archive", fandom:"chat", creator:"account", pack:"layers", lost:"search",
};
export function SearchResults({ rows }: { rows: PublicSearchResult[] }) {
  if (!rows.length) return <p>No published records match.</p>;
  return <div className="space-y-4">
    {[...new Set(rows.map(({ kind }) => kind))].map((kind) => {
      const records = rows.filter((row) => row.kind===kind);
      return records.length>0 && <section key={kind} className="space-y-2" aria-label={publicSearchTargets[kind].label}>
        <h3 className="font-semibold flex items-center gap-2"><Icon name={icons[kind]} size={16} />{publicSearchTargets[kind].label} · {records.length}</h3>
        <ul className="record-list">{records.map((row) => <li className="space-y-1 py-2" key={row.slug}>
          <Link href={publicSearchTargets[kind].publicPath+row.slug} className="record-title-link font-medium">{row.title}</Link>
          <p className="text-meta text-ink-muted">{row.source}{row.source && row.tags.length ? " · " : ""}{row.tags.slice(0,4).join(" · ")}</p>
          {row.fandoms[0] && kind!=="fandom" && <Link className="text-link text-meta underline" href={"/fandoms/"+row.fandoms[0]}>{row.fandoms[0]}</Link>}
          <p>{row.description}</p>
        </li>)}</ul>
      </section>;
    })}
  </div>;
}
