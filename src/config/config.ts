const port = Number(process.env.PORT ?? "8080");

const databaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://logs:logs@localhost:5433/logs";

if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  throw new Error("PORT must be a valid port number");
}

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

const retentionDays = Number(
  process.env.RETENTION_DAYS ?? "30",
);

const retentionBatchSize = Number(
  process.env.RETENTION_BATCH_SIZE ?? "5000",
);

const retentionIntervalMs = Number(
  process.env.RETENTION_INTERVAL_MS ?? "60000",
);

if (!Number.isInteger(retentionDays) || retentionDays <= 0) {
  throw new Error("RETENTION_DAYS must be a positive integer");
}

if (
  !Number.isInteger(retentionBatchSize) ||
  retentionBatchSize <= 0
) {
  throw new Error(
    "RETENTION_BATCH_SIZE must be a positive integer",
  );
}

if (
  !Number.isInteger(retentionIntervalMs) ||
  retentionIntervalMs <= 0
) {
  throw new Error(
    "RETENTION_INTERVAL_MS must be a positive integer",
  );
}

export const config = {
  port,
  databaseUrl,
  retentionDays,
  retentionBatchSize,
  retentionIntervalMs,
};