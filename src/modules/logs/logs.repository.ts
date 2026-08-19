import { pool } from "../../db/pool.js";
import { buildLogsSelectQuery } from "./logs.queries.js";
import {
  buildAggregateQuery,
  buildRollupAggregateQuery,
  canUseRollupAggregate, } from "./logs.queries.js";

import type {
  LogAttributeValue,
  LogEntry,
  LogLevel,
  LogQuery,
  StoredLog,
  AggregateBucketResult,
  AggregateQuery,
} from "./logs.types.js";

interface DatabaseLogRow {
  id: string;
  timestamp: Date;
  level: LogLevel;
  service: string;
  message: string;
  attributes: Record<string, LogAttributeValue>;
}

export interface FindLogsResult {
  logs: StoredLog[];
  hasMore: boolean;
}

export async function insertLogs(logs: LogEntry[]): Promise<void> {
  if (logs.length === 0) {
    return;
  }

  const values: unknown[] = [];
  const placeholders: string[] = [];

  for (const [index, log] of logs.entries()) {
    const offset = index * 5;

    placeholders.push(
      `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5})`,
    );

    values.push(
      log.timestamp,
      log.level,
      log.service,
      log.message,
      JSON.stringify(log.attributes ?? {}),
    );
  }

  const query = `
    WITH inserted_logs AS (
      INSERT INTO logs (
        timestamp,
        level,
        service,
        message,
        attributes
      )
      VALUES ${placeholders.join(", ")}
      RETURNING
        timestamp,
        service,
        level
    ),
    batch_rollups AS (
      SELECT
        date_bin(
          INTERVAL '1 minute',
          timestamp,
          TIMESTAMPTZ '1970-01-01 00:00:00+00'
        ) AS bucket_start,
        service,
        level,
        COUNT(*) AS log_count
      FROM inserted_logs
      GROUP BY 1, 2, 3
    )
    INSERT INTO log_rollup_queue (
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
    FROM batch_rollups;
  `;

  await pool.query(query, values);
}

export async function findLogs(
  query: LogQuery,
): Promise<FindLogsResult> {
  const builtQuery = buildLogsSelectQuery({
    ...query,
    limit: query.limit + 1,
  });

  const result = await pool.query<DatabaseLogRow>(
    builtQuery.text,
    builtQuery.values,
  );

  const logs = result.rows.map((row) => ({
    id: row.id,
    timestamp: row.timestamp.toISOString(),
    level: row.level,
    service: row.service,
    message: row.message,
    attributes: row.attributes,
  }));

  const hasMore = logs.length > query.limit;

  return {
    logs: logs.slice(0, query.limit),
    hasMore,
  };
}

// Aggregate logs based on the provided query

interface DatabaseAggregateRow {
  bucket_start: Date;
  group_value: string | null;
  count: string;
}

export async function aggregateLogs(
  query: AggregateQuery,
): Promise<AggregateBucketResult[]> {
  const builtQuery = canUseRollupAggregate(query)
    ? buildRollupAggregateQuery(query)
    : buildAggregateQuery(query);

  const result = await pool.query<DatabaseAggregateRow>(
    builtQuery.text,
    builtQuery.values,
  );

  return result.rows.map((row) => ({
    start: row.bucket_start.toISOString(),
    group: row.group_value,
    count: Number(row.count),
  }));
}