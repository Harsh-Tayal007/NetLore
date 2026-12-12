const statuses = {
  unknown: { label: "Unknown", shape: "h-2.5 rounded-full border-2" },
  available: { label: "Available", shape: "h-2.5 rounded-full bg-current" },
  review: { label: "Needs review", shape: "h-2.5 rotate-45 border-2" },
  unavailable: { label: "Unavailable", shape: "h-0.5 bg-current" },
} as const;

export function StatusMark({ status, label }: { status: keyof typeof statuses; label?: string }) {
  const mark = statuses[status];

  return (
    <span className="status-badge" data-status={status}>
      <span aria-hidden="true" className={`status-glyph inline-block w-2.5 shrink-0 ${mark.shape}`} />
      {label ?? mark.label}
    </span>
  );
}
