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

export const config = {
  port,
  databaseUrl,
};