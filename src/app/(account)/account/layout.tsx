import type { ReactNode } from "react";
import { AccountNavigation } from "./navigation";

export default function AccountWorkspace({ children }: { children: ReactNode }) {
  return <div className="account-workspace">
    <AccountNavigation />
    <div className="account-workspace-body space-y-4">{children}</div>
  </div>;
}
