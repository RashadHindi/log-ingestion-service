import type { ColumnDefinitions, MigrationBuilder } from 'node-pg-migrate';

export const shorthands: ColumnDefinitions | undefined = undefined;

export async function up(
  pgm: MigrationBuilder,
): Promise<void> {
  pgm.createExtension("pg_trgm", {
    ifNotExists: true,
  });

  pgm.sql(`
    CREATE INDEX logs_message_trgm_idx
    ON logs
    USING GIN (message gin_trgm_ops);
  `);
}

export async function down(
  pgm: MigrationBuilder,
): Promise<void> {
  pgm.sql(`
    DROP INDEX IF EXISTS logs_message_trgm_idx;
  `);
}