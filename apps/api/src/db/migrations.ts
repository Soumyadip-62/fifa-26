import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export interface MigrationConnection {
  query(
    sql: string,
    values?: unknown[],
  ): Promise<{ rows: { version: string; checksum: string }[] }>;
}

// One transaction and advisory lock protect concurrent deploys. Applied files are immutable.
export async function applyMigrations(client: MigrationConnection) {
  await client.query('BEGIN');
  try {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('ninetyplus-schema-v1'))",
    );
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    await client.query(
      'ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY',
    );
    const applied = await client.query(
      'SELECT version,checksum FROM schema_migrations',
    );
    for (const version of readdirSync(join(__dirname, 'migrations'))
      .filter((name) => name.endsWith('.sql'))
      .sort()) {
      const sql = readFileSync(
        join(__dirname, 'migrations', version),
        'utf8',
      ).replace(/\r\n/g, '\n');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const previous = applied.rows.find((row) => row.version === version);
      if (previous) {
        if (previous.checksum !== checksum)
          throw new Error(`Applied migration changed: ${version}`);
        continue;
      }
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)',
        [version, checksum],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
