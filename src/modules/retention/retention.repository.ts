import { pool } from "../../db/pool.js";

export async function deleteExpiredLogs(
  cutoff: Date,
  batchSize: number,
): Promise<number> {
  const result = await pool.query(
    `
      WITH expired_logs AS (
        SELECT id
        FROM logs
        WHERE timestamp < $1
        ORDER BY timestamp ASC
        LIMIT $2
      )
      DELETE FROM logs
      USING expired_logs
      WHERE logs.id = expired_logs.id
    `,
    [cutoff, batchSize],
  );

  return result.rowCount ?? 0;
}