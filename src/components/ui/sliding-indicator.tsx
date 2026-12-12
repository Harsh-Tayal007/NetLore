"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function SlidingNav({ label, active, className, children }: {
  label: string; active: string; className: string; children: ReactNode;
}) {
  const track = useRef<HTMLElement>(null);
  useEffect(() => {
    const rail = track.current;
    const item = rail?.querySelector<HTMLElement>("[data-sliding-active]");
    if (!rail || !item) {
      if (rail) delete rail.dataset.slidingReady;
      return;
    }
    const measure = () => {
      const frame = rail.getBoundingClientRect();
      const target = item.getBoundingClientRect();
      if (!target.width) return;
      rail.style.setProperty("--slide-start", `${target.left - frame.left - rail.clientLeft + rail.scrollLeft}px`);
      rail.style.setProperty("--slide-width", `${target.width}px`);
      rail.dataset.slidingReady = "true";
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    for (const child of rail.children) if (child !== rail.firstElementChild) observer.observe(child);
    return () => observer.disconnect();
  }, [active]);

  return <nav ref={track} className={`sliding-nav ${className}`} aria-label={label}>
    <span className="sliding-indicator" aria-hidden="true" />
    {children}
  </nav>;
}
