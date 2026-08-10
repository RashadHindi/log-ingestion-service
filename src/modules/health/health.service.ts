import { pool } from "../../db/pool.js";

export async function isServiceReady(): Promise<boolean> {
  const result = await pool.query<{ logs_table: string | null }>(
    "SELECT to_regclass('public.logs') AS logs_table",
  );

  return result.rows[0]?.logs_table !== null;
}