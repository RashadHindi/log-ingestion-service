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


test("GET /logs paginates without duplicates or missing logs", async () => {
  const app = buildApp();

  await pool.query("DELETE FROM logs");

  const ingestResponse = await app.inject({
    method: "POST",
    url: "/logs",
    payload: {
      logs: [
        {
          timestamp: "2026-08-10T10:00:00Z",
          level: "info",
          service: "payments",
          message: "Log 1",
        },
        {
          timestamp: "2026-08-10T10:01:00Z",
          level: "info",
          service: "payments",
          message: "Log 2",
        },
        {
          timestamp: "2026-08-10T10:02:00Z",
          level: "info",
          service: "payments",
          message: "Log 3",
        },
        {
          timestamp: "2026-08-10T10:03:00Z",
          level: "info",
          service: "payments",
          message: "Log 4",
        },
      ],
    },
  });

  assert.equal(ingestResponse.statusCode, 200);

  const firstResponse = await app.inject({
    method: "GET",
    url: "/logs?limit=2",
  });

  assert.equal(firstResponse.statusCode, 200);

  const firstPage = firstResponse.json();

  assert.equal(firstPage.logs.length, 2);
  assert.equal(firstPage.logs[0].message, "Log 4");
  assert.equal(firstPage.logs[1].message, "Log 3");
  assert.equal(typeof firstPage.next_cursor, "string");

  const secondResponse = await app.inject({
    method: "GET",
    url: `/logs?limit=2&cursor=${firstPage.next_cursor}`,
  });

  assert.equal(secondResponse.statusCode, 200);

  const secondPage = secondResponse.json();

  assert.equal(secondPage.logs.length, 2);
  assert.equal(secondPage.logs[0].message, "Log 2");
  assert.equal(secondPage.logs[1].message, "Log 1");
  assert.equal(secondPage.next_cursor, null);

  await app.close();
});

test("GET /logs applies combined filters", async () => {
  const app = buildApp();

  await pool.query("DELETE FROM logs");

  const response = await app.inject({
    method: "POST",
    url: "/logs",
    payload: {
      logs: [
        {
          timestamp: "2026-08-10T10:10:00Z",
          level: "error",
          service: "checkout",
          message: "Payment declined by bank",
          attributes: {
            user_id: 42,
            region: "eu",
          },
        },
        {
          timestamp: "2026-08-10T10:20:00Z",
          level: "info",
          service: "checkout",
          message: "Payment completed",
          attributes: {
            user_id: 42,
            region: "eu",
          },
        },
        {
          timestamp: "2026-08-10T10:30:00Z",
          level: "error",
          service: "auth",
          message: "Login declined",
          attributes: {
            user_id: 42,
            region: "eu",
          },
        },
      ],
    },
  });

  assert.equal(response.statusCode, 200);

  const queryResponse = await app.inject({
    method: "GET",
    url:
      "/logs" +
      "?service=checkout" +
      "&level=error" +
      "&since=2026-08-10T10%3A00%3A00Z" +
      "&until=2026-08-10T11%3A00%3A00Z" +
      "&attr.user_id=42" +
      "&q=declined",
  });

  assert.equal(queryResponse.statusCode, 200);

  const body = queryResponse.json();

  assert.equal(body.logs.length, 1);
  assert.equal(body.logs[0].service, "checkout");
  assert.equal(body.logs[0].level, "error");
  assert.equal(body.logs[0].message, "Payment declined by bank");

  await app.close();
});

test("GET /logs paginates correctly when timestamps are equal", async () => {
  const app = buildApp();

  await pool.query("DELETE FROM logs");

  const timestamp = "2026-08-10T10:00:00Z";

  const ingestResponse = await app.inject({
    method: "POST",
    url: "/logs",
    payload: {
      logs: [
        {
          timestamp,
          level: "info",
          service: "payments",
          message: "Log 1",
        },
        {
          timestamp,
          level: "info",
          service: "payments",
          message: "Log 2",
        },
        {
          timestamp,
          level: "info",
          service: "payments",
          message: "Log 3",
        },
        {
          timestamp,
          level: "info",
          service: "payments",
          message: "Log 4",
        },
      ],
    },
  });

  assert.equal(ingestResponse.statusCode, 200);

  const firstResponse = await app.inject({
    method: "GET",
    url: "/logs?limit=2",
  });

  const firstPage = firstResponse.json();

  assert.equal(firstPage.logs.length, 2);
  assert.equal(firstPage.logs[0].message, "Log 4");
  assert.equal(firstPage.logs[1].message, "Log 3");
  assert.equal(typeof firstPage.next_cursor, "string");

  const secondResponse = await app.inject({
    method: "GET",
    url: `/logs?limit=2&cursor=${firstPage.next_cursor}`,
  });

  const secondPage = secondResponse.json();

  assert.equal(secondPage.logs.length, 2);
  assert.equal(secondPage.logs[0].message, "Log 2");
  assert.equal(secondPage.logs[1].message, "Log 1");
  assert.equal(secondPage.next_cursor, null);

  await app.close();
});

after(async () => {
  await pool.end();
});