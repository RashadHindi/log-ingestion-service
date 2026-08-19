import test from "node:test";
import assert from "node:assert/strict";

import { buildLogsSelectQuery } from "../src/modules/logs/logs.queries.js";
import {
  buildAggregateQuery,
  canUseRollupAggregate,
} from "../src/modules/logs/logs.queries.js";

test("builds a log query with the default limit and no filters", () => {
  const result = buildLogsSelectQuery({
    attributes: {},
    limit: 100,
  });

  assert.deepEqual(result.values, [100]);

  assert.doesNotMatch(result.text, /\bWHERE\b/);
  assert.match(
    result.text,
    /ORDER BY l\.timestamp DESC, l\.id DESC/,
  ); 
  assert.match(result.text, /LIMIT \$1/);
});

test("builds a parameterized query with combined filters", () => {
  const result = buildLogsSelectQuery({
    service: "payments",
    level: "error",
    since: "2026-08-10T10:00:00Z",
    until: "2026-08-10T11:00:00Z",
    attributes: {
      user_id: "42",
    },
    q: "declined",
    limit: 50,
  });

  assert.deepEqual(result.values, [
    "payments",
    "error",
    "2026-08-10T10:00:00Z",
    "2026-08-10T11:00:00Z",
    "user_id",
    "42",
    "%declined%",
    50,
  ]);

  assert.match(result.text, /l\.service = \$1/);
  assert.match(result.text, /l\.level = \$2/);
  assert.match(result.text, /l\.timestamp >= \$3::timestamptz/);
  assert.match(result.text, /l\.timestamp < \$4::timestamptz/);
  assert.match(result.text, /l\.attributes ->> \$5 = \$6/);
  assert.match(result.text, /l\.message ILIKE \$7/);
});

test("keeps user values out of the SQL text", () => {
  const maliciousService = "payments' OR 1=1 --";

  const result = buildLogsSelectQuery({
    service: maliciousService,
    attributes: {},
    limit: 100,
  });

  assert.match(result.text, /l\.service = \$1/);

  assert.equal(
    result.text.includes(maliciousService),
    false,
  );

  assert.deepEqual(result.values, [
    maliciousService,
    100,
  ]);
});


test("builds a query that continues after a cursor", () => {
  const result = buildLogsSelectQuery({
    attributes: {},
    limit: 50,
    cursor: {
      timestamp: "2026-08-10T10:00:00.000Z",
      id: "37",
    },
  });

  assert.deepEqual(result.values, [
    "2026-08-10T10:00:00.000Z",
    "37",
    50,
  ]);

  assert.match(
    result.text,
    /l\.timestamp < \$1::timestamptz/,                           
  );

  assert.match(
    result.text,
    /l\.timestamp = \$1::timestamptz AND l\.id < \$2::bigint/,
  );

  assert.match(result.text, /LIMIT \$3/);
});


test("escapes LIKE wildcard characters in message searches", () => {
  const result = buildLogsSelectQuery({
    attributes: {},
    q: "100%_done",
    limit: 100,
  });

  assert.deepEqual(result.values, [
    "%100\\%\\_done%",
    100,
  ]);

  assert.match(
    result.text,
    /l\.message ILIKE \$1 ESCAPE/,
  );
});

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