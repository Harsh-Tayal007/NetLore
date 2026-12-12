import type { ReactNode } from "react";
import { Brand } from "../brand";
import { PageHeader } from "./page-header";

export function PageMessage({ title, description, action }: { title: string; description: string; action: ReactNode }) {
  return <section className="max-w-reading space-y-4">
    <Brand compact />
    <PageHeader title={title} description={description} />
    {action}
  </section>;
}
