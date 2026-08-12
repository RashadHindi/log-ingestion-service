import test from "node:test";
import assert from "node:assert/strict";

import {
  decodeCursor,
  encodeCursor,
} from "../src/modules/logs/cursor.js";

test("encodes and decodes a log cursor", () => {
  const originalCursor = {
    timestamp: "2026-08-10T10:00:00.000Z",
    id: "37",
  };

  const encoded = encodeCursor(originalCursor);
  const decoded = decodeCursor(encoded);

  assert.deepEqual(decoded, originalCursor);
});

test("rejects an invalid cursor", () => {
  const decoded = decodeCursor("this-is-not-a-valid-cursor");

  assert.equal(decoded, null);
});