import test from "node:test";
import assert from "node:assert/strict";

import { buildApp } from "../src/app.js";

test("POST /logs returns 400 when all logs are rejected", async () => {
  const app = buildApp();

  const response = await app.inject({
    method: "POST",
    url: "/logs",
    payload: {
      logs: [
        {
          timestamp: new Date().toISOString(),
          level: "critical",
          service: "payments",
          message: "Invalid level",
        },
      ],
    },
  });

  assert.equal(response.statusCode, 400);

  assert.deepEqual(response.json(), {
    accepted: 0,
    rejected: [
      {
        index: 0,
        reason: "level must be debug, info, warn, or error",
      },
    ],
  });

  await app.close();
});

test("POST /logs returns 400 for an invalid top-level structure", async () => {
  const app = buildApp();

  const response = await app.inject({
    method: "POST",
    url: "/logs",
    payload: {
      entries: [],
    },
  });

  assert.equal(response.statusCode, 400);

  assert.deepEqual(response.json(), {
    error: "body must contain a logs array",
  });

  await app.close();
});

test("POST /logs returns 400 for malformed JSON", async () => {
  const app = buildApp();

  const response = await app.inject({
    method: "POST",
    url: "/logs",
    headers: {
      "content-type": "application/json",
    },
    payload: '{"logs": [',
  });

  assert.equal(response.statusCode, 400);

  await app.close();
});

test("GET /logs returns 400 for an invalid cursor", async () => {
  const app = buildApp();

  const response = await app.inject({
    method: "GET",
    url: "/logs?cursor=not-a-valid-cursor",
  });

  assert.equal(response.statusCode, 400);

  assert.deepEqual(response.json(), {
    error: "cursor is invalid",
  });

  await app.close();
});