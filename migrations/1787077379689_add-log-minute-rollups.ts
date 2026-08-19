import type { ColumnDefinitions, MigrationBuilder } from "node-pg-migrate";

export const shorthands: ColumnDefinitions | undefined = undefined;

export async function up(pgm: MigrationBuilder): Promise<void> {
  pgm.createTable("log_minute_rollups", {
    bucket_start: {
      type: "timestamptz",
      notNull: true,
    },
    service: {
      type: "text",
      notNull: true,
    },
    level: {
      type: "text",
      notNull: true,
    },
    log_count: {
      type: "bigint",
      notNull: true,
    },
  });

  pgm.addConstraint(
    "log_minute_rollups",
    "log_minute_rollups_pkey",
    {
      primaryKey: ["bucket_start", "service", "level"],
    },
  );

  pgm.createTable("rollup_state", {
    name: {
      type: "text",
      primaryKey: true,
    },
    last_processed_id: {
      type: "bigint",
      notNull: true,
    },
  });

  pgm.sql(`
    INSERT INTO rollup_state (
      name,
      last_processed_id
    )
    SELECT
      'minute_rollup',
      COALESCE(MAX(id), 0)
    FROM logs;
  `);

  pgm.sql(`
    INSERT INTO log_minute_rollups (
      bucket_start,
      service,
      level,
      log_count
    )
    SELECT
      date_bin(
        INTERVAL '1 minute',
        timestamp,
        TIMESTAMPTZ '1970-01-01 00:00:00+00'
      ),
      service,
      level,
      COUNT(*)
    FROM logs
    WHERE id <= (
      SELECT last_processed_id
      FROM rollup_state
      WHERE name = 'minute_rollup'
    )
    GROUP BY 1, 2, 3;
  `);
}

export async function down(pgm: MigrationBuilder): Promise<void> {
  pgm.dropTable("rollup_state");
  pgm.dropTable("log_minute_rollups");
}