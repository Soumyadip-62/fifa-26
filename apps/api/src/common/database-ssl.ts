/**
 * TLS options for Postgres connections (TypeORM `ssl` / pg `ssl`).
 *
 * Remote databases get certificate verification by default so the
 * connection is authenticated, not just encrypted. Local databases
 * (localhost / 127.0.0.1 / ::1) skip TLS so local dev keeps working.
 *
 * Env overrides:
 * - DATABASE_CA: PEM CA certificate for providers whose chain is not in
 *   the system trust store (literal `\n` escapes are accepted).
 * - DATABASE_SSL_VERIFY=false: temporary rollback to unverified TLS if a
 *   provider certificate cannot be verified yet. Do not leave this set.
 * - DATABASE_SSL=false: disable TLS entirely (local/dev only).
 * - DATABASE_SSL=true: force TLS even for a local-looking host.
 */
export function databaseSsl(
  connectionString: string | undefined = process.env.DATABASE_URL,
):
  | false
  | { rejectUnauthorized: boolean; ca?: string } {
  if (process.env.DATABASE_SSL === 'false') {
    return false;
  }

  let hostname = '';
  try {
    hostname = connectionString ? new URL(connectionString).hostname : '';
  } catch {
    hostname = '';
  }

  const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(hostname);
  if (isLocalHost && process.env.DATABASE_SSL !== 'true') {
    return false;
  }

  const ca = process.env.DATABASE_CA?.replace(/\\n/g, '\n');
  return {
    rejectUnauthorized: process.env.DATABASE_SSL_VERIFY !== 'false',
    ...(ca ? { ca } : {}),
  };
}
