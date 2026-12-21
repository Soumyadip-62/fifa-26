import 'dotenv/config';
import { Client } from 'pg';
import { applyMigrations } from './migrations';
import { databaseSsl } from '../common/database-ssl';

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: databaseSsl(),
  });
  await client.connect();
  try {
    await applyMigrations(client);
    console.log('Reviewed database migrations applied.');
  } finally {
    await client.end();
  }
}
void main().catch(() => {
  console.error(
    'Database migration failed; deployment must stop. Check schema compatibility and database access.',
  );
  process.exitCode = 1;
});
