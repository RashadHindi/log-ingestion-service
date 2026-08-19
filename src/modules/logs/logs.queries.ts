import type {
  AggregateQuery,
  LogQuery,
} from "./logs.types.js";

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
    conditions.push(`l.service = ${parameter}`);
  }

  if (query.level !== undefined) {
    const parameter = addParameter(values, query.level);
    conditions.push(`l.level = ${parameter}`);
  }

  if (query.since !== undefined) {
    const parameter = addParameter(values, query.since);
    conditions.push(`l.timestamp >= ${parameter}::timestamptz`);
  }

  if (query.until !== undefined) {
    const parameter = addParameter(values, query.until);
    conditions.push(`l.timestamp < ${parameter}::timestamptz`);
  }

  for (const [key, value] of Object.entries(query.attributes)) {
    const keyParameter = addParameter(values, key);
    const valueParameter = addParameter(values, value);

    conditions.push(
      `l.attributes ->> ${keyParameter} = ${valueParameter}`,
    );
  }

  if (query.q !== undefined) {
    const pattern = escapeLikePattern(query.q);
    const parameter = addParameter(values, `%${pattern}%`);

    conditions.push(
      `l.message ILIKE ${parameter} ESCAPE '\\'`,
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
      `(l.timestamp < ${timestampParameter}::timestamptz OR ` +
      `(l.timestamp = ${timestampParameter}::timestamptz AND l.id < ${idParameter}::bigint))`,
    );
  }

  const whereClause =
    conditions.length > 0
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

  const limitParameter = addParameter(values, query.limit);

  const text = `
  SELECT
    l.id::text AS id,
    l.timestamp,
    l.level,
    l.service,
    l.message,
    l.attributes
  FROM logs AS l
  ${whereClause}
  ORDER BY l.timestamp DESC, l.id DESC
  LIMIT ${limitParameter}
  `;

  return {
    text,
    values,
  };
}

// aggregate query builder

const bucketIntervals = {
  "1m": "1 minute",
  "5m": "5 minutes",
  "1h": "1 hour",
  "1d": "1 day",
} as const;

export function buildAggregateQuery(
  query: AggregateQuery,
): BuiltQuery {
  const conditions: string[] = [];
  const values: unknown[] = [];

  const sinceParameter = addParameter(values, query.since);
  conditions.push(
    `timestamp >= ${sinceParameter}::timestamptz`,
  );

  const untilParameter = addParameter(values, query.until);
  conditions.push(
    `timestamp < ${untilParameter}::timestamptz`,
  );

  if (query.service !== undefined) {
    const parameter = addParameter(values, query.service);
    conditions.push(`service = ${parameter}`);
  }

  if (query.level !== undefined) {
    const parameter = addParameter(values, query.level);
    conditions.push(`level = ${parameter}`);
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

  const intervalParameter = addParameter(
    values,
    bucketIntervals[query.bucket],
  );

  let groupExpression = "NULL::text";
  let groupByClause = "";

  if (query.groupBy === "service") {
    groupExpression = "service";
    groupByClause = ", service";
  } else if (query.groupBy === "level") {
    groupExpression = "level";
    groupByClause = ", level";
  }

  const text = `
    SELECT
      date_bin(
        ${intervalParameter}::interval,
        timestamp,
        '1970-01-01T00:00:00Z'::timestamptz
      ) AS bucket_start,
      ${groupExpression} AS group_value,
      COUNT(*) AS count
    FROM logs
    WHERE ${conditions.join(" AND ")}
    GROUP BY bucket_start${groupByClause}
    ORDER BY bucket_start ASC, group_value ASC
  `;

  return {
    text,
    values,
  };
}

export function canUseRollupAggregate(
  query: AggregateQuery,
): boolean {
  if (query.q !== undefined) {
    return false;
  }

  if (Object.keys(query.attributes).length > 0) {
    return false;
  }

  const since = new Date(query.since);
  const until = new Date(query.until);

  const middleStart = new Date(since);

  if (
    middleStart.getUTCSeconds() !== 0 ||
    middleStart.getUTCMilliseconds() !== 0
  ) {
    middleStart.setUTCMinutes(
      middleStart.getUTCMinutes() + 1,
      0,
      0,
    );
  }

  const middleEnd = new Date(until);
  middleEnd.setUTCSeconds(0, 0);

  return middleStart < middleEnd;
}

export function buildRollupAggregateQuery(
  query: AggregateQuery,
): BuiltQuery {
  const values: unknown[] = [];

  const since = new Date(query.since);
  const until = new Date(query.until);

  const middleStart = new Date(since);

  if (
    middleStart.getUTCSeconds() !== 0 ||
    middleStart.getUTCMilliseconds() !== 0
  ) {
    middleStart.setUTCMinutes(
      middleStart.getUTCMinutes() + 1,
      0,
      0,
    );
  }

  const middleEnd = new Date(until);
  middleEnd.setUTCSeconds(0, 0);

  const sinceParameter = addParameter(
    values,
    query.since,
  );

  const untilParameter = addParameter(
    values,
    query.until,
  );

  const middleStartParameter = addParameter(
    values,
    middleStart.toISOString(),
  );

  const middleEndParameter = addParameter(
    values,
    middleEnd.toISOString(),
  );

  const intervalParameter = addParameter(
    values,
    bucketIntervals[query.bucket],
  );

  const filters: string[] = [];

  if (query.service !== undefined) {
    const parameter = addParameter(
      values,
      query.service,
    );

    filters.push(`service = ${parameter}`);
  }

  if (query.level !== undefined) {
    const parameter = addParameter(
      values,
      query.level,
    );

    filters.push(`level = ${parameter}`);
  }

  const filterClause =
    filters.length > 0
      ? `AND ${filters.join(" AND ")}`
      : "";

  let groupValue = "NULL::text";
  let groupBy = "";

  if (query.groupBy === "service") {
    groupValue = "service";
    groupBy = ", service";
  } else if (query.groupBy === "level") {
    groupValue = "level";
    groupBy = ", level";
  }

  const text = `
    WITH contributions AS (

      -- First partial minute
      SELECT
        timestamp AS event_time,
        service,
        level,
        1::bigint AS log_count
      FROM logs
      WHERE timestamp >= ${sinceParameter}::timestamptz
        AND timestamp < ${middleStartParameter}::timestamptz
        ${filterClause}

      UNION ALL

      -- Complete minutes already processed
      SELECT
        bucket_start AS event_time,
        service,
        level,
        log_count
      FROM log_minute_rollups
      WHERE bucket_start >= ${middleStartParameter}::timestamptz
        AND bucket_start < ${middleEndParameter}::timestamptz
        ${filterClause}

      UNION ALL

      -- Complete minutes still waiting for the worker
      SELECT
        bucket_start AS event_time,
        service,
        level,
        log_count
      FROM log_rollup_queue
      WHERE bucket_start >= ${middleStartParameter}::timestamptz
        AND bucket_start < ${middleEndParameter}::timestamptz
        ${filterClause}

      UNION ALL

      -- Last partial minute
      SELECT
        timestamp AS event_time,
        service,
        level,
        1::bigint AS log_count
      FROM logs
      WHERE timestamp >= ${middleEndParameter}::timestamptz
        AND timestamp < ${untilParameter}::timestamptz
        ${filterClause}
    )

    SELECT
      date_bin(
        ${intervalParameter}::interval,
        event_time,
        TIMESTAMPTZ '1970-01-01 00:00:00+00'
      ) AS bucket_start,
      ${groupValue} AS group_value,
      SUM(log_count)::bigint AS count
    FROM contributions
    GROUP BY
      1
      ${groupBy}
    ORDER BY
      bucket_start ASC,
      group_value ASC;
  `;

  return {
    text,
    values,
  };
}