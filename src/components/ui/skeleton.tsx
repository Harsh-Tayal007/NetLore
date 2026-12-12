import type { ComponentProps } from "react";

// Adapted from shadcn/ui Skeleton. See docs/licenses/shadcn-LICENSE.md.
export function Skeleton({ className = "", ...props }: ComponentProps<"span">) {
  return <span {...props} data-slot="skeleton" className={`skeleton ${className}`} aria-hidden="true" />;
}
