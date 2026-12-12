"use client";

import { useState } from "react";
import { WorkflowSteps } from "../../../components/ui/workflow-steps";

export function DocWorkflow({ items, title = "Workflow" }: { items: readonly { title: string; detail: string }[]; title?: string }) {
  const [step, setStep] = useState(0);
  if (!items.length) return null;
  return <div className="doc-workflow-interactive space-y-3">
    <h3 className="font-semibold">{title}</h3>
    <WorkflowSteps labels={items.map((item) => item.title)} current={step} onSelect={setStep} />
    <p className="doc-step-detail" aria-live="polite" aria-atomic="true"><strong>{items[step].title}</strong> {items[step].detail}</p>
    <noscript><ol start={2} className="list-decimal pl-5">{items.slice(1).map((item) => <li key={item.title}>{item.title}. {item.detail}</li>)}</ol></noscript>
  </div>;
}
