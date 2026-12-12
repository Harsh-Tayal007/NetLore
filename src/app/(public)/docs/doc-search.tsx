"use client";

import Link from "next/link";
import { useState } from "react";
import { searchDocs } from "../../../content/docs/search";
import { EmptyState } from "../../../components/ui/empty-state";
import { Field } from "../../../components/ui/field";
import { Icon } from "../../../components/ui/icon";

export function DocSearch() {
  const [query, setQuery] = useState("");
  const results = searchDocs(query);
  const searching = query.trim().length > 0;
  return <div className="space-y-3">
    <div role="search" aria-label="Documentation">
      <Field label="Search documentation">
        <span className="doc-search-input">
          <Icon name="search" />
          <input className="input text-base" type="search" value={query} maxLength={120}
            onChange={(event) => setQuery(event.currentTarget.value)} placeholder="Try collections or review" />
        </span>
      </Field>
    </div>
    <p className="sr-only" role="status">{searching && `${results.length} matching ${results.length === 1 ? "section" : "sections"}.`}</p>
    {searching && (results.length ? <ul className="divide-y divide-rule">
      {results.map(({ href, title, module, summary }) => <li key={href}>
        <Link className="doc-search-result" href={href} scroll={false}>
          <span className="font-medium text-link">{title}</span>
          <span className="text-evidence text-ink-muted">{module}</span>
          <span className="basis-full text-meta text-ink-muted">{summary}</span>
        </Link>
      </li>)}
    </ul> : <EmptyState message="No sections match. Try a shorter word or a different term." />)}
  </div>;
}
