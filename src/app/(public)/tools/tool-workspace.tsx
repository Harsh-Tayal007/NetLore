import type { ReactNode } from "react";
import { Card } from "../../../components/ui/card";
import { Icon } from "../../../components/ui/icon";
import { SectionHeader } from "../../../components/ui/section-header";

export function ToolWorkspace({ form, children }: { form: ReactNode; children: ReactNode }) {
  return <div className="tool-workspace">
    <Card className="utility-input min-w-0 space-y-3">
      <SectionHeader title="Input" action={<Icon name="settings" size={19} />} />
      {form}
    </Card>
    <Card variant="subtle" className="utility-results min-w-0 space-y-3">
      <SectionHeader title="Results" action={<Icon name="activity" size={19} />} />
      {children}
    </Card>
  </div>;
}
