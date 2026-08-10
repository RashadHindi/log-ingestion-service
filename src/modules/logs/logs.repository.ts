import { pool } from "../../db/pool.js";
import type { LogEntry } from "./logs.types.js";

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
    INSERT INTO logs (
      timestamp,
      level,
      service,
      message,
      attributes
    )
    VALUES ${placeholders.join(", ")}
  `;

  await pool.query(query, values);
}