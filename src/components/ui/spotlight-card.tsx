"use client";

import type { ComponentPropsWithoutRef, PointerEvent } from "react";
import { Card } from "./card";
import { EdgeGlow } from "./edge-glow";

// Adapted from React Bits Spotlight Card. See docs/licenses/react-bits-LICENSE.md.
function moveSpotlight(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== "mouse" || document.documentElement.dataset.glass === "off"
    || window.matchMedia("(prefers-reduced-transparency: reduce)").matches
    || !window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)").matches) {
    return;
  }

  const card = event.currentTarget;
  const bounds = card.getBoundingClientRect();
  card.style.setProperty("--spotlight-x", `${event.clientX - bounds.left}px`);
  card.style.setProperty("--spotlight-y", `${event.clientY - bounds.top}px`);
}

export function SpotlightCard({ className = "", children, ...props }: Omit<ComponentPropsWithoutRef<typeof Card>, "onPointerMove">) {
  return <EdgeGlow><Card {...props} className={`spotlight-card ${className}`} onPointerMove={moveSpotlight}>
    <span className="spotlight-card__light" aria-hidden="true" />
    {children}
  </Card></EdgeGlow>;
}
