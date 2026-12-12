import { Skeleton } from "../../../components/ui/skeleton";

export default function LoadingFandoms() {
  return <div className="fandom-workspace space-y-5" role="status">
    <span className="sr-only">Loading fandoms</span>
    <Skeleton className="block h-32 w-full" />
    <div className="fandom-masonry" aria-hidden="true">
      {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="block h-56 w-full" />)}
    </div>
  </div>;
}
