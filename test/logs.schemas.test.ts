import test from "node:test";
import assert from "node:assert/strict";

import {
  parseLogQuery,
  validateLogBatch,
  validateLogEntry,
} from "../src/modules/logs/logs.schemas.js";
import { encodeCursor } from "../src/modules/logs/cursor.js";

// Tests for validateLogEntry

test("accepts a valid log entry", () => {
  const result = validateLogEntry({
    timestamp: new Date().toISOString(),
    level: "info",
    service: "payments",
    message: "Payment completed",
    attributes: {
      user_id: 42,
      region: "eu",
      retry: false,
    },
  });

  assert.equal(result.valid, true);
});

test("rejects an invalid log level", () => {
  const result = validateLogEntry({
    timestamp: new Date().toISOString(),
    level: "critical",
    service: "payments",
    message: "Payment failed",
  });

  assert.deepEqual(result, {
    valid: false,
    reason: "level must be debug, info, warn, or error",
  });
});

test("rejects an empty service", () => {
  const result = validateLogEntry({
    timestamp: new Date().toISOString(),
    level: "info",
    service: "",
    message: "Payment completed",
  });

  assert.deepEqual(result, {
    valid: false,
    reason: "service must be a non-empty string",
  });
});

test("rejects an empty message", () => {
  const result = validateLogEntry({
    timestamp: new Date().toISOString(),
    level: "info",
    service: "payments",
    message: "",
  });

  assert.deepEqual(result, {
    valid: false,
    reason: "message must be a non-empty string",
  });
});

test("rejects nested attribute values", () => {
  const result = validateLogEntry({
    timestamp: new Date().toISOString(),
    level: "info",
    service: "payments",
    message: "Payment completed",
    attributes: {
      user: {
        id: 42,
      },
    },
  });

  assert.deepEqual(result, {
    valid: false,
    reason: 'attribute "user" must be a string, number, or boolean',
  });
});

test("rejects timestamps more than five minutes in the future", () => {
  const futureTimestamp = new Date(
    Date.now() + 6 * 60 * 1000,
  ).toISOString();

  const result = validateLogEntry({
    timestamp: futureTimestamp,
    level: "info",
    service: "payments",
    message: "Payment completed",
  });

  assert.deepEqual(result, {
    valid: false,
    reason: "timestamp must not be more than five minutes in the future",
  });
});


test("separates valid and rejected logs in a batch", () => {
  const result = validateLogBatch({
    logs: [
      {
        timestamp: new Date().toISOString(),
        level: "info",
        service: "payments",
        message: "Payment completed",
      },
      {
        timestamp: new Date().toISOString(),
        level: "critical",
        service: "payments",
        message: "Invalid level",
      },
    ],
  });

  assert.equal(result.valid, true);

  if (!result.valid) {
    assert.fail("expected batch validation to succeed");
  }

  assert.equal(result.logs.length, 1);
  assert.equal(result.rejected.length, 1);
  assert.equal(result.rejected[0]?.index, 1);
});

// tests for parseLogQuery 
test("uses default values when no log query parameters are provided", () => {
  const result = parseLogQuery({});

  assert.deepEqual(result, {
    valid: true,
    query: {
      attributes: {},
      limit: 100,
    },
  });
});



test("parses combined log query parameters", () => {
  const result = parseLogQuery({
    service: "payments",
    level: "error",
    since: "2026-08-10T10:00:00Z",
    until: "2026-08-10T11:00:00Z",
    "attr.user_id": "42",
    "attr.region": "eu",
    q: "declined",
    limit: "50",
  });
  assert.deepEqual(result, {
    valid: true,
    query: {
      service: "payments",
      level: "error",
      since: "2026-08-10T10:00:00Z",
      until: "2026-08-10T11:00:00Z",
      attributes: {
        user_id: "42",
        region: "eu",
      },
      q: "declined",
      limit: 50,
    },
  });
});


test("rejects an invalid query level", () => {
  const result = parseLogQuery({
    level: "critical",
  });

  assert.deepEqual(result, {
    valid: false,
    error: "level must be debug, info, warn, or error",
  });
});


test("rejects a query limit greater than 1000", () => {
  const result = parseLogQuery({
    limit: "1001",
  });

  assert.deepEqual(result, {
    valid: false,
    error: "limit must be an integer between 1 and 1000",
  });
});

test("rejects an invalid query timestamp", () => {
  const result = parseLogQuery({
    since: "yesterday",
  });

  assert.deepEqual(result, {
    valid: false,
    error: "since must be a valid ISO 8601 timestamp",
  });
});

test("rejects an unknown query parameter", () => {
  const result = parseLogQuery({
    banana: "hello",
  });

  assert.deepEqual(result, {
    valid: false,
    error: 'unknown query parameter "banana"',
  });
});

test("rejects until earlier than since", () => {
  const result = parseLogQuery({
    since: "2026-08-10T14:00:00Z",
    until: "2026-08-10T13:00:00Z",
  });

  assert.deepEqual(result, {
    valid: false,
    error: "until must not be earlier than since",
  });
});

// tests for parseLogQuery with cursor 

test("parses a valid log cursor", () => {
  const cursor = encodeCursor({
    timestamp: "2026-08-10T10:00:00.000Z",
    id: "37",
  });

  const result = parseLogQuery({
    cursor,
  });

  assert.deepEqual(result, {
    valid: true,
    query: {
      attributes: {},
      limit: 100,
      cursor: {
        timestamp: "2026-08-10T10:00:00.000Z",
        id: "37",
      },
    },
  });
});

test("rejects an invalid log cursor", () => {
  const result = parseLogQuery({
    cursor: "not-a-valid-cursor",
  });

  assert.deepEqual(result, {
    valid: false,
    error: "cursor is invalid",
  });
});