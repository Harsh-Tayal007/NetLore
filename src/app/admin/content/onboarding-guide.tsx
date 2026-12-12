"use client";

import { useState } from "react";
import Link from "next/link";
import { EditorialStepper, Step } from "../content-onboarding/editorial-stepper";

type OnboardingStage = {
  title: string; detail: string; href: string; action: string; complete: boolean;
  breakdown?: { label: string; count: number }[];
};

export function OnboardingGuide({ stages, next }: { stages: OnboardingStage[]; next: number }) {
  const [inspection, inspect] = useState<{ stage: number; next: number } | null>(null);
  const current = inspection?.next === next && stages[inspection.stage]?.complete ? inspection.stage : next;
  return <section className="studio-onboarding" aria-labelledby="studio-onboarding-title">
    <h2 className="text-subhead font-semibold" id="studio-onboarding-title">Initial content onboarding</h2>
    <EditorialStepper step={current + 1} orientation="vertical" showFooter={false}
      canNavigateToStep={(step) => step === next + 1 || !!stages[step - 1]?.complete}
      onStepChange={(step) => inspect(step === next + 1 ? null : { stage: step - 1, next })}>
      {stages.map(({ title, detail, href, action, complete, breakdown }, index) =>
        <Step title={title} key={title} completed={complete}>
          <div className="studio-onboarding-stage">
            <p className="text-meta text-ink-muted">{index === next ? "Current stage" : "Completed stage"}</p>
            <h3 className="text-subhead font-semibold">{title}</h3>
            <p>{detail}</p>
            {!!breakdown?.length && <dl className="studio-stage-counts">
              {breakdown.map(({ label, count }) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
            </dl>}
            <div><Link className="button button--primary studio-stage-action" href={href}>{action}</Link></div>
          </div>
        </Step>)}
    </EditorialStepper>
  </section>;
}
