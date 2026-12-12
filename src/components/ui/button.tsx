import type { ComponentProps } from "react";
import { Icon, type IconName } from "./icon";

export function Button({ kind = "default", size = "normal", type = "button", className = "", ...props }:
  ComponentProps<"button"> & { kind?: "default" | "primary" | "secondary" | "outline" | "ghost" | "danger"; size?: "normal" | "compact" }) {
  return <button type={type} className={`button ${kind === "default" ? "" : `button--${kind}`} ${size === "compact" ? "button--compact" : ""} ${className}`} {...props} />;
}

export function IconButton({ icon, label, className = "", ...props }:
  Omit<ComponentProps<"button">, "children" | "aria-label"> & { icon: IconName; label: string }) {
  return <button type="button" aria-label={label} title={label} className={`icon-button ${className}`} {...props}><Icon name={icon} /></button>;
}
