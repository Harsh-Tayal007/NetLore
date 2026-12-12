"use client";

import type { ReactNode } from "react";
import BorderGlow from "../../../vendor/react-bits/borderglow";

export function EdgeGlow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <BorderGlow className={`edge-glow ${className}`} backgroundColor="transparent" animated={false}
    colors={["var(--nl-accent)", "var(--nl-glow)", "var(--nl-accent-tint)"]} glowIntensity={0.24}
    fillOpacity={0.07} borderRadius={12}>{children}</BorderGlow>;
}
