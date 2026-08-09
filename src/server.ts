import { buildApp } from "./app.js";
import { config } from "./config/config.js";
import { pool } from "./db/pool.js";

const app = buildApp();

try {
  await pool.query("SELECT 1");

  await app.listen({
    port: config.port,
    host: "0.0.0.0",
  });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}