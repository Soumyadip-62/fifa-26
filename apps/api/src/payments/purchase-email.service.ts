import { createHash, createHmac, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { Resend, type CreateEmailOptions } from 'resend';

type EmailBase = {
  from: string;
  to: string[];
  subject: string;
};
// Keep already-frozen inline receipts retryable during the template migration.
type EmailPayload = EmailBase &
  (
    | { template: { id: string; variables: Record<string, string> } }
    | { text: string; html: string }
  );
type EmailConfig = {
  apiKey: string;
  from: string;
  secret: string;
  origin: string;
  templateId: string;
};
type EmailRow = {
  id: string;
  purchase_id: string;
  attempts: number;
  first_attempt_at: Date | null;
  email_token_hash: string | null;
  payload: EmailPayload | null;
  eligible: boolean;
  retry_expired: boolean;
  customer_email: string;
  title: string;
  amount_paise: number;
  currency: string;
  order_id: string;
  access_expires_at: Date;
};
type EmailJob = {
  id: string;
  lease: string;
  attempts: number;
  token: string;
  payload: EmailPayload;
};
const tokenPlaceholder = '{{PURCHASE_RECOVERY_KEY}}';
const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char]!,
  );

@Injectable()
export class PurchaseEmailService {
  private readonly logger = new Logger(PurchaseEmailService.name);
  private running = false;
  private warnedConfig = false;
  constructor(private readonly db: DataSource) {}

  private config(): EmailConfig | null {
    if (process.env.PURCHASE_EMAIL_ENABLED !== 'true') return null;
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.PURCHASE_EMAIL_FROM?.trim();
    const secret = process.env.PURCHASE_EMAIL_TOKEN_SECRET;
    const templateId = process.env.PURCHASE_EMAIL_TEMPLATE_ID?.trim();
    try {
      const url = new URL(process.env.APP_BASE_URL || '');
      const local =
        process.env.NODE_ENV !== 'production' &&
        url.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(url.hostname);
      if (
        !apiKey ||
        !from ||
        /[\r\n]/.test(from) ||
        !from.includes('@') ||
        !secret ||
        !templateId ||
        process.env.RESEND_DEBUG === 'true' ||
        secret.length < 32 ||
        (!local && url.protocol !== 'https:') ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        url.pathname !== '/'
      )
        throw new Error('Invalid configuration');
      this.warnedConfig = false;
      return { apiKey, from, secret, origin: url.origin, templateId };
    } catch {
      if (!this.warnedConfig)
        this.logger.warn(
          'Purchase email configuration is incomplete or invalid; queued emails remain pending.',
        );
      this.warnedConfig = true;
      return null;
    }
  }

  private payload(row: EmailRow, config: EmailConfig): EmailPayload {
    const amount = `${row.currency} ${(row.amount_paise / 100).toFixed(2)}`;
    const expiry = new Date(row.access_expires_at).toUTCString();
    const library = `${config.origin}/my-library`;
    return {
      from: config.from,
      to: [row.customer_email],
      subject: 'Your football guide is ready',
      template: {
        id: config.templateId,
        variables: {
          GUIDE_TITLE: escapeHtml(row.title),
          AMOUNT: escapeHtml(amount),
          ORDER_REFERENCE: escapeHtml(row.order_id),
          EXPIRES_AT: escapeHtml(expiry),
          LIBRARY_URL: escapeHtml(library),
          RECOVERY_KEY: tokenPlaceholder,
        },
      },
    };
  }

  private claim(config: EmailConfig): Promise<EmailJob | 'skipped' | null> {
    return this.db.transaction(async (manager) => {
      const rows = await manager.query<EmailRow[]>(
        `SELECT e.*,o.customer_email,o.amount_paise,o.currency,o.id AS order_id,d.title,p.access_expires_at,
          (o.status='paid' AND p.access_expires_at>now()) IS TRUE AS eligible,
          (e.first_attempt_at<now()-interval '23 hours') IS TRUE AS retry_expired
        FROM purchase_email_outbox e JOIN purchases p ON p.id=e.purchase_id
        JOIN orders o ON o.id=p.order_id JOIN digital_products d ON d.id=p.product_id
        WHERE e.status IN ('pending','sending') AND e.next_attempt_at<=now()
        ORDER BY e.next_attempt_at,e.created_at LIMIT 1 FOR UPDATE OF e SKIP LOCKED`,
      );
      const row = rows[0];
      if (!row) return null;
      const token = createHmac('sha256', config.secret)
        .update(`purchase-email:v1:${row.id}`)
        .digest('base64url');
      const tokenHash = hash(token);
      const changedSecret =
        row.email_token_hash && row.email_token_hash !== tokenHash;
      if (!row.eligible || row.retry_expired || changedSecret) {
        const reason = !row.eligible
          ? 'access_unavailable'
          : changedSecret
            ? 'token_secret_changed'
            : 'idempotency_window_ended';
        await manager.query(
          'UPDATE purchase_email_outbox SET status=$2,last_error=$3,lease_id=NULL WHERE id=$1',
          [row.id, !row.eligible ? 'cancelled' : 'review', reason],
        );
        if (row.eligible)
          this.logger.warn(`Purchase email requires review (${reason}).`);
        return 'skipped';
      }
      // Freeze the exact provider request before sending. Only the private key is
      // reconstructed from a separate server secret; plaintext keys are never stored.
      const payload = row.payload || this.payload(row, config);
      const lease = randomUUID();
      await manager.query(
        `UPDATE purchase_email_outbox SET status='sending',lease_id=$2,attempts=attempts+1,
          first_attempt_at=COALESCE(first_attempt_at,now()),next_attempt_at=now()+interval '2 minutes',
          payload=$3,email_token_hash=$4 WHERE id=$1`,
        [row.id, lease, JSON.stringify(payload), tokenHash],
      );
      return { id: row.id, lease, attempts: row.attempts + 1, token, payload };
    });
  }

  private async send(job: EmailJob, config: EmailConfig) {
    let messageId: string | undefined;
    let failure = 'transport_error';
    let retry = true;
    let retryAfterSeconds = 0;
    try {
      const payload: CreateEmailOptions =
        'template' in job.payload
          ? {
              ...job.payload,
              template: {
                ...job.payload.template,
                // JSONB reorders object keys. Keep request bytes stable across
                // the first send and database-loaded retries for idempotency.
                variables: Object.fromEntries(
                  Object.entries({
                    ...job.payload.template.variables,
                    RECOVERY_KEY: job.token,
                  }).sort(([left], [right]) => left.localeCompare(right)),
                ),
              },
            }
          : {
              ...job.payload,
              text: job.payload.text.replaceAll(tokenPlaceholder, job.token),
              html: job.payload.html.replaceAll(tokenPlaceholder, job.token),
            };
      const { data, error, headers } = await new Resend(config.apiKey, {
        baseUrl: 'https://api.resend.com',
      }).emails.send(payload, {
        signal: AbortSignal.timeout(15_000),
        idempotencyKey: `purchase-confirmation/${job.id}`,
      });
      if (!error) {
        if (typeof data?.id === 'string' && data.id.length > 0)
          messageId = data.id;
        else failure = 'invalid_provider_response';
      } else {
        const status = error.statusCode;
        failure = status ? `provider_http_${status}` : 'transport_error';
        retry =
          !status ||
          status === 429 ||
          status >= 500 ||
          error.name === 'concurrent_idempotent_requests';
        const retryAfter = headers?.['retry-after'];
        if (retryAfter) {
          const delay = /^\d+$/.test(retryAfter)
            ? Number(retryAfter)
            : (Date.parse(retryAfter) - Date.now()) / 1000;
          if (Number.isFinite(delay))
            retryAfterSeconds = Math.min(86400, Math.max(0, Math.ceil(delay)));
        }
        // Persist safe status categories only, never the SDK error message/body.
      }
    } catch {
      /* Ambiguous outcomes are retried with the same idempotency key. */
    }
    if (messageId) {
      await this.db.query(
        `UPDATE purchase_email_outbox SET status='sent',sent_at=now(),provider_message_id=$3,last_error=NULL,lease_id=NULL
        WHERE id=$1 AND lease_id=$2`,
        [job.id, job.lease, messageId],
      );
      return;
    }
    const delaySeconds = Math.max(
      retryAfterSeconds,
      Math.min(3600, 60 * 2 ** Math.min(job.attempts - 1, 6)),
    );
    await this.db.query(
      `UPDATE purchase_email_outbox SET status=$3,last_error=$4,lease_id=NULL,next_attempt_at=now()+($5 * interval '1 second')
      WHERE id=$1 AND lease_id=$2`,
      [job.id, job.lease, retry ? 'pending' : 'review', failure, delaySeconds],
    );
    this.logger.warn(
      `Purchase email ${retry ? 'retry scheduled' : 'requires review'} (${failure}).`,
    );
  }

  @Cron('*/1 * * * *')
  async deliverPending() {
    const config = this.config();
    if (!config || this.running) return;
    this.running = true;
    try {
      for (let i = 0; i < 5; i++) {
        const job = await this.claim(config);
        if (!job) break;
        if (job !== 'skipped') await this.send(job, config);
      }
    } catch {
      // A DB failure after provider acceptance leaves the lease for safe retry.
      this.logger.error(
        'Purchase email worker failed; inspect the outbox before manual retries.',
      );
    } finally {
      this.running = false;
    }
  }
}
