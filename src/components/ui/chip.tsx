import Link from "next/link";
import type { ComponentProps } from "react";

export function ChipLink({ className = "", ...props }: ComponentProps<typeof Link>) {
  return <Link className={`chip ${className}`} {...props} />;
}
