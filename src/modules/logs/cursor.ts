import type { LogCursor } from "./logs.types.js";

export function encodeCursor(cursor: LogCursor): string {
  const json = JSON.stringify(cursor);

  return Buffer.from(json).toString("base64url");
}

export function decodeCursor(value: string): LogCursor | null {
  try {
    const json = Buffer.from(value, "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(json);

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return null;
    }

    const cursor = parsed as Record<string, unknown>;

    if (
      typeof cursor.timestamp !== "string" ||
      Number.isNaN(Date.parse(cursor.timestamp))
    ) {
      return null;
    }

    if (
      typeof cursor.id !== "string" ||
      !/^\d+$/.test(cursor.id)
    ) {
      return null;
    }

    return {
      timestamp: cursor.timestamp,
      id: cursor.id,
    };
  } catch {
    return null;
  }
}