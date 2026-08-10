import test, { after } from "node:test";
import assert from "node:assert/strict";

import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";

test("POST /logs stores only valid logs", async () => {
  const app = buildApp();

  await pool.query("DELETE FROM logs");

  const response = await app.inject({
    method: "POST",
    url: "/logs",
    payload: {
      logs: [
        {
          timestamp: new Date().toISOString(),
          level: "info",
          service: "payments",
          message: "Payment completed",
          attributes: {
            user_id: 42,
          },
        },
        {
          timestamp: new Date().toISOString(),
          level: "critical",
          service: "payments",
          message: "Invalid log",
        },
      ],
    },
  });

  assert.equal(response.statusCode, 200);

  assert.deepEqual(response.json(), {
    accepted: 1,
    rejected: [
      {
        index: 1,
        reason: "level must be debug, info, warn, or error",
      },
    ],
  });

  const databaseResult = await pool.query(
    `
      SELECT level, service, message
      FROM logs
      ORDER BY id
    `,
  );

  assert.equal(databaseResult.rows.length, 1);

  assert.deepEqual(databaseResult.rows[0], {
    level: "info",
    service: "payments",
    message: "Payment completed",
  });

  await app.close();
});

after(async () => {
  await pool.end();
});