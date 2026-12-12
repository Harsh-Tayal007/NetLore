"use client";

import { useRef } from "react";
import { clampRailWidth, maximumRailWidth, minimumRailWidth } from "./sidebar-preferences";

export function RailSeparator({ controls, width, onResize, onCommit }: {
  controls: string; width: number; onResize: (width: number) => void; onCommit: (width: number) => void;
}) {
  const drag = useRef<{ origin: number; width: number; current: number }>(null);
  return <div className="library-rail-separator" role="separator" tabIndex={0} aria-label="Resize collections sidebar"
    aria-orientation="vertical" aria-controls={controls} aria-valuemin={minimumRailWidth} aria-valuemax={maximumRailWidth}
    aria-valuenow={width} aria-valuetext={`${width} pixels`}
    onPointerDown={(event) => {
      if (!event.isPrimary || event.button !== 0) return;
      event.currentTarget.focus();
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { origin: event.clientX, width, current: width };
    }}
    onPointerMove={(event) => {
      if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
      drag.current.current = clampRailWidth(drag.current.width + event.clientX - drag.current.origin);
      onResize(drag.current.current);
    }}
    onLostPointerCapture={() => {
      if (!drag.current) return;
      onCommit(drag.current.current);
      drag.current = null;
    }}
    onKeyDown={(event) => {
      const step = event.shiftKey ? 32 : 12;
      const next = event.key === "ArrowLeft" ? width - step : event.key === "ArrowRight" ? width + step
        : event.key === "Home" ? minimumRailWidth : event.key === "End" ? maximumRailWidth : null;
      if (next === null) return;
      event.preventDefault();
      onCommit(clampRailWidth(next));
    }} />;
}
