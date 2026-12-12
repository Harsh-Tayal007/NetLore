"use client";

import { useContext, useEffect, useId, useRef, useState, type CSSProperties, type ComponentProps, type ReactNode } from "react";
import { ThemeAppearanceContext } from "../../../components/theme-toggle";
import Stepper, { Step } from "../../../components/vendor/react-bits-stepper";

export { Step } from "../../../components/vendor/react-bits-stepper";

export function EditorialStepper({ style, ...props }: ComponentProps<typeof Stepper>) {
  const appearance = useContext(ThemeAppearanceContext);
  return <Stepper width="100%" radius={24} indicator="numbers" transition="slide"
    theme={appearance?.dark === false ? "light" : "dark"}
    style={{
      "--stepper-solid": "var(--nl-accent)", "--stepper-solid-ink": "var(--nl-on-accent)",
      "--stepper-ink": "var(--nl-ink)", "--stepper-muted": "var(--nl-ink-muted)", ...style,
    } as CSSProperties} {...props} />;
}

export function DraftSteps({ stages, submitLabel = "Save draft", disabled = false, frame = true }: {
  stages: { title: string; content: ReactNode; valid?: boolean }[]; submitLabel?: string; disabled?: boolean; frame?: boolean;
}) {
  const [step, setStep] = useState(1);
  const id = useId();
  const anchor = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const form = anchor.current?.form;
    const guard = (event: Event) => { if (step !== stages.length || disabled) event.preventDefault(); };
    form?.addEventListener("submit", guard, true);
    return () => form?.removeEventListener("submit", guard, true);
  }, [disabled, stages.length, step]);
  return <>
    <input ref={anchor} type="hidden" />
    <EditorialStepper step={step} onStepChange={setStep} orientation="horizontal" frame={frame} linear disableStepIndicators completeButtonText={submitLabel}
      persistentContent={stages.map(({ title, content }, index) => <fieldset key={title} id={id + "-" + (index + 1)} data-draft-step={index + 1}
        hidden={step !== index + 1} inert={step !== index + 1} className={step === index + 1 ? "min-w-0 space-y-3" : "hidden"}>
        <legend className="sr-only">{title}</legend>{content}
      </fieldset>)}
      backButtonProps={{ disabled }} nextButtonProps={{ disabled: disabled || stages[step - 1]?.valid === false, onClick: (event) => {
        const form = event.currentTarget.form;
        if (!form) return;
        event.preventDefault();
        const fieldset = document.getElementById(id + "-" + step);
        for (const field of fieldset?.querySelectorAll("input,textarea,select") ?? []) {
          if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)
            && !field.reportValidity()) return;
        }
        if (step < stages.length) setStep(step + 1);
        else {
          for (const field of Array.from(form.elements)) {
            if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)
              && !field.checkValidity()) {
              const stage = field.closest("[data-draft-step]")?.getAttribute("data-draft-step");
              if (stage) setStep(Number(stage));
              return;
            }
          }
          form.requestSubmit();
        }
      } }}>
      {stages.map(({ title }) => <Step key={title} title={title}><h3 className="font-semibold">{title}</h3></Step>)}
    </EditorialStepper>
  </>;
}

export function PublicationNote({ required = false, value, onChange }: {
  required?: boolean; value?: string; onChange?: (value: string) => void;
}) {
  const field = <label className="block">{required ? "Review reason" : <span className="sr-only">Editorial note</span>}
    <textarea name="reason" className="input" rows={2} maxLength={500} required={required} value={value}
      onChange={onChange ? (event) => onChange(event.currentTarget.value) : undefined} />
  </label>;
  return required ? field : <details><summary className="text-meta cursor-pointer">Add an editorial note (optional)</summary>{field}</details>;
}

export function PublicationSteps({ description, submitLabel, confirmation = "Confirm publication", reasonRequired = false, pending = false, frame }: {
  description: ReactNode; submitLabel: string; confirmation?: string; reasonRequired?: boolean; pending?: boolean; frame?: boolean;
}) {
  return <DraftSteps disabled={pending} frame={frame} submitLabel={pending ? "Submitting…" : submitLabel} stages={[
    { title: "Confirm decision", content: <>
      <p>{description}</p>
      <label className="flex items-center gap-2"><input type="checkbox" name="confirm" value="yes" required />{confirmation}</label>
      <PublicationNote required={reasonRequired} />
    </> },
  ]} />;
}
