import { createHash, createHmac } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import type { DataSource, EntityManager } from 'typeorm';
import Razorpay from 'razorpay';
import { StoreService } from './store.service';
import { PurchaseEmailService } from './purchase-email.service';
import { applyMigrations, MigrationConnection } from '../db/migrations';

jest.mock('razorpay', () => jest.fn());
jest.setTimeout(60000);

describe('settlement with disposable PostgreSQL', () => {
  let db: PGlite;
  let service: StoreService;
  let source: DataSource;
  let fetchPayment: jest.Mock;
  let fetchPayments: jest.Mock;
  const token = 'a'.repeat(43);
  const payment = {
    id: 'pay_test',
    order_id: 'order_test',
    amount: 4900,
    currency: 'INR',
    status: 'captured',
  };
  const signed = {
    razorpay_order_id: 'order_test',
    razorpay_payment_id: 'pay_test',
    razorpay_signature: createHmac('sha256', 'secret')
      .update('order_test|pay_test')
      .digest('hex'),
    recoveryToken: token,
  };

  const connection = (): MigrationConnection => ({
    query: async (sql, values) => {
      const result = values
        ? await db.query(sql, values)
        : (await db.exec(sql)).at(-1);
      return {
        rows: (result?.rows || []) as { version: string; checksum: string }[],
      };
    },
  });

  beforeAll(async () => {
    db = new PGlite();
    await applyMigrations(connection());
  });
  afterAll(async () => {
    await db.close();
  });
  beforeEach(async () => {
    await db.exec(
      'TRUNCATE orders,order_items,payments,purchases,checkout_codes,payment_refunds,payment_webhook_inbox CASCADE',
    );
    process.env.RAZORPAY_KEY_ID = 'rzp_test_fake';
    process.env.RAZORPAY_KEY_SECRET = 'secret';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook-secret';
    fetchPayment = jest.fn().mockResolvedValue(payment);
    fetchPayments = jest.fn().mockResolvedValue({ items: [payment] });
    (Razorpay as unknown as jest.Mock).mockImplementation(() => ({
      orders: {
        create: jest.fn().mockResolvedValue({ id: 'order_test' }),
        fetchPayments,
        all: jest.fn().mockImplementation(async () => ({
          items: [
            {
              id: 'order_test',
              receipt: (await db.query<{ id: string }>('SELECT id FROM orders'))
                .rows[0].id,
              amount: 4900,
              currency: 'INR',
            },
          ],
        })),
      },
      payments: {
        fetch: fetchPayment,
        fetchMultipleRefund: jest.fn().mockResolvedValue({ items: [] }),
      },
    }));
    source = {
      query: async (sql: string, values: unknown[]) =>
        (await db.query(sql, values)).rows,
      transaction: (work: (manager: unknown) => Promise<unknown>) =>
        db.transaction((tx) =>
          work({
            query: async (sql: string, values: unknown[]) =>
              (await tx.query(sql, values)).rows,
          }),
        ),
    } as unknown as DataSource;
    service = new StoreService(source);
    await service.createOrder({
      productId: 'formation-decoder',
      customerEmail: 'buyer@example.com',
      recoveryToken: token,
    });
  });

  async function event(name: string, amount = 4900, id = 'rfnd_test') {
    const body = Buffer.from(
      JSON.stringify({
        event: name,
        payload: {
          payment: { entity: payment },
          ...(name.startsWith('refund.')
            ? {
                refund: {
                  entity: {
                    id,
                    payment_id: payment.id,
                    amount,
                    currency: 'INR',
                    status:
                      name === 'refund.processed'
                        ? 'processed'
                        : name === 'refund.failed'
                          ? 'failed'
                          : 'pending',
                  },
                },
              }
            : {}),
        },
      }),
    );
    return service.webhook(
      body,
      createHmac('sha256', 'webhook-secret').update(body).digest('hex'),
    );
  }

  it('applies migrations repeatedly without altering existing product prices or purchases', async () => {
    await service.verify(signed);
    await db.exec(
      "UPDATE digital_products SET price_paise=5500 WHERE id='formation-decoder'",
    );
    await applyMigrations(connection());
    expect(
      (
        await db.query<{ price_paise: number }>(
          "SELECT price_paise FROM digital_products WHERE id='formation-decoder'",
        )
      ).rows[0].price_paise,
    ).toBe(5500);
    expect((await service.library([token])).length).toBe(1);
    await db.exec(
      "UPDATE digital_products SET price_paise=4900 WHERE id='formation-decoder'",
    );
  });

  it('keeps one entitlement and stable expiry across concurrent retries and duplicate webhooks', async () => {
    await Promise.all([
      service.verify(signed),
      event('payment.captured'),
      service.verify(signed),
    ]);
    const before = (await db.query('SELECT access_expires_at FROM purchases'))
      .rows;
    await service.verify(signed);
    await event('payment.captured');
    expect(
      (await db.query('SELECT access_expires_at FROM purchases')).rows,
    ).toEqual(before);
    expect((await service.library([token])).length).toBe(1);
    expect((await db.query('SELECT * FROM payments')).rows).toHaveLength(1);
  });

  it('fails closed when an applied migration checksum differs', async () => {
    const original = (
      await db.query<{ checksum: string }>(
        "SELECT checksum FROM schema_migrations WHERE version='004-payment-safety.sql'",
      )
    ).rows[0].checksum;
    await db.exec(
      "UPDATE schema_migrations SET checksum='changed' WHERE version='004-payment-safety.sql'",
    );
    await expect(applyMigrations(connection())).rejects.toThrow(
      'Applied migration changed',
    );
    await db.query(
      "UPDATE schema_migrations SET checksum=$1 WHERE version='004-payment-safety.sql'",
      [original],
    );
    expect((await db.query('SELECT * FROM orders')).rows).toHaveLength(1);
  });

  it('recovers a lost callback after delayed capture using only the pre-checkout secret', async () => {
    fetchPayment.mockResolvedValueOnce({ ...payment, status: 'authorized' });
    await expect(service.verify(signed)).resolves.toMatchObject({
      status: 'pending',
    });
    expect((await service.library([token])).length).toBe(0);
    expect(
      (await db.query('SELECT * FROM purchase_email_outbox')).rows,
    ).toHaveLength(0);
    await expect(service.orderStatus('b'.repeat(43))).rejects.toThrow(
      'Recovery key not found',
    );
    const result = await service.orderStatus(token);
    expect(result).toMatchObject({
      status: 'paid',
      access: { accessToken: token },
    });
    await service.verify(signed);
    expect(
      (await db.query('SELECT * FROM purchase_email_outbox')).rows,
    ).toHaveLength(1);
  });

  it('recovers provider mapping loss from the server receipt', async () => {
    await db.exec('UPDATE orders SET razorpay_order_id=NULL');
    await expect(event('payment.captured')).rejects.toThrow(
      'Order settlement is pending',
    );
    expect(
      (
        await db.query(
          'SELECT * FROM payment_webhook_inbox WHERE processed_at IS NULL',
        )
      ).rows,
    ).toHaveLength(1);
    await service.reconcilePending();
    expect(await service.orderStatus(token)).toMatchObject({ status: 'paid' });
    await event('payment.captured');
    expect(
      (
        await db.query(
          'SELECT * FROM payment_webhook_inbox WHERE processed_at IS NULL',
        )
      ).rows,
    ).toHaveLength(0);
  });

  it('revokes fully refunded access and ignores duplicate and late capture events', async () => {
    await service.verify(signed);
    await event('refund.processed');
    await event('refund.processed');
    await event('payment.captured');
    await event('refund.failed');
    expect(await service.orderStatus(token)).toMatchObject({
      status: 'refunded',
    });
    expect(await service.library([token])).toEqual([]);
    expect(
      (
        await db.query<{ payment_status: string }>(
          'SELECT payment_status FROM payments',
        )
      ).rows[0].payment_status,
    ).toBe('refunded');
    expect((await db.query('SELECT * FROM payment_refunds')).rows).toHaveLength(
      1,
    );
  });

  it('records partial refunds once, retains access, and revokes when the sum reaches the price', async () => {
    await service.verify(signed);
    await event('refund.processed', 2000, 'rfnd_first');
    await event('refund.processed', 2000, 'rfnd_first');
    expect(await service.library([token])).toHaveLength(1);
    await event('refund.failed', 2900, 'rfnd_second');
    expect(await service.library([token])).toHaveLength(1);
    await event('refund.processed', 2900, 'rfnd_second');
    expect(await service.library([token])).toEqual([]);
  });

  it('never grants access when the refund arrives before capture', async () => {
    await event('refund.processed');
    await event('payment.captured');
    expect(await service.library([token])).toEqual([]);
    expect((await db.query('SELECT * FROM purchases')).rows).toHaveLength(0);
  });

  it('rolls back invalid settlement and retains its inbox event for review/retry', async () => {
    const body = Buffer.from(
      JSON.stringify({
        event: 'payment.captured',
        payload: { payment: { entity: { ...payment, amount: 1 } } },
      }),
    );
    await expect(
      service.webhook(
        body,
        createHmac('sha256', 'webhook-secret').update(body).digest('hex'),
      ),
    ).rejects.toThrow();
    expect((await db.query('SELECT * FROM purchases')).rows).toHaveLength(0);
    expect((await db.query('SELECT * FROM payments')).rows).toHaveLength(0);
    expect(
      (
        await db.query(
          'SELECT * FROM payment_webhook_inbox WHERE processed_at IS NULL',
        )
      ).rows,
    ).toHaveLength(1);
  });

  it('does not extend expired access or permit a purchase UUID to claim a new token', async () => {
    await service.verify(signed);
    const purchase = (
      await db.query<{ id: string }>('SELECT id FROM purchases')
    ).rows[0];
    await expect(
      service.recoverAccess(purchase.id, 'b'.repeat(43)),
    ).rejects.toThrow();
    await db.exec(
      "UPDATE purchases SET access_expires_at=now()-interval '1 day'",
    );
    await expect(service.orderStatus(token)).rejects.toThrow('expired');
    await expect(service.verify(signed)).rejects.toThrow('expired');
    expect(
      (
        await db.query<{ access_token_hash: string }>(
          'SELECT access_token_hash FROM purchases',
        )
      ).rows[0].access_token_hash,
    ).toBe(createHash('sha256').update(token).digest('hex'));
  });

  describe('Resend purchase emails (all outbound HTTP mocked)', () => {
    let worker: PurchaseEmailService;
    let send: jest.SpyInstance;
    let previousEnv: NodeJS.ProcessEnv;
    beforeEach(() => {
      previousEnv = { ...process.env };
      process.env.PURCHASE_EMAIL_ENABLED = 'true';
      process.env.RESEND_API_KEY = 're_test_fake';
      process.env.PURCHASE_EMAIL_FROM = 'Guides <guides@example.com>';
      process.env.PURCHASE_EMAIL_TEMPLATE_ID = 'receipt-template-test';
      process.env.PURCHASE_EMAIL_TOKEN_SECRET = 'test-secret-'.repeat(4);
      process.env.APP_BASE_URL = 'https://example.com';
      worker = new PurchaseEmailService(source);
      send = jest
        .spyOn(global, 'fetch')
        .mockImplementation(() =>
          Promise.resolve(
            new Response(JSON.stringify({ id: 'email_test' }), { status: 200 }),
          ),
        );
    });
    afterEach(() => {
      process.env = previousEnv;
      jest.restoreAllMocks();
    });
    async function outbox() {
      return (
        await db.query<{
          status: string;
          attempts: number;
          last_error: string;
          payload: Record<string, unknown>;
          email_token_hash: string;
        }>('SELECT * FROM purchase_email_outbox')
      ).rows[0];
    }
    function request(index = 0) {
      const call = send.mock.calls[index] as [string, RequestInit];
      return {
        url: call[0],
        headers: Object.fromEntries(new Headers(call[1].headers).entries()),
        rawBody: call[1].body,
        body: JSON.parse(call[1].body as string) as {
          text: string;
          html: string;
          to: string[];
          from: string;
          template: { id: string; variables: Record<string, string> };
        },
      };
    }
    function emailedKey() {
      return request().body.template.variables.RECOVERY_KEY;
    }
    function providerError(status: number, headers?: HeadersInit) {
      return new Response(
        JSON.stringify({
          statusCode: status,
          name: 'application_error',
          message: 'Provider rejected request',
        }),
        { status, headers },
      );
    }

    it('sends one escaped receipt with usable access and never stores the plaintext key', async () => {
      await db.query('UPDATE digital_products SET title=$1 WHERE id=$2', [
        '<b>Formation & tactics</b>',
        'formation-decoder',
      ]);
      try {
        await service.verify(signed);
        const before = (
          await db.query(
            'SELECT access_token_hash,access_expires_at FROM purchases',
          )
        ).rows;
        await Promise.all([
          worker.deliverPending(),
          new PurchaseEmailService(source).deliverPending(),
        ]);
        await event('payment.captured');
        await worker.deliverPending();
        expect(send).toHaveBeenCalledTimes(1);
        const receipt = request();
        expect(receipt.url).toBe('https://api.resend.com/emails');
        expect(receipt.body.to).toEqual(['buyer@example.com']);
        expect(receipt.body.template.id).toBe('receipt-template-test');
        expect(receipt.body.text).toBeUndefined();
        expect(receipt.body.html).toBeUndefined();
        expect(receipt.body.template.variables.AMOUNT).toBe('INR 49.00');
        expect(receipt.body.template.variables.GUIDE_TITLE).toBe(
          '&lt;b&gt;Formation &amp; tactics&lt;/b&gt;',
        );
        const key = emailedKey();
        expect(receipt.body.template.variables.LIBRARY_URL).toBe(
          'https://example.com/my-library',
        );
        expect(receipt.body.template.variables.LIBRARY_URL).not.toContain(key);
        expect(await service.orderStatus(key)).toMatchObject({
          status: 'paid',
          access: { accessToken: key },
        });
        expect(await service.library([key, token])).toHaveLength(1);
        expect(await service.library([token])).toHaveLength(1);
        expect(
          (
            await db.query(
              'SELECT access_token_hash,access_expires_at FROM purchases',
            )
          ).rows,
        ).toEqual(before);
        expect(await outbox()).toMatchObject({
          status: 'sent',
          attempts: 1,
          email_token_hash: createHash('sha256').update(key).digest('hex'),
        });
        expect(JSON.stringify(await outbox())).not.toContain(key);

        process.env.SUPABASE_URL = 'https://storage.example.com';
        process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
        send.mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              signedURL: '/object/sign/digital-products/test.pdf',
            }),
          ),
        );
        send.mockResolvedValueOnce(new Response('%PDF-test'));
        expect((await service.download(key)).bytes.toString()).toBe(
          '%PDF-test',
        );
        await event('refund.processed');
        await expect(service.orderStatus(key)).rejects.toThrow();
        await expect(service.download(key)).rejects.toThrow('revoked');
        expect(await service.library([key, token])).toEqual([]);
      } finally {
        await db.query('UPDATE digital_products SET title=$1 WHERE id=$2', [
          'Formation Decoder',
          'formation-decoder',
        ]);
      }
    });

    it('keeps unpaid orders out of the queue and preserves paid emails until configured', async () => {
      await worker.deliverPending();
      expect(send).not.toHaveBeenCalled();
      await service.verify(signed);
      delete process.env.RESEND_API_KEY;
      await worker.deliverPending();
      expect(await outbox()).toMatchObject({ status: 'pending', attempts: 0 });
      expect(send).not.toHaveBeenCalled();
    });

    it('requires explicit activation and a secure production origin', async () => {
      await service.verify(signed);
      process.env.PURCHASE_EMAIL_ENABLED = 'false';
      await worker.deliverPending();
      process.env.PURCHASE_EMAIL_ENABLED = 'true';
      process.env.NODE_ENV = 'production';
      process.env.APP_BASE_URL = 'http://example.com';
      await worker.deliverPending();
      expect(send).not.toHaveBeenCalled();
      expect(await outbox()).toMatchObject({ status: 'pending', attempts: 0 });
    });

    it.each([429, 503])(
      'retries HTTP %s with identical content and idempotency key',
      async (status) => {
        await service.verify(signed);
        send.mockResolvedValueOnce(providerError(status));
        await worker.deliverPending();
        expect(await outbox()).toMatchObject({
          status: 'pending',
          attempts: 1,
        });
        await worker.deliverPending();
        expect(send).toHaveBeenCalledTimes(1);
        process.env.PURCHASE_EMAIL_FROM = 'Changed <changed@example.com>';
        process.env.PURCHASE_EMAIL_TEMPLATE_ID = 'changed-template';
        process.env.APP_BASE_URL = 'https://changed.example.com';
        await db.exec('UPDATE purchase_email_outbox SET next_attempt_at=now()');
        await worker.deliverPending();
        expect(request(1)).toEqual(request(0));
        expect(await outbox()).toMatchObject({ status: 'sent', attempts: 2 });
      },
    );

    it('retries an ambiguous network error with the same key and body', async () => {
      await service.verify(signed);
      send.mockRejectedValueOnce(
        new Error('private provider error must not be logged'),
      );
      await worker.deliverPending();
      await db.exec('UPDATE purchase_email_outbox SET next_attempt_at=now()');
      await worker.deliverPending();
      expect(request(1)).toEqual(request(0));
      expect(await outbox()).toMatchObject({ status: 'sent' });
    });

    it('recovers a provider acceptance followed by a database acknowledgement failure', async () => {
      await service.verify(signed);
      const brokenSource = {
        transaction: (work: (manager: EntityManager) => Promise<unknown>) =>
          source.transaction(work),
        query: jest
          .fn()
          .mockImplementation((sql: string, values: unknown[]) => {
            if (sql.includes("SET status='sent'"))
              throw new Error('database temporarily unavailable');
            return source.query<unknown[]>(sql, values);
          }),
      } as unknown as DataSource;
      await new PurchaseEmailService(brokenSource).deliverPending();
      expect(await outbox()).toMatchObject({ status: 'sending' });
      await worker.deliverPending();
      expect(send).toHaveBeenCalledTimes(1);
      await db.exec('UPDATE purchase_email_outbox SET next_attempt_at=now()');
      await worker.deliverPending();
      expect(request(1)).toEqual(request(0));
      expect(await outbox()).toMatchObject({ status: 'sent' });
    });

    it.each([401, 403, 422])(
      'holds HTTP %s failures for operator review',
      async (status) => {
        await service.verify(signed);
        send.mockResolvedValueOnce(providerError(status));
        await worker.deliverPending();
        await db.exec('UPDATE purchase_email_outbox SET next_attempt_at=now()');
        await worker.deliverPending();
        expect(send).toHaveBeenCalledTimes(1);
        expect(await outbox()).toMatchObject({
          status: 'review',
          last_error: `provider_http_${status}`,
        });
      },
    );

    it.each(['refund', 'expiry'])(
      'cancels queued mail after %s',
      async (reason) => {
        await service.verify(signed);
        if (reason === 'refund') await event('refund.processed');
        else
          await db.exec(
            "UPDATE purchases SET access_expires_at=now()-interval '1 day'",
          );
        await worker.deliverPending();
        expect(send).not.toHaveBeenCalled();
        expect(await outbox()).toMatchObject({ status: 'cancelled' });
      },
    );

    it('rejects an expired emailed key without renewing entitlement', async () => {
      await service.verify(signed);
      await worker.deliverPending();
      const key = emailedKey();
      await db.exec(
        "UPDATE purchases SET access_expires_at=now()-interval '1 day'",
      );
      await expect(service.orderStatus(key)).rejects.toThrow();
      await expect(service.download(key)).rejects.toThrow();
      expect(await service.library([key])).toEqual([]);
    });

    it.each(['window', 'secret'])(
      'requires review when the %s changes instead of risking duplicate mail',
      async (reason) => {
        await service.verify(signed);
        send.mockResolvedValueOnce(providerError(503));
        await worker.deliverPending();
        await db.exec('UPDATE purchase_email_outbox SET next_attempt_at=now()');
        if (reason === 'window')
          await db.exec(
            "UPDATE purchase_email_outbox SET first_attempt_at=now()-interval '24 hours'",
          );
        else
          process.env.PURCHASE_EMAIL_TOKEN_SECRET =
            'replacement-secret-'.repeat(4);
        await worker.deliverPending();
        expect(send).toHaveBeenCalledTimes(1);
        expect(await outbox()).toMatchObject({
          status: 'review',
          last_error:
            reason === 'window'
              ? 'idempotency_window_ended'
              : 'token_secret_changed',
        });
      },
    );

    it('honors provider Retry-After instead of sending another attempt too soon', async () => {
      await service.verify(signed);
      send.mockResolvedValueOnce(providerError(429, { 'retry-after': '7200' }));
      await worker.deliverPending();
      const delay = (
        await db.query<{ seconds: number }>(
          'SELECT EXTRACT(EPOCH FROM (next_attempt_at-now())) AS seconds FROM purchase_email_outbox',
        )
      ).rows[0].seconds;
      expect(Number(delay)).toBeGreaterThan(7100);
      await worker.deliverPending();
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('keeps already-frozen inline receipts intact during the template rollout', async () => {
      await service.verify(signed);
      const payload = {
        from: 'Old <old@example.com>',
        to: ['buyer@example.com'],
        subject: 'Old receipt',
        html: '<p>{{PURCHASE_RECOVERY_KEY}}</p>',
        text: '{{PURCHASE_RECOVERY_KEY}}',
      };
      await db.query('UPDATE purchase_email_outbox SET payload=$1', [
        JSON.stringify(payload),
      ]);
      await worker.deliverPending();
      expect(request().body.template).toBeUndefined();
      expect(request().body.from).toBe(payload.from);
      expect(request().body.text).toMatch(/^[\w-]{43}$/);
      expect(request().body.html).toBe(`<p>${request().body.text}</p>`);
    });

    it.each(['template', 'debug'])(
      'does not send when %s configuration could cause an unsafe or invalid request',
      async (reason) => {
        await service.verify(signed);
        if (reason === 'template')
          delete process.env.PURCHASE_EMAIL_TEMPLATE_ID;
        else process.env.RESEND_DEBUG = 'true';
        await worker.deliverPending();
        expect(send).not.toHaveBeenCalled();
        expect(await outbox()).toMatchObject({
          status: 'pending',
          attempts: 0,
        });
      },
    );

    it('does not backfill emails for existing purchases when a capture is replayed', async () => {
      await service.verify(signed);
      await db.exec('DELETE FROM purchase_email_outbox');
      await service.verify(signed);
      await worker.deliverPending();
      expect(send).not.toHaveBeenCalled();
      expect(await outbox()).toBeUndefined();
    });

    it('rolls back fulfilment if the transactional outbox cannot be written', async () => {
      await db.exec(
        "CREATE FUNCTION reject_test_email() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'outbox unavailable'; END $$; CREATE TRIGGER reject_test_email BEFORE INSERT ON purchase_email_outbox FOR EACH ROW EXECUTE FUNCTION reject_test_email();",
      );
      try {
        await expect(service.verify(signed)).rejects.toThrow(
          'outbox unavailable',
        );
        expect((await db.query('SELECT * FROM purchases')).rows).toHaveLength(
          0,
        );
        expect((await db.query('SELECT * FROM payments')).rows).toHaveLength(0);
        expect(
          (await db.query<{ status: string }>('SELECT status FROM orders'))
            .rows[0].status,
        ).toBe('created');
      } finally {
        await db.exec(
          'DROP TRIGGER reject_test_email ON purchase_email_outbox; DROP FUNCTION reject_test_email();',
        );
      }
    });
  });
});
