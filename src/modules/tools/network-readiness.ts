import type { Pool } from "pg";

export function networkToolsConfigured() {
  return process.env.NETLORE_NETWORK_TOOLS_ENABLED === "1";
}

export async function networkToolsReady(pool: Pool) {
  const result = await pool.query<{ ready: boolean }>("SELECT public.network_tools_ready() AS ready");
  return result.rows[0]?.ready === true;
}
