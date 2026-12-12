import type { ComponentPropsWithoutRef } from "react";

export function Card({ as: Element = "div", variant = "surface", className = "", ...props }:
  ComponentPropsWithoutRef<"section"> & {
    as?: "div" | "article" | "section";
    variant?: "surface" | "subtle" | "raised" | "editorial" | "interactive";
  }) {
  return <Element className={`card ${className}`} data-variant={variant} {...props} />;
}
