import {
  findLogs,
  insertLogs,
  aggregateLogs,
} from "./logs.repository.js";
import {
  parseLogQuery,
  validateLogBatch,
  parseAggregateQuery,
} from "./logs.schemas.js";
import type {
  AggregateBucketResult,
  RejectedLog,
  StoredLog,
} from "./logs.types.js";
import { encodeCursor } from "./cursor.js";


// Ingest logs

export type IngestLogsResult =
  | {
      type: "invalid_request";
      error: string;
    }
  | {
      type: "all_rejected";
      accepted: 0;
      rejected: RejectedLog[];
    }
  | {
      type: "accepted";
      accepted: number;
      rejected: RejectedLog[];
    };

export async function ingestLogs(
  value: unknown,
): Promise<IngestLogsResult> {
  const validation = validateLogBatch(value);

  if (!validation.valid) {
    return {
      type: "invalid_request",
      error: validation.error,
    };
  }

  if (validation.logs.length === 0) {
    return {
      type: "all_rejected",
      accepted: 0,
      rejected: validation.rejected,
    };
  }

  await insertLogs(validation.logs);

  return {
    type: "accepted",
    accepted: validation.logs.length,
    rejected: validation.rejected,
  };
}

// Query logs

export type QueryLogsResult =
  | {
      type: "invalid_query";
      error: string;
    }
  | {
      type: "success";
      logs: StoredLog[];
      nextCursor: string | null;
   };

export async function queryLogs(
  value: unknown,
): Promise<QueryLogsResult> {
  const validation = parseLogQuery(value);

  if (!validation.valid) {
    return {
      type: "invalid_query",
      error: validation.error,
    };
  }

  const result = await findLogs(validation.query);

let nextCursor: string | null = null;

if (result.hasMore && result.logs.length > 0) {
  const lastLog = result.logs[result.logs.length - 1];

  if (lastLog !== undefined) {
    nextCursor = encodeCursor({
      timestamp: lastLog.timestamp,
      id: lastLog.id,
    });
  }
}

 return {
  type: "success",
  logs: result.logs,
  nextCursor,
 };
}

// Aggregate logs
export type AggregateLogsResult =
  | {
      type: "invalid_query";
      error: string;
    }
  | {
      type: "success";
      buckets: AggregateBucketResult[];
    };

export async function queryLogAggregation(
  value: unknown,
): Promise<AggregateLogsResult> {
  const validation = parseAggregateQuery(value);

  if (!validation.valid) {
    return {
      type: "invalid_query",
      error: validation.error,
    };
  }

  const buckets = await aggregateLogs(validation.query);

  return {
    type: "success",
    buckets,
  };
}