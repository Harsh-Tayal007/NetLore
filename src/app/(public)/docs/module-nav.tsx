import Link from "next/link";
import { docFor, docGroups, type DocSlug } from "../../../content/docs";
import { Icon, type IconName } from "../../../components/ui/icon";

export const moduleIcons: Record<DocSlug, IconName> = {
  discover: "discover", archive: "docs", fandoms: "chat", creators: "account", library: "library", mutuals: "account", tools: "tools", contributors: "account",
  account: "account", staff: "flag", platform: "docs", "starter-packs": "layers",
};

export function ModuleNav({ current }: { current: DocSlug }) {
  return <nav aria-label="Documentation modules" className="space-y-3">
    <Link className="doc-module-link" href="/docs"><Icon name="docs" size={16} />All documentation</Link>
    {docGroups.map(({ title, modules }) => <div key={title}>
      <p className="doc-nav-label">{title}</p>
      <ul>
        {modules.map((slug) => <li key={slug}>
          <Link href={`/docs/${slug}`} aria-current={slug === current ? "page" : undefined} className="doc-module-link">
            <Icon name={moduleIcons[slug]} size={16} />{docFor(slug)?.title}
          </Link>
        </li>)}
      </ul>
    </div>)}
  </nav>;
}
