"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconButton } from "./button";

export function Rail({ label, children }: { label: string; children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ previous: false, next: false });

  useEffect(() => {
    const rail = viewport.current;
    const row = content.current;
    if (!rail || !row) return;
    const update = () => {
      const previous = Math.abs(rail.scrollLeft) > 2;
      const next = Math.abs(rail.scrollLeft) + rail.clientWidth < rail.scrollWidth - 2;
      setEdges((current) => current.previous === previous && current.next === next ? current : { previous, next });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(rail);
    observer.observe(row);
    rail.addEventListener("scroll", update, { passive: true });
    return () => { observer.disconnect(); rail.removeEventListener("scroll", update); };
  }, []);

  function move(direction: number) {
    const rail = viewport.current;
    if (!rail) return;
    const orientation = getComputedStyle(rail).direction === "rtl" ? -1 : 1;
    rail.scrollBy({ left: direction * orientation * rail.clientWidth * .8 });
  }

  return <nav className="category-rail" aria-label={label}>
    <div className="rail-heading">
      <h2 className="rail-title">{label}</h2>
      {(edges.previous || edges.next) && <div className="flex gap-1">
        <IconButton icon="chevron" label={`Previous ${label.toLowerCase()}`} className="rail-previous" aria-disabled={!edges.previous}
          onClick={() => { if (edges.previous) move(-1); }} />
        <IconButton icon="chevron" label={`Next ${label.toLowerCase()}`} className="rail-next" aria-disabled={!edges.next}
          onClick={() => { if (edges.next) move(1); }} />
      </div>}
    </div>
    <div className="rail-viewport" ref={viewport}>
      <div className="rail-content" ref={content}>{children}</div>
    </div>
  </nav>;
}
