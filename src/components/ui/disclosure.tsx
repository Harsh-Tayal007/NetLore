import type { ReactNode } from "react";
import { Icon } from "./icon";

export function Disclosure({ label, children, open }: { label: string; children: ReactNode; open?: boolean }) {
  return <details className="disclosure" open={open}>
    <summary><span>{label}</span><Icon name="chevron" size={14} /></summary>
    <div className="disclosure-body">{children}</div>
  </details>;
}
