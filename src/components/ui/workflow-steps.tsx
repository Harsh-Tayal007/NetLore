import { Icon } from "./icon";

// The marker, connector and active state are adapted from React Bits Stepper.
export function WorkflowSteps({ labels, current, onSelect }: { labels: readonly string[]; current: number; onSelect?: (step: number) => void }) {
  return <ol className="workflow-steps" aria-label="Workflow steps">
    {labels.map((label, index) => {
      const content = <><span className="workflow-step-marker" aria-hidden="true">
        {index < current ? <Icon name="check" size={15} /> : index + 1}
      </span><span>{label}</span></>;
      return <li key={label} data-status={index < current ? "complete" : index === current ? "active" : "upcoming"}
        aria-current={index === current ? "step" : undefined}>
        {onSelect ? <button className="doc-step-button" type="button" onClick={() => onSelect(index)}>{content}</button> : content}
      </li>;
    })}
  </ol>;
}
