import { insertLogs } from "./logs.repository.js";
import { validateLogBatch } from "./logs.schemas.js";
import type { RejectedLog } from "./logs.types.js";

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