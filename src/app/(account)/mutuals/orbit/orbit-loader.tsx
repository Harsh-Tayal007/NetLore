"use client";
import dynamic from "next/dynamic";
import type { OrbitGraph } from "../../../../modules/mutuals/orbit";

const OrbitWorkspace = dynamic(() => import("./orbit-workspace"), { ssr: false, loading: () => <p role="status">Loading My Orbit…</p> });
export function OrbitLoader({ data, focus }: { data: OrbitGraph; focus?: string }) {
  return <OrbitWorkspace data={data} focus={focus} />;
}
