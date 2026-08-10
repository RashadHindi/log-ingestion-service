import type {
  LogAttributeValue,
  LogEntry,
  LogLevel,
  RejectedLog,
} from "./logs.types.js";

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