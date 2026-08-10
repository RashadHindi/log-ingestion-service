import test from "node:test";
import assert from "node:assert/strict";

import {
  validateLogEntry,
  validateLogBatch,   
} from "../src/modules/logs/logs.schemas.js";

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