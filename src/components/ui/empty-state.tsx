import type { ReactNode } from "react";
import { Card } from "./card";

export function EmptyState({ message, children }: { message: string; children?: ReactNode }) {
  return <Card variant="subtle" className="space-y-3">
    <p className="text-ink-muted">{message}</p>
    {children}
  </Card>;
}
