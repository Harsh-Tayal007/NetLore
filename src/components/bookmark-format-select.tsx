import { formats, transferFormat, type TransferFormat } from "../modules/library/transfer-data";
import { Field } from "./ui/field";

export function BookmarkFormatSelect({ label, value, onChange }: {
  label: string; value: TransferFormat; onChange: (format: TransferFormat) => void;
}) {
  return <Field label={label}>
    <select className="input" value={value}
      onChange={(event) => onChange(transferFormat.parse(event.currentTarget.value))}>
      {transferFormat.options.map((format) => <option value={format} key={format}>{formats[format]}</option>)}
    </select>
  </Field>;
}
