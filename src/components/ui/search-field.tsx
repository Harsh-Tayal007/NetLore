"use client";

import { useId, type ComponentProps } from "react";
import { Icon } from "./icon";

export function SearchField({ label, invalidMessage, id, ...input }: Omit<ComponentProps<"input">, "type"> & {
  label: string; invalidMessage?: string;
}) {
  const generated = useId();
  const fieldId = id ?? generated;
  const errorId = fieldId + "-error";
  return <div className="search-field">
    <label htmlFor={fieldId} className="search-field-label">{label}</label>
    <div className="search-field-input">
      <Icon name="search" size={17} />
      <input {...input} id={fieldId} type="search" className="input"
        aria-invalid={invalidMessage ? true : input["aria-invalid"]}
        aria-describedby={invalidMessage ? errorId : input["aria-describedby"]} />
    </div>
    {invalidMessage && <p id={errorId} className="text-meta text-bad">{invalidMessage}</p>}
  </div>;
}
