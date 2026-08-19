import { pool } from "../../db/pool.js";

export async function processRollupQueueBatch(
  batchSize: number,
): Promise<number> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `
      WITH batch AS MATERIALIZED (
        SELECT
          id,
          bucket_start,
          service,
          level,
          log_count
        FROM log_rollup_queue
        ORDER BY id ASC
        LIMIT $1
        FOR UPDATE SKIP LOCKED
      ),
      aggregated AS (
        SELECT
          bucket_start,
          service,
          level,
          SUM(log_count)::bigint AS log_count
        FROM batch
        GROUP BY
          bucket_start,
          service,
          level
      ),
      upserted AS (
        INSERT INTO log_minute_rollups (
          bucket_start,
          service,
          level,
          log_count
        )
        SELECT
          bucket_start,
          service,
          level,
          log_count
        FROM aggregated
        ON CONFLICT (bucket_start, service, level)
        DO UPDATE
        SET log_count =
          log_minute_rollups.log_count
          + EXCLUDED.log_count
        RETURNING 1
      )
      DELETE FROM log_rollup_queue AS queue
      USING batch
      WHERE queue.id = batch.id
      RETURNING queue.id;
      `,
      [batchSize],
    );

    await client.query("COMMIT");

    return result.rowCount ?? 0;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}