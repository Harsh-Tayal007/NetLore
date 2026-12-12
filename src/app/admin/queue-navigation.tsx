import Link from "next/link";

export function QueueNavigation({ path, states, selection, next }: { path: string; states: readonly string[]; selection: string; next?: string }) {
  return <nav aria-label={next ? "Queue pagination" : "Queue filters"} className="flex flex-wrap gap-2">
    {next ? <Link className="button" href={`${path}?state=${selection}&after=${next}`}>Next page</Link> : states.map((state) =>
      <Link key={state} aria-current={state === selection ? "page" : undefined} className="staff-filter-link capitalize"
        href={`${path}?state=${state}`}>{state}</Link>)}
  </nav>;
}
