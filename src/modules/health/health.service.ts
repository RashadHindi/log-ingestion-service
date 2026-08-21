import { pool } from "../../db/pool.js";

export async function isServiceReady(): Promise<boolean> {
  const result = await pool.query<{
    logs_table: string | null;
    rollups_table: string | null;
    queue_table: string | null;
  }>(`
    SELECT
      to_regclass('public.logs') AS logs_table,
      to_regclass('public.log_minute_rollups') AS rollups_table,
      to_regclass('public.log_rollup_queue') AS queue_table
  `);

  const row = result.rows[0];

  return (
    row?.logs_table !== null &&
    row?.rollups_table !== null &&
    row?.queue_table !== null
  );
}