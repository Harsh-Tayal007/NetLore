import Link from "next/link";
import type { BulkModule } from "../../../modules/fandoms/bulk-content";

export function BatchReviewLink({ module }: { module: BulkModule }) {
  return <Link className="button" href={`/admin/content?view=review&module=${module}`}>Review in Content Studio</Link>;
}
