"use server";

import { directorySlug } from "../../../modules/directory/input";
import { networkReport } from "../../../modules/tools/network-report";
import { networkPool, type NetworkToolState } from "./network-runtime";

export async function loadNetworkReport(_previous: NetworkToolState, form: FormData): Promise<NetworkToolState> {
  const pool = networkPool();
  if (!pool) return { state: "disabled" };
  const slug = directorySlug.safeParse(form.get("slug"));
  if (!slug.success) return { state: "invalid" };
  try {
    const { rows: [row] } = await pool.query<{ enabled: boolean; report: unknown }>(
      "SELECT public.network_tools_ready() AS enabled, public.read_network_inspection($1) AS report", [slug.data],
    );
    if (!row?.enabled) return { state: "disabled" };
    const report = networkReport.safeParse(row.report);
    return report.success ? { state: "ready", report: report.data } : { state: "missing" };
  } catch {
    return { state: "disabled" };
  }
}
