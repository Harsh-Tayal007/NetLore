"use client";

import { Children, useEffect, useRef, type ReactNode } from "react";

/** Fixed reading order. Each card is measured independently as its contents change. */
export function FandomMasonry({ children, compact = false }: { children: ReactNode; compact?: boolean }) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const grid = list.current;
    if (!grid || typeof ResizeObserver === "undefined") return;
    const cards = grid.querySelectorAll<HTMLElement>(":scope > li > div");
    const size = (item: HTMLElement, height: number) =>
      item.parentElement?.style.setProperty("--fandom-rows", String(Math.max(1, Math.ceil(height / 4))));
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        size(entry.target as HTMLElement, entry.borderBoxSize[0]?.blockSize ?? entry.target.getBoundingClientRect().height);
      }
    });
    grid.dataset.measured = "";
    for (const card of cards) {
      size(card, card.getBoundingClientRect().height);
      observer.observe(card, { box: "border-box" });
    }
    return () => { observer.disconnect(); delete grid.dataset.measured; };
  }, [children]);
  return <ul ref={list} className="fandom-masonry" data-compact={compact || undefined} role="list">
    {Children.map(children, (child) => <li><div>{child}</div></li>)}
  </ul>;
}
