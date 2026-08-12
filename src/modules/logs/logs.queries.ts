import type { LogQuery } from "./logs.types.js";

export interface BuiltQuery {
  text: string;
  values: unknown[];
}

function addParameter(
  values: unknown[],
  value: unknown,
): string {
  values.push(value);
  return `$${values.length}`;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export function buildLogsSelectQuery(
  query: LogQuery,
): BuiltQuery {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (query.service !== undefined) {
    const parameter = addParameter(values, query.service);
    conditions.push(`service = ${parameter}`);
  }

  if (query.level !== undefined) {
    const parameter = addParameter(values, query.level);
    conditions.push(`level = ${parameter}`);
  }

  if (query.since !== undefined) {
    const parameter = addParameter(values, query.since);
    conditions.push(`timestamp >= ${parameter}::timestamptz`);
  }

  if (query.until !== undefined) {
    const parameter = addParameter(values, query.until);
    conditions.push(`timestamp < ${parameter}::timestamptz`);
  }

  for (const [key, value] of Object.entries(query.attributes)) {
    const keyParameter = addParameter(values, key);
    const valueParameter = addParameter(values, value);

    conditions.push(
      `attributes ->> ${keyParameter} = ${valueParameter}`,
    );
  }

  if (query.q !== undefined) {
    const pattern = escapeLikePattern(query.q);
    const parameter = addParameter(values, `%${pattern}%`);

    conditions.push(
      `message ILIKE ${parameter} ESCAPE '\\'`,
    );
  }


  if (query.cursor !== undefined) {
    const timestampParameter = addParameter(
      values,
      query.cursor.timestamp,
    );

    const idParameter = addParameter(
      values,
      query.cursor.id,
    );

    conditions.push(
      `(timestamp < ${timestampParameter}::timestamptz OR ` +
      `(timestamp = ${timestampParameter}::timestamptz AND id < ${idParameter}::bigint))`,
    );
  }

  const whereClause =
    conditions.length > 0
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

  const limitParameter = addParameter(values, query.limit);

  const text = `
    SELECT
      id::text AS id,
      timestamp,
      level,
      service,
      message,
      attributes
    FROM logs
    ${whereClause}
    ORDER BY timestamp DESC, id DESC
    LIMIT ${limitParameter}
  `;

  return {
    text,
    values,
  };
}