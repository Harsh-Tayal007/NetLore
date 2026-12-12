import type { ReactNode } from "react";
import { PageHeader } from "./page-header";

export function PageHero({ title, description, info, actions, aside }: {
  title: string; description: string; info?: ReactNode; actions?: ReactNode; aside?: ReactNode;
}) {
  return <section className="glass page-hero">
    <PageHeader title={title} description={description} info={info} />
    {actions && <div className="page-hero-actions">{actions}</div>}
    {aside && <div className="page-hero-aside">{aside}</div>}
  </section>;
}
