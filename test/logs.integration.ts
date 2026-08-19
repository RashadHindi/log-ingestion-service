import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import { runRetentionCleanup } from "../src/modules/retention/retention.service.js";
import { processRollupQueueBatch, } from "../src/modules/rollup/rollup.repository.js";
import { canUseRollupAggregate } from "../src/modules/logs/logs.queries.js";

beforeEach(async () => {
  await pool.query(`
    TRUNCATE TABLE
      log_rollup_queue,
      log_minute_rollups,
      logs
    RESTART IDENTITY
  `);
});

test("POST /logs stores only valid logs", async () => {
  const app = buildApp();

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

//tests for log aggregation

test("GET /logs/aggregate returns grouped time buckets", async () => {
  const app = buildApp();

  const ingestResponse = await app.inject({
    method: "POST",
    url: "/logs",
    payload: {
      logs: [
        {
          timestamp: "2026-08-10T10:00:10Z",
          level: "error",
          service: "checkout",
          message: "Failure 1",
        },
        {
          timestamp: "2026-08-10T10:00:40Z",
          level: "error",
          service: "checkout",
          message: "Failure 2",
        },
        {
          timestamp: "2026-08-10T10:00:50Z",
          level: "error",
          service: "auth",
          message: "Failure 3",
        },
        {
          timestamp: "2026-08-10T10:01:20Z",
          level: "error",
          service: "checkout",
          message: "Failure 4",
        },
      ],
    },
  });

  assert.equal(ingestResponse.statusCode, 200);

  const response = await app.inject({
    method: "GET",
    url:
      "/logs/aggregate" +
      "?since=2026-08-10T10%3A00%3A00Z" +
      "&until=2026-08-10T10%3A02%3A00Z" +
      "&bucket=1m" +
      "&group_by=service",
  });

  assert.equal(response.statusCode, 200);

  assert.deepEqual(response.json(), {
    buckets: [
      {
        start: "2026-08-10T10:00:00.000Z",
        group: "auth",
        count: 1,
      },
      {
        start: "2026-08-10T10:00:00.000Z",
        group: "checkout",
        count: 2,
      },
      {
        start: "2026-08-10T10:01:00.000Z",
        group: "checkout",
        count: 1,
      },
    ],
  });

  await app.close();
});

// tests for retention cleanup

test("retention deletes expired logs and keeps recent logs", async () => {
  const app = buildApp();

  await pool.query(`
    TRUNCATE TABLE
      log_rollup_queue,
      log_minute_rollups,
      logs
    RESTART IDENTITY
  `);

  const oldTimestamp = new Date(
    Date.now() - 40 * 24 * 60 * 60 * 1000,
  ).toISOString();

  const recentTimestamp = new Date().toISOString();

  const response = await app.inject({
    method: "POST",
    url: "/logs",
    payload: {
      logs: [
        {
          timestamp: oldTimestamp,
          level: "info",
          service: "payments",
          message: "Old log",
        },
        {
          timestamp: recentTimestamp,
          level: "info",
          service: "payments",
          message: "Recent log",
        },
      ],
    },
  });

  assert.equal(response.statusCode, 200);

  await processRollupQueueBatch(100);

  const deletedCount = await runRetentionCleanup();

  assert.equal(deletedCount, 1);

  const databaseResult = await pool.query(
    `
      SELECT message
      FROM logs
      ORDER BY id
    `,
  );

  assert.deepEqual(databaseResult.rows, [
    {
      message: "Recent log",
    },
  ]);

  await app.close();
});

// tests for canUseRollupAggregate

test("uses rollups when the range contains a complete minute", () => {
  const result = canUseRollupAggregate({
    since: "2026-08-19T06:29:30Z",
    until: "2026-08-19T06:31:20Z",
    bucket: "1m",
    service: undefined,
    level: undefined,
    q: undefined,
    attributes: {},
    groupBy: undefined,
  });

  assert.equal(result, true);
});

test("does not use rollups when there is no complete minute", () => {
  const result = canUseRollupAggregate({
    since: "2026-08-19T06:29:30Z",
    until: "2026-08-19T06:29:50Z",
    bucket: "1m",
    service: undefined,
    level: undefined,
    q: undefined,
    attributes: {},
    groupBy: undefined,
  });

  assert.equal(result, false);
});

test("does not use rollups for message or attribute filters", () => {
  const messageResult = canUseRollupAggregate({
    since: "2026-08-19T06:29:00Z",
    until: "2026-08-19T06:40:00Z",
    bucket: "1m",
    service: undefined,
    level: undefined,
    q: "timeout",
    attributes: {},
    groupBy: undefined,
  });

  const attributeResult = canUseRollupAggregate({
    since: "2026-08-19T06:29:00Z",
    until: "2026-08-19T06:40:00Z",
    bucket: "1m",
    service: undefined,
    level: undefined,
    q: undefined,
    attributes: {
      region: "eu",
    },
    groupBy: undefined,
  });

  assert.equal(messageResult, false);
  assert.equal(attributeResult, false);
});