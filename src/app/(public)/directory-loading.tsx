import { Card } from "../../components/ui/card";
import { Skeleton } from "../../components/ui/skeleton";

export function DirectoryLoading() {
  return <section className="space-y-6">
    <h1 className="font-display text-page font-semibold">Discover</h1>
    <p role="status" className="text-ink-muted">Loading published resources…</p>
    <ul className="directory-results" data-view="grid" aria-hidden="true">
      {[0, 1, 2].map((index) => <li key={index}>
        <Card className="grid gap-3"><Skeleton className="block h-6 w-3/5" /><Skeleton className="block h-4 w-4/5" /></Card>
      </li>)}
    </ul>
  </section>;
}
