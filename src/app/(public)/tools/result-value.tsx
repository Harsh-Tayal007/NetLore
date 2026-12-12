import { CopyButton } from "../../../components/ui/copy-button";

export function ResultValue({ label, value }: { label: string; value: string }) {
  return <div className="border-b border-rule pb-1">
    <dt className="font-semibold">{label}</dt>
    <dd className="flex flex-wrap items-center justify-between gap-x-3">
      <code className="min-w-0 wrap-anywhere text-evidence">{value}</code>
      <CopyButton key={value} value={value} label={label} />
    </dd>
  </div>;
}
