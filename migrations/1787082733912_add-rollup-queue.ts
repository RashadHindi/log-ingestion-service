import type { ColumnDefinitions, MigrationBuilder } from "node-pg-migrate";

export const shorthands: ColumnDefinitions | undefined = undefined;

export async function up(pgm: MigrationBuilder): Promise<void> {
  pgm.createTable("log_rollup_queue", {
    id: {
      type: "bigserial",
      primaryKey: true,
    },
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
}

export async function down(pgm: MigrationBuilder): Promise<void> {
  pgm.dropTable("log_rollup_queue");
}