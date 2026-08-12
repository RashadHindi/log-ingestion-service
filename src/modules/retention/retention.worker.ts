import type { FastifyBaseLogger } from "fastify";

import { config } from "../../config/config.js";
import { runRetentionCleanup } from "./retention.service.js";

export function startRetentionWorker(
  logger: FastifyBaseLogger,
): NodeJS.Timeout {
  const timer = setInterval(() => {
    void runRetentionCleanup()
      .then((deletedCount) => {
        if (deletedCount > 0) {
          logger.info(
            { deletedCount },
            "Retention cleanup completed",
          );
        }
      })
      .catch((error) => {
        logger.error(error, "Retention cleanup failed");
      });
  }, config.retentionIntervalMs);

  return timer;
}