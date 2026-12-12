import type { ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { SearchField } from "../../components/ui/search-field";

export function PublicSearchForm({ path = "/discover", query, invalidQuery, label = "Published resources", controls, className = "max-w-reading space-y-1" }: {
  path?: string; query?: string; invalidQuery?: boolean; label?: string; controls?: ReactNode; className?: string;
}) {
  return <form action={path} role="search" aria-label={label} className={className}>
    <div className="public-search-line">
      <SearchField name="q" label={`Search ${label.toLowerCase()}`} maxLength={120} defaultValue={query}
        invalidMessage={invalidQuery ? "Enter up to 120 characters." : undefined} />
      <Button kind="primary" type="submit">Search</Button>
    </div>
    {controls}
  </form>;
}
