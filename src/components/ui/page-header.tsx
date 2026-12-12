import type { ReactNode } from "react";

export function PageHeader({ title, description, actions, info, editorial = false }: {
  title: string; description?: string; actions?: ReactNode; info?: ReactNode; editorial?: boolean;
}) {
  return <header className="page-header">
    <div className="min-w-0 space-y-1">
      <div className="flex items-center gap-2">
        <h1 className={`min-w-0 wrap-anywhere ${editorial ? "editorial-heading" : "display-heading font-display font-semibold"}`}>{title}</h1>
        {info}
      </div>
      {description && <p className="page-header-description text-ink-muted">{description}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </header>;
}
