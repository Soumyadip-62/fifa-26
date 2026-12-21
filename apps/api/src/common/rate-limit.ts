import { HttpException } from '@nestjs/common';

/**
 * Lightweight in-memory fixed-window rate limiter for public write and
 * admin endpoints. The store endpoints keep their DB-backed limiter
 * (StoreService.limit); this covers routes that have no DB table of
 * their own.
 *
 * Limitation: counters are per process instance, so limits multiply by
 * the number of running instances and reset on restart. That is enough
 * to blunt flooding and credential guessing; move to the DB/Redis
 * limiter if the API scales horizontally.
 *
 * Client identity comes from Express `req.ip` (Nest `@Ip()`), which
 * honours `trust proxy` — enabled in main.ts so Render's proxy does not
 * collapse every visitor into one bucket.
 */
type Window = { windowStart: number; hits: number };

const windows = new Map<string, Window>();
const MAX_TRACKED_KEYS = 10_000;

export function assertRateLimit(
  scope: string,
  clientKey: string | undefined,
  maximum: number,
  windowMs = 60_000,
): void {
  const now = Date.now();
  const key = `${scope}:${clientKey || 'unknown'}`;
  const existing = windows.get(key);

  if (!existing || now - existing.windowStart >= windowMs) {
    if (windows.size >= MAX_TRACKED_KEYS) {
      // Drop expired windows before growing the map further.
      for (const [trackedKey, window] of windows) {
        if (now - window.windowStart >= windowMs) {
          windows.delete(trackedKey);
        }
      }
    }
    windows.set(key, { windowStart: now, hits: 1 });
    return;
  }

  existing.hits += 1;
  if (existing.hits > maximum) {
    throw new HttpException('Try again shortly.', 429);
  }
}
