import { Injectable, Logger } from '@nestjs/common';

export class PitchApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfter?: string | null,
  ) {
    super(message);
  }
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
export class PitchApiClient {
  private readonly logger = new Logger(PitchApiClient.name);
  readonly enabled: boolean;
  private readonly key: string;
  private readonly base: string;

  constructor() {
    this.key = process.env.PITCH_API_KEY ?? process.env.PITCHAPI_API_KEY ?? '';
    const configuredBase =
      process.env.PITCHAPI_BASE_URL ?? 'https://api.pitchapi.dev';
    try {
      this.base =
        new URL(configuredBase).protocol === 'https:'
          ? configuredBase.replace(/\/$/, '')
          : 'https://api.pitchapi.dev';
    } catch {
      this.base = 'https://api.pitchapi.dev';
    }
    this.enabled =
      process.env.PITCHAPI_ENABLED !== 'false' && Boolean(this.key);
  }

  async get<T>(path: string): Promise<T> {
    if (!this.enabled)
      throw new PitchApiError(
        503,
        'PITCHAPI_UNAVAILABLE',
        'PitchAPI is not configured.',
      );
    if (!path.startsWith('/v1/') || path.includes('://'))
      throw new Error('Unsupported PitchAPI path');
    for (let attempt = 0; ; attempt++) {
      let response: Response;
      try {
        response = await fetch(`${this.base}${path}`, {
          headers: { 'X-API-KEY': this.key },
          signal: AbortSignal.timeout(8_000),
        });
      } catch (error) {
        if (attempt >= 2)
          throw new PitchApiError(
            503,
            'NETWORK_ERROR',
            'PitchAPI request failed.',
          );
        await wait(200 * 2 ** attempt + Math.random() * 150);
        continue;
      }
      const quota = response.headers.get('X-Quota-Remaining');
      if (quota !== null)
        this.logger.log(`PitchAPI ${path} quota_remaining=${quota}`);
      let body: any;
      try {
        body = await response.json();
      } catch {
        body = {};
      }
      if (response.ok && body?.data !== undefined) return body.data as T;
      const code =
        typeof body?.error?.code === 'string'
          ? body.error.code
          : 'UNKNOWN_ERROR';
      const message =
        typeof body?.error?.message === 'string'
          ? body.error.message
          : 'PitchAPI request failed.';
      if ((response.status === 429 || response.status >= 500) && attempt < 2) {
        const retry = Number(response.headers.get('Retry-After'));
        await wait(
          Number.isFinite(retry) && retry > 0
            ? Math.min(8_000, retry * 1000)
            : 250 * 2 ** attempt + Math.random() * 200,
        );
        continue;
      }
      this.logger.warn(
        `PitchAPI ${path} failed code=${code} status=${response.status} quota_remaining=${quota ?? 'unknown'}`,
      );
      throw new PitchApiError(
        response.status,
        code,
        message,
        response.headers.get('Retry-After'),
      );
    }
  }
}
