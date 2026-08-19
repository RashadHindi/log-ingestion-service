import { pool } from "../../db/pool.js";

type QueueStateRow = {
  has_pending: boolean;
};

export async function deleteExpiredLogs(
  cutoff: Date,
  batchSize: number,
): Promise<number> {
  const client = await pool.connect();

  try {
    await client.query(
      "BEGIN ISOLATION LEVEL REPEATABLE READ",
    );

    const queueResult = await client.query<QueueStateRow>(`
      SELECT EXISTS (
        SELECT 1
        FROM log_rollup_queue
        LIMIT 1
      ) AS has_pending;
    `);

    if (queueResult.rows[0]?.has_pending) {
      await client.query("ROLLBACK");
      return 0;
    }

    const result = await client.query(
      `
      WITH expired AS MATERIALIZED (
        SELECT
          id,
          timestamp,
          service,
          level
        FROM logs
        WHERE timestamp < $1
        ORDER BY timestamp ASC, id ASC
        LIMIT $2
        FOR UPDATE
      ),

      expired_counts AS (
        SELECT
          date_bin(
            INTERVAL '1 minute',
            timestamp,
            TIMESTAMPTZ '1970-01-01 00:00:00+00'
          ) AS bucket_start,
          service,
          level,
          COUNT(*)::bigint AS log_count
        FROM expired
        GROUP BY
          bucket_start,
          service,
          level
      ),

      adjusted_rollups AS (
        UPDATE log_minute_rollups AS rollup
        SET log_count =
          rollup.log_count - expired.log_count
        FROM expired_counts AS expired
        WHERE rollup.bucket_start = expired.bucket_start
          AND rollup.service = expired.service
          AND rollup.level = expired.level
        RETURNING rollup.bucket_start
      )

      DELETE FROM logs AS log
      USING expired
      WHERE log.id = expired.id
      RETURNING log.id;
      `,
      [cutoff, batchSize],
    );

    await client.query(`
      DELETE FROM log_minute_rollups
      WHERE log_count = 0;
    `);

    await client.query("COMMIT");

    return result.rowCount ?? 0;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}