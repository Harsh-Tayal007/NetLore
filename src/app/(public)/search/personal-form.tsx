"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SearchResults } from "../../../components/search-results";
import { Card } from "../../../components/ui/card";
import type { personalOptions } from "../../../modules/search/personal";
import { searchMyWorkspace } from "../../search-actions";

export function PersonalSearchForm({ options }: { options: Awaited<ReturnType<typeof personalOptions>> }) {
  const [result,submit,pending] = useActionState(searchMyWorkspace,{});
  return <div className="space-y-4">
    <form action={submit} className="archive-filterbar glass-filterbar" role="search" aria-label="Personal search">
      <label>Search terms<input type="search" className="input" name="q" maxLength={120} required autoComplete="off" /></label>
      <label>Scope<select className="input" name="scope">
        <option value="all">All available results</option><option value="library">My Library</option><option value="mutuals">My Mutuals</option>
      </select></label>
      <label>Library collection<select className="input" name="collection"><option value="">All collections</option>
        {options.collections.map(({ id,title }) => <option key={id} value={id}>{title}</option>)}
      </select></label>
      <label>Mutual circle<select className="input" name="circle"><option value="">All circles</option>
        {options.circles.map(({ id,title }) => <option key={id} value={id}>{title}</option>)}
      </select></label>
      <button className="button button--primary" disabled={pending}>{pending ? "Searching…" : "Search workspace"}</button>
    </form>
    <div role="status" aria-live="polite">{result.error ?? (result.personal
      ? `${result.personal.library.length + result.personal.mutuals.length + result.personal.related.length} private results shown.` : "")}</div>
    {result.personal && <>
      <Card variant="raised" className="space-y-3">
        <h2 className="text-section font-semibold">Private results</h2>
        {([{ label:"My Library",rows:result.personal.library },{ label:"My Mutuals", rows:result.personal.mutuals },
          { label:"Circles and reminders",rows:result.personal.related }]).map(({ label,rows }) =>
          rows.length>0 && <section key={label} aria-label={label} className="space-y-1">
            <h3 className="font-semibold">{label}</h3>
            <ul className="record-list">{rows.map(({ id,title,detail,href }) => <li className="record-row" key={id}>
              <Link className="record-title-link" href={href} prefetch={false}>{title}</Link><small>{detail}</small>
            </li>)}</ul>
          </section>)}
        {result.personal.limited && <p>Refine the search to see more matching private records.</p>}
      </Card>
      {result.public && <Card className="space-y-3"><h2 className="text-section font-semibold">Published results</h2><SearchResults rows={result.public} /></Card>}
    </>}
  </div>;
}
