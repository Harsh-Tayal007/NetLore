import Link from "next/link";
import type { ReactNode } from "react";

export function CollectionPreview({ children, label, items }: {
  children: ReactNode; label: string; items: readonly { label: string; href: string }[];
}) {
  return <div className="collection-preview">
    {children}
    {items.length > 0 && <ul className="collection-preview-list" role="list" aria-label={`Preview of ${label}`}>
      {items.slice(0, 3).map(({ label, href }, index) => <li key={index}>
        <Link href={href} prefetch={false} title={label}>{label}</Link>
      </li>)}
    </ul>}
  </div>;
}
