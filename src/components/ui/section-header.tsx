import type { ReactNode } from "react";

export function SectionHeader({ title, id, description, action }: { title: string; id?: string; description?: string; action?: ReactNode }) {
  return <header className="flex flex-wrap items-baseline justify-between gap-2">
    <div className="min-w-0">
      <h2 id={id} className="text-section font-display font-semibold">{title}</h2>
      {description && <p className="text-meta text-ink-muted">{description}</p>}
    </div>
    {action}
  </header>;
}
