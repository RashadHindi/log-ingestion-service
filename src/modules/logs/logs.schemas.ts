import type {
  LogAttributeValue,
  LogEntry,
  LogLevel,
  LogQuery,
  RejectedLog,
  AggregateBucket,
  AggregateGroupBy,
  AggregateQuery,
} from "./logs.types.js";
import { decodeCursor } from "./cursor.js";

const validLevels: LogLevel[] = ["debug", "info", "warn", "error"];
const isoTimestampPattern =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function isValidAttributeValue(
  value: unknown,
): value is LogAttributeValue {
  return (
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

export type LogValidationResult =
  | {
      valid: true;
      log: LogEntry;
    }
  | {
      valid: false;
      reason: string;
    };


export type BatchValidationResult =
  | {
      valid: true;
      logs: LogEntry[];
      rejected: RejectedLog[];
    }
  | {
      valid: false;
      error: string;
    };

export type LogQueryValidationResult =
  | {
      valid: true;
      query: LogQuery;
    }
  | {
      valid: false;
      error: string;
    };


export function validateLogEntry(value: unknown): LogValidationResult {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {
      valid: false,
      reason: "log must be an object",
    };
  }

  const log = value as Record<string, unknown>;

  if (
    typeof log.timestamp !== "string" ||
    !isoTimestampPattern.test(log.timestamp)
  ) {
  return {
    valid: false,
    reason: "timestamp must be a valid ISO 8601 timestamp",
  };
}

const timestamp = Date.parse(log.timestamp);

if (Number.isNaN(timestamp)) {
  return {
    valid: false,
    reason: "timestamp must be a valid ISO 8601 timestamp",
  };
}

  const fiveMinutesFromNow = Date.now() + 5 * 60 * 1000;

  if (timestamp > fiveMinutesFromNow) {
    return {
      valid: false,
      reason: "timestamp must not be more than five minutes in the future",
    };
  }

  if (
    typeof log.level !== "string" ||
    !validLevels.includes(log.level as LogLevel)
  ) {
    return {
      valid: false,
      reason: "level must be debug, info, warn, or error",
    };
  }

  if (typeof log.service !== "string" || log.service.length === 0) {
    return {
      valid: false,
      reason: "service must be a non-empty string",
    };
  }

  if (typeof log.message !== "string" || log.message.length === 0) {
    return {
      valid: false,
      reason: "message must be a non-empty string",
    };
  }

  let attributes: Record<string, LogAttributeValue> | undefined;

  if (log.attributes !== undefined) {
    if (
      typeof log.attributes !== "object" ||
      log.attributes === null ||
      Array.isArray(log.attributes)
    ) {
       return {
           valid: false,
           reason: "attributes must be an object",
        };
    }

   attributes = {};

   for (const [key, value] of Object.entries(log.attributes)) {
      if (!isValidAttributeValue(value)) {
      return {
        valid: false,
        reason: `attribute "${key}" must be a string, number, or boolean`,
      };
    }

    attributes[key] = value;
  }
}

  return {
  valid: true,
  log: {
    timestamp: log.timestamp,
    level: log.level as LogLevel,
    service: log.service,
    message: log.message,
    attributes,
   },
  };
}

export function validateLogBatch(
  value: unknown,
): BatchValidationResult {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return {
      valid: false,
      error: "request body must be an object",
    };
  }

  const body = value as Record<string, unknown>;

  if (!Array.isArray(body.logs)) {
    return {
      valid: false,
      error: "body must contain a logs array",
    };
  }

  const logs: LogEntry[] = [];
  const rejected: RejectedLog[] = [];

  for (const [index, value] of body.logs.entries()) {
    const result = validateLogEntry(value);

    if (result.valid) {
      logs.push(result.log);
    } else {
      rejected.push({
        index,
        reason: result.reason,
      });
    }
  }

  return {
    valid: true,
    logs,
    rejected,
  };
}

export function parseLogQuery(
  value: unknown,
): LogQueryValidationResult {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return {
      valid: false,
      error: "query parameters must be an object",
    };
  }

  const params = value as Record<string, unknown>;

  const query: LogQuery = {
    attributes: {},
    limit: 100,
  };

  for (const [key, value] of Object.entries(params)) {
    if (typeof value !== "string") {
      return {
        valid: false,
        error: `query parameter "${key}" must be a string`,
      };
    }

    if (key === "service") {
      if (value.length === 0) {
        return {
          valid: false,
          error: "service must be a non-empty string",
        };
      }

      query.service = value;
      continue;
    }

    if (key === "level") {
      if (!validLevels.includes(value as LogLevel)) {
        return {
          valid: false,
          error: "level must be debug, info, warn, or error",
        };
      }

      query.level = value as LogLevel;
      continue;
    }

    if (key === "since" || key === "until") {
      if (
        !isoTimestampPattern.test(value) ||
        Number.isNaN(Date.parse(value))
      ) {
        return {
          valid: false,
          error: `${key} must be a valid ISO 8601 timestamp`,
        };
      }

      query[key] = value;
      continue;
    }

    if (key === "q") {
      query.q = value;
      continue;
    }

    if (key === "limit") {
      const limit = Number(value);

      if (
        !Number.isInteger(limit) ||
        limit <= 0 ||
        limit > 1000
      ) {
        return {
          valid: false,
          error: "limit must be an integer between 1 and 1000",
        };
      }

      query.limit = limit;
      continue;
    }

    if (key === "cursor") {
      if (value.length === 0) {
        return {
          valid: false,
          error: "cursor must not be empty",
        };
      }

    const cursor = decodeCursor(value);

    if (cursor === null) {
    return {
        valid: false,
        error: "cursor is invalid",
      };
    }

    query.cursor = cursor;
    continue;
   }

    if (key.startsWith("attr.")) {
      const attributeKey = key.slice(5);

      if (attributeKey.length === 0) {
        return {
          valid: false,
          error: "attribute key must not be empty",
        };
      }

      query.attributes[attributeKey] = value;
      continue;
    }

    return {
      valid: false,
      error: `unknown query parameter "${key}"`,
    };
  }

  if (
    query.since !== undefined &&
    query.until !== undefined &&
    Date.parse(query.until) < Date.parse(query.since)
  ) {
  return {
    valid: false,
    error: "until must not be earlier than since",
  };
}

  return {
    valid: true,
    query,
  };
}


export type AggregateQueryValidationResult =
  | {
      valid: true;
      query: AggregateQuery;
    }
  | {
      valid: false;
      error: string;
    };

export function parseAggregateQuery(
  value: unknown,
): AggregateQueryValidationResult {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return {
      valid: false,
      error: "query parameters must be an object",
    };
  }

  const params = value as Record<string, unknown>;

  const attributes: Record<string, string> = {};

  let service: string | undefined;
  let level: LogLevel | undefined;
  let since: string | undefined;
  let until: string | undefined;
  let q: string | undefined;
  let bucket: AggregateBucket | undefined;
  let groupBy: AggregateGroupBy | undefined;

  for (const [key, value] of Object.entries(params)) {
    if (typeof value !== "string") {
      return {
        valid: false,
        error: `query parameter "${key}" must be a string`,
      };
    }

    if (key === "service") {
      if (value.length === 0) {
        return {
          valid: false,
          error: "service must be a non-empty string",
        };
      }

      service = value;
      continue;
    }

    if (key === "level") {
      if (!validLevels.includes(value as LogLevel)) {
        return {
          valid: false,
          error: "level must be debug, info, warn, or error",
        };
      }

      level = value as LogLevel;
      continue;
    }

    if (key === "since" || key === "until") {
      if (
        !isoTimestampPattern.test(value) ||
        Number.isNaN(Date.parse(value))
      ) {
        return {
          valid: false,
          error: `${key} must be a valid ISO 8601 timestamp`,
        };
      }

      if (key === "since") {
        since = value;
      } else {
        until = value;
      }

      continue;
    }

    if (key === "q") {
      q = value;
      continue;
    }

    if (key === "bucket") {
      if (!["1m", "5m", "1h", "1d"].includes(value)) {
        return {
          valid: false,
          error: "bucket must be 1m, 5m, 1h, or 1d",
        };
      }

      bucket = value as AggregateBucket;
      continue;
    }

    if (key === "group_by") {
      if (value !== "service" && value !== "level") {
        return {
          valid: false,
          error: "group_by must be service or level",
        };
      }

      groupBy = value;
      continue;
    }

    if (key.startsWith("attr.")) {
      const attributeKey = key.slice(5);

      if (attributeKey.length === 0) {
        return {
          valid: false,
          error: "attribute key must not be empty",
        };
      }

      attributes[attributeKey] = value;
      continue;
    }

    return {
      valid: false,
      error: `unknown query parameter "${key}"`,
    };
  }

  if (since === undefined) {
    return {
      valid: false,
      error: "since is required",
    };
  }

  if (until === undefined) {
    return {
      valid: false,
      error: "until is required",
    };
  }

  if (bucket === undefined) {
    return {
      valid: false,
      error: "bucket is required",
    };
  }

  if (Date.parse(until) < Date.parse(since)) {
    return {
      valid: false,
      error: "until must not be earlier than since",
    };
  }

  return {
    valid: true,
    query: {
      service,
      level,
      since,
      until,
      attributes,
      q,
      bucket,
      groupBy,
    },
  };
}