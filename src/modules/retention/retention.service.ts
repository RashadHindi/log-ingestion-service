import { config } from "../../config/config.js";
import { deleteExpiredLogs } from "./retention.repository.js";

export async function runRetentionCleanup(): Promise<number> {
  const cutoff = new Date(
    Date.now() - config.retentionDays * 24 * 60 * 60 * 1000,
);

  return deleteExpiredLogs(
    cutoff,
    config.retentionBatchSize,
  );
}