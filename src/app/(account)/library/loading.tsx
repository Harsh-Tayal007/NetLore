import { PageHeader } from "../../../components/ui/page-header";
import { Skeleton } from "../../../components/ui/skeleton";

export default function LoadingLibrary() {
  return <section className="space-y-4">
    <PageHeader title="Library" />
    <p role="status" className="text-ink-muted">Loading bookmarks…</p>
    <ul aria-hidden="true" className="divide-y divide-rule border-y border-rule">
      {[0, 1, 2].map((row) => <li key={row} className="library-loading-row flex min-h-16 items-start gap-2 py-3">
        <Skeleton className="size-8 shrink-0" />
        <span className="min-w-0 flex-1 space-y-2 pt-1">
          <Skeleton className="block h-3 w-3/5" />
          <Skeleton className="block h-2 w-2/5" />
        </span>
      </li>)}
    </ul>
  </section>;
}
