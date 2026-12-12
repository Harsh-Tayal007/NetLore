import "server-only";
import { cache } from "react";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";
import { networkToolsConfigured, networkToolsReady } from "../../../modules/tools/network-readiness";
import type { NetworkReport } from "../../../modules/tools/network-report";

export type NetworkToolState = { state: "idle" | "disabled" | "invalid" | "missing" }
  | { state: "ready"; report: NetworkReport };

export const networkPool = () => networkToolsConfigured()
  ? getAuthRuntime()?.pool : undefined;

export const networkToolsAvailable = cache(async () => {
  const pool = networkPool();
  if (!pool) return false;
  return networkToolsReady(pool).catch(() => false);
});
