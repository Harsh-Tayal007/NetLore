"use client";

import { Background, Controls, MiniMap } from "@xyflow/react";

export function GraphCanvasTools({ minimap = true, minimapClass = "orbit-minimap" }: { minimap?: boolean; minimapClass?: string }) {
  return <>
    <Background />
    <Controls showInteractive={false} />
    {minimap && <MiniMap pannable zoomable className={minimapClass} />}
  </>;
}
