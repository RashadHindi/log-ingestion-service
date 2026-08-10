import type { ColumnDefinitions, MigrationBuilder } from 'node-pg-migrate';

export const shorthands: ColumnDefinitions | undefined = undefined;

export async function up(pgm: MigrationBuilder): Promise<void> {
  pgm.createTable("logs", {
    id: {
      type: "bigint",
      primaryKey: true,
      sequenceGenerated: {
        precedence: "ALWAYS",
      },
    },

    timestamp: {
      type: "timestamptz",
      notNull: true,
    },

    level: {
      type: "text",
      notNull: true,
      check: "level IN ('debug', 'info', 'warn', 'error')",

    },

    service: {
      type: "text",
      notNull: true,
    },

    message: {
      type: "text",
      notNull: true,
    },

    attributes: {
      type: "jsonb",
      notNull: true,
      default: "{}",
    },
    
  });

  pgm.createIndex(
    "logs",
    [
      { name: "timestamp", sort: "DESC" },
      { name: "id", sort: "DESC" },
    ],
    {
      name: "logs_timestamp_id_idx",
    },
  );
}

export async function down(pgm: MigrationBuilder): Promise<void> {
    pgm.dropTable("logs");
}
