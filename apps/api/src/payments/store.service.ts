import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import Razorpay from 'razorpay';
import { storageAuthHeaders } from './storage-auth';
import { Cron } from '@nestjs/schedule';

const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const validEmail = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 254 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const secureMatch = (actual: unknown, expected: string) =>
  typeof actual === 'string' &&
  /^[a-f\d]{64}$/i.test(actual) &&
  timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));

type Product = {
  id: string;
  slug: string;
  title: string;
  description: string;
  price_paise: number;
  currency: string;
  storage_path: string;
};
type Order = {
  id: string;
  customer_email: string;
  amount_paise: number;
  currency: string;
  status: string;
  razorpay_order_id: string;
  recovery_token_hash?: string;
};
type CapturedPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  amount_refunded?: number;
};
type Refund = {
  id: string;
  payment_id: string;
  amount: number;
  currency: string;
  status: string;
};
type StoreEvent = { event: string; payment?: CapturedPayment; refund?: Refund };

@Injectable()
export class StoreService {
  constructor(private readonly db: DataSource) {}

  private credentials() {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId?.startsWith('rzp_test_') || !keySecret) {
      throw new ServiceUnavailableException(
        'Razorpay Test Mode credentials are required.',
      );
    }
    return {
      keyId,
      keySecret,
      razorpay: new Razorpay({ key_id: keyId, key_secret: keySecret }),
    };
  }

  async limit(scope: string, clientKey: string, maximum: number) {
    const rows = await this.db.query<{ hits: number }[]>(
      `INSERT INTO payment_rate_limits(scope, client_key, window_start, hits)
       VALUES ($1,$2,now(),1) ON CONFLICT(scope,client_key) DO UPDATE SET
       window_start=CASE WHEN payment_rate_limits.window_start < now()-interval '1 minute' THEN now() ELSE payment_rate_limits.window_start END,
       hits=CASE WHEN payment_rate_limits.window_start < now()-interval '1 minute' THEN 1 ELSE payment_rate_limits.hits+1 END
       RETURNING hits`,
      [scope, hash(clientKey)],
    );
    if (rows[0].hits > maximum)
      throw new HttpException('Try again shortly.', 429);
  }

  async products(): Promise<Omit<Product, 'storage_path'>[]> {
    return this.db.query<Omit<Product, 'storage_path'>[]>(
      'SELECT id,slug,title,description,price_paise,currency FROM digital_products WHERE is_active=true ORDER BY price_paise DESC',
    );
  }

  async product(slug: string) {
    const rows = await this.db.query<Product[]>(
      'SELECT id,slug,title,description,price_paise,currency FROM digital_products WHERE slug=$1 AND is_active=true',
      [slug],
    );
    if (!rows[0]) throw new NotFoundException('Product not found.');
    return rows[0];
  }

  async createOrder(body: Record<string, unknown>) {
    const productId = body?.productId;
    const email = body?.customerEmail;
    const recoveryToken = body?.recoveryToken;
    if (typeof recoveryToken !== 'string' || !/^[\w-]{43}$/.test(recoveryToken))
      throw new BadRequestException(
        'A recovery key is required before checkout.',
      );
    if (
      typeof productId !== 'string' ||
      !/^[a-z-]{1,80}$/.test(productId) ||
      !validEmail(email)
    ) {
      throw new BadRequestException('Valid product ID and email are required.');
    }
    const { keyId, razorpay } = this.credentials();
    const rows = await this.db.query<Product[]>(
      'SELECT * FROM digital_products WHERE id=$1 AND is_active=true',
      [productId],
    );
    const product = rows[0];
    if (!product) throw new NotFoundException('Product not found.');
    const orderId = randomUUID();
    await this.db.transaction(async (manager) => {
      await manager.query(
        'INSERT INTO orders(id,customer_email,amount_paise,currency,recovery_token_hash) VALUES ($1,$2,$3,$4,$5)',
        [
          orderId,
          email.trim().toLowerCase(),
          product.price_paise,
          product.currency,
          hash(recoveryToken),
        ],
      );
      await manager.query(
        'INSERT INTO order_items(id,order_id,product_id,unit_price_paise) VALUES ($1,$2,$3,$4)',
        [randomUUID(), orderId, product.id, product.price_paise],
      );
    });
    try {
      const providerOrder = await razorpay.orders.create({
        amount: product.price_paise,
        currency: 'INR',
        receipt: orderId,
      });
      await this.db.query(
        'UPDATE orders SET razorpay_order_id=$1,updated_at=now() WHERE id=$2',
        [providerOrder.id, orderId],
      );
      return {
        orderId,
        razorpayOrderId: providerOrder.id,
        keyId,
        amountPaise: product.price_paise,
        currency: product.currency,
        productTitle: product.title,
        productSlug: product.slug,
        customerEmail: email.trim().toLowerCase(),
      };
    } catch {
      await this.db.query(
        "UPDATE orders SET status='failed',updated_at=now() WHERE id=$1",
        [orderId],
      );
      throw new ServiceUnavailableException(
        'Could not create Razorpay order. Check Test Mode credentials.',
      );
    }
  }

  private async settle(
    manager: EntityManager,
    order: Order,
    payment: CapturedPayment,
  ) {
    if (
      payment.order_id !== order.razorpay_order_id ||
      payment.amount !== order.amount_paise ||
      payment.currency !== order.currency ||
      payment.status !== 'captured'
    ) {
      throw new BadRequestException(
        'Payment has not been captured for this order.',
      );
    }
    if (order.status === 'refunded') return;
    const refunds = await manager.query<{ total: number }[]>(
      "SELECT COALESCE(sum(amount_paise),0)::int AS total FROM payment_refunds WHERE razorpay_payment_id=$1 AND status='processed'",
      [payment.id],
    );
    if ((refunds[0]?.total || 0) >= payment.amount) return;
    await manager.query(
      `INSERT INTO payments(id,order_id,razorpay_payment_id,payment_status,amount_paise)
      VALUES($1,$2,$3,'captured',$4) ON CONFLICT(razorpay_payment_id) DO NOTHING`,
      [randomUUID(), order.id, payment.id, payment.amount],
    );
    await manager.query(
      "UPDATE orders SET status='paid',updated_at=now() WHERE id=$1",
      [order.id],
    );
    const items = await manager.query<{ product_id: string }[]>(
      'SELECT product_id FROM order_items WHERE order_id=$1',
      [order.id],
    );
    for (const item of items) {
      const purchases = await manager.query<{ id: string }[]>(
        `INSERT INTO purchases(id,order_id,product_id,customer_email,access_token_hash,access_expires_at)
        VALUES($1,$2,$3,$4,$5,now()+interval '30 days') ON CONFLICT(order_id,product_id) DO NOTHING RETURNING id`,
        [
          randomUUID(),
          order.id,
          item.product_id,
          order.customer_email,
          order.recovery_token_hash || null,
        ],
      );
      for (const purchase of purchases) {
        await manager.query(
          'INSERT INTO purchase_email_outbox(id,purchase_id) VALUES($1,$2) ON CONFLICT(purchase_id) DO NOTHING',
          [randomUUID(), purchase.id],
        );
      }
    }
  }

  private async captured(orderId: string, paymentId: string) {
    const { razorpay } = this.credentials();
    const payment = (await razorpay.payments.fetch(
      paymentId,
    )) as CapturedPayment;
    const orders = await this.db.query<Order[]>(
      'SELECT * FROM orders WHERE razorpay_order_id=$1',
      [orderId],
    );
    if (!orders[0]) throw new NotFoundException('Order not found.');
    if (
      payment.id !== paymentId ||
      payment.order_id !== orderId ||
      payment.amount !== orders[0].amount_paise ||
      payment.currency !== orders[0].currency
    )
      throw new BadRequestException('Payment does not match the order.');
    if (payment.status === 'authorized')
      return { orderId: orders[0].id, status: 'pending' as const };
    await this.db.transaction(async (manager) => {
      const locked = await manager.query<Order[]>(
        'SELECT * FROM orders WHERE id=$1 FOR UPDATE',
        [orders[0].id],
      );
      await this.settle(manager, locked[0], payment);
    });
    return { orderId: orders[0].id, status: 'paid' as const };
  }

  async verify(body: Record<string, unknown>, issueToken = true) {
    const orderId = body?.razorpay_order_id;
    const paymentId = body?.razorpay_payment_id;
    if (
      typeof orderId !== 'string' ||
      !/^order_[\w-]{1,100}$/.test(orderId) ||
      typeof paymentId !== 'string' ||
      !/^pay_[\w-]{1,100}$/.test(paymentId)
    ) {
      throw new BadRequestException('Invalid payment fields.');
    }
    const { keySecret } = this.credentials();
    const signature = createHmac('sha256', keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
    if (!secureMatch(body.razorpay_signature, signature))
      throw new UnauthorizedException('Invalid payment signature.');
    const result = await this.captured(orderId, paymentId);
    if (!issueToken || result.status === 'pending') return result;
    return this.issueAccess(result.orderId, this.db, body.recoveryToken);
  }

  private async issueAccess(
    orderId: string,
    manager: EntityManager | DataSource = this.db,
    recoveryToken?: unknown,
  ) {
    const orders = await manager.query<Order[]>(
      'SELECT * FROM orders WHERE id=$1',
      [orderId],
    );
    if (!orders[0] || orders[0].status === 'refunded')
      throw new UnauthorizedException('Purchase is unavailable.');
    if (orders[0].recovery_token_hash) {
      if (
        typeof recoveryToken !== 'string' ||
        !secureMatch(orders[0].recovery_token_hash, hash(recoveryToken))
      )
        throw new UnauthorizedException(
          'Use the recovery key saved before checkout.',
        );
      const rows = await manager.query<{ id: string; product_id: string }[]>(
        'SELECT id,product_id FROM purchases WHERE order_id=$1 AND access_token_hash=$2 AND access_expires_at>now()',
        [orderId, hash(recoveryToken)],
      );
      if (!rows[0])
        throw new UnauthorizedException(
          'Purchase access has expired or is not ready.',
        );
      return {
        accessToken: recoveryToken,
        purchaseId: rows[0].id,
        productId: rows[0].product_id,
        expiresInDays: 30,
      };
    }
    const token = randomBytes(32).toString('base64url');
    const rows = await manager.query<{ id: string; product_id: string }[]>(
      `UPDATE purchases SET access_token_hash=$1, access_expires_at=now()+interval '30 days'
      WHERE order_id=$2 RETURNING id,product_id`,
      [hash(token), orderId],
    );
    if (!rows.length)
      throw new InternalServerErrorException('Purchase is not ready.');
    return {
      accessToken: token,
      purchaseId: rows[0].id,
      productId: rows[0].product_id,
      expiresInDays: 30,
    };
  }

  async webhook(rawBody: Buffer, signature: string | undefined) {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret || !signature)
      throw new UnauthorizedException('Webhook is not configured.');
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    if (!secureMatch(signature, expected))
      throw new UnauthorizedException('Invalid webhook signature.');
    let raw: {
      event?: string;
      payload?: {
        payment?: { entity?: CapturedPayment };
        refund?: { entity?: Refund };
      };
    };
    try {
      raw = JSON.parse(rawBody.toString('utf8')) as typeof raw;
    } catch {
      throw new BadRequestException('Invalid webhook body.');
    }
    if (
      !raw ||
      ![
        'payment.captured',
        'order.paid',
        'payment.failed',
        'refund.created',
        'refund.processed',
        'refund.failed',
      ].includes(raw.event || '')
    )
      return { ok: true };
    const payment = raw.payload?.payment?.entity;
    const refund = raw.payload?.refund?.entity;
    // Store settlement fields only; omit contact/card data from the durable inbox.
    const event: StoreEvent = { event: raw.event! };
    if (payment)
      event.payment = {
        id: payment.id,
        order_id: payment.order_id,
        amount: payment.amount,
        currency: payment.currency,
        status: payment.status,
        amount_refunded: payment.amount_refunded,
      };
    if (refund)
      event.refund = {
        id: refund.id,
        payment_id: refund.payment_id,
        amount: refund.amount,
        currency: refund.currency,
        status: refund.status,
      };
    if (
      event.event.startsWith('refund.')
        ? !refund?.id || !refund.payment_id
        : !payment?.id || !payment.order_id
    )
      throw new BadRequestException('Incomplete settlement event.');
    const id = hash(rawBody.toString('utf8'));
    await this.db.query(
      'INSERT INTO payment_webhook_inbox(id,payload) VALUES($1,$2) ON CONFLICT(id) DO NOTHING',
      [id, JSON.stringify(event)],
    );
    await this.processEvent(id, event);
    return { ok: true };
  }

  private async processEvent(id: string, event: StoreEvent) {
    let payment = event.payment;
    if (event.refund && !payment)
      payment = (await this.credentials().razorpay.payments.fetch(
        event.refund.payment_id,
      )) as CapturedPayment;
    if (!payment) throw new BadRequestException('Payment is missing.');
    const currentPayment = payment;
    await this.db.transaction(async (manager) => {
      const inbox = await manager.query<{ processed_at: Date | null }[]>(
        'SELECT processed_at FROM payment_webhook_inbox WHERE id=$1 FOR UPDATE',
        [id],
      );
      if (!inbox[0] || inbox[0].processed_at) return;
      const orders = await manager.query<Order[]>(
        'SELECT * FROM orders WHERE razorpay_order_id=$1 FOR UPDATE',
        [currentPayment.order_id],
      );
      const order = orders[0];
      if (!order)
        throw new ServiceUnavailableException('Order settlement is pending.');
      if (event.refund)
        await this.applyRefund(
          manager,
          order,
          currentPayment,
          event.refund,
          event.event,
        );
      else if (
        event.event === 'payment.captured' ||
        event.event === 'order.paid'
      )
        await this.settle(manager, order, currentPayment);
      else if (event.event === 'payment.failed')
        await manager.query(
          "UPDATE orders SET status='failed',updated_at=now() WHERE id=$1 AND status='created'",
          [order.id],
        );
      await manager.query(
        'UPDATE payment_webhook_inbox SET processed_at=now() WHERE id=$1',
        [id],
      );
    });
  }

  private async applyRefund(
    manager: EntityManager,
    order: Order,
    payment: CapturedPayment,
    refund: Refund,
    event: string,
  ) {
    if (
      refund.payment_id !== payment.id ||
      payment.order_id !== order.razorpay_order_id ||
      payment.amount !== order.amount_paise ||
      payment.currency !== order.currency ||
      refund.currency !== order.currency ||
      !Number.isSafeInteger(refund.amount) ||
      refund.amount <= 0 ||
      refund.amount > payment.amount
    )
      throw new BadRequestException('Refund does not match payment.');
    const status =
      event === 'refund.processed'
        ? 'processed'
        : event === 'refund.failed'
          ? 'failed'
          : 'pending';
    if (status === 'processed' && refund.status !== 'processed')
      throw new BadRequestException('Refund is not processed.');
    await manager.query(
      `INSERT INTO payment_refunds(id,order_id,razorpay_payment_id,amount_paise,status) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(id) DO UPDATE SET status=CASE WHEN payment_refunds.status='processed' THEN 'processed' ELSE EXCLUDED.status END,updated_at=now()
      WHERE payment_refunds.order_id=EXCLUDED.order_id AND payment_refunds.razorpay_payment_id=EXCLUDED.razorpay_payment_id AND payment_refunds.amount_paise=EXCLUDED.amount_paise`,
      [refund.id, order.id, payment.id, refund.amount, status],
    );
    const totals = await manager.query<{ total: number }[]>(
      "SELECT COALESCE(sum(amount_paise),0)::int AS total FROM payment_refunds WHERE razorpay_payment_id=$1 AND status='processed'",
      [payment.id],
    );
    const total = totals[0].total;
    if (!total) return;
    const fullyRefunded = total >= order.amount_paise;
    await manager.query(
      `INSERT INTO payments(id,order_id,razorpay_payment_id,payment_status,amount_paise) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(razorpay_payment_id) DO UPDATE SET payment_status=EXCLUDED.payment_status,updated_at=now()`,
      [
        randomUUID(),
        order.id,
        payment.id,
        fullyRefunded ? 'refunded' : 'partially_refunded',
        payment.amount,
      ],
    );
    if (fullyRefunded) {
      await manager.query(
        "UPDATE orders SET status='refunded',updated_at=now() WHERE id=$1",
        [order.id],
      );
      await manager.query(
        'UPDATE purchases SET access_token_hash=NULL,access_expires_at=NULL WHERE order_id=$1',
        [order.id],
      );
    }
  }

  async orderStatus(token: unknown) {
    if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token))
      throw new UnauthorizedException('Invalid recovery key.');
    const rows = await this.db.query<Order[]>(
      'SELECT * FROM orders WHERE recovery_token_hash=$1',
      [hash(token)],
    );
    if (!rows[0]) {
      const emailed = await this.db.query<
        { id: string; order_id: string; product_id: string }[]
      >(
        `SELECT p.id,p.order_id,p.product_id FROM purchase_email_outbox e
        JOIN purchases p ON p.id=e.purchase_id JOIN orders o ON o.id=p.order_id
        WHERE e.email_token_hash=$1 AND p.access_expires_at>now() AND o.status='paid'`,
        [hash(token)],
      );
      if (!emailed[0])
        throw new UnauthorizedException('Recovery key not found or expired.');
      return {
        status: 'paid' as const,
        orderId: emailed[0].order_id,
        access: {
          accessToken: token,
          purchaseId: emailed[0].id,
          productId: emailed[0].product_id,
          expiresInDays: 30,
        },
      };
    }
    let order = rows[0];
    if (order.status !== 'paid' && order.status !== 'refunded') {
      await this.reconcileOrder(order);
      const refreshed = await this.db.query<Order[]>(
        'SELECT * FROM orders WHERE id=$1',
        [order.id],
      );
      order = refreshed[0];
    }
    if (order.status === 'refunded')
      return { status: 'refunded' as const, orderId: order.id };
    if (order.status !== 'paid')
      return { status: 'pending' as const, orderId: order.id };
    return {
      status: 'paid' as const,
      orderId: order.id,
      access: await this.issueAccess(order.id, this.db, token),
    };
  }

  private async reconcileOrder(order: Order) {
    const claimed = await this.db.query<{ id: string }[]>(
      "UPDATE orders SET last_reconciled_at=now(),reconcile_after=now()+interval '5 minutes' WHERE id=$1 AND reconcile_after<=now() RETURNING id",
      [order.id],
    );
    if (!claimed.length) return;
    const { razorpay } = this.credentials();
    if (!order.razorpay_order_id) {
      const matches = await razorpay.orders.all({
        receipt: order.id,
        count: 100,
      });
      const matching = matches.items.filter(
        (item) =>
          item.receipt === order.id &&
          Number(item.amount) === order.amount_paise &&
          item.currency === order.currency,
      );
      if (matching.length !== 1) return;
      order = { ...order, razorpay_order_id: matching[0].id };
      await this.db.query(
        'UPDATE orders SET razorpay_order_id=$1,updated_at=now() WHERE id=$2 AND razorpay_order_id IS NULL',
        [order.razorpay_order_id, order.id],
      );
    }
    const result = await razorpay.orders.fetchPayments(order.razorpay_order_id);
    for (const payment of result.items as CapturedPayment[]) {
      if (payment.status !== 'captured' && payment.status !== 'refunded')
        continue;
      await this.db.transaction(async (manager) => {
        const locked = await manager.query<Order[]>(
          'SELECT * FROM orders WHERE id=$1 FOR UPDATE',
          [order.id],
        );
        if (payment.status === 'captured')
          await this.settle(manager, locked[0], payment);
      });
      if (payment.amount_refunded) {
        for (let skip = 0; skip < 1000; skip += 100) {
          const refunds = await razorpay.payments.fetchMultipleRefund(
            payment.id,
            { count: 100, skip },
          );
          for (const refund of refunds.items as Refund[]) {
            await this.db.transaction(async (manager) => {
              const locked = await manager.query<Order[]>(
                'SELECT * FROM orders WHERE id=$1 FOR UPDATE',
                [order.id],
              );
              await this.applyRefund(
                manager,
                locked[0],
                payment,
                refund,
                `refund.${refund.status === 'processed' ? 'processed' : refund.status === 'failed' ? 'failed' : 'created'}`,
              );
            });
          }
          if (refunds.items.length < 100) break;
        }
      }
    }
  }

  private reconciling = false;
  @Cron('*/1 * * * *')
  async reconcilePending() {
    if (this.reconciling) return;
    this.reconciling = true;
    try {
      const events = await this.db.query<{ id: string; payload: StoreEvent }[]>(
        "UPDATE payment_webhook_inbox SET retry_after=now()+interval '5 minutes' WHERE id IN (SELECT id FROM payment_webhook_inbox WHERE processed_at IS NULL AND retry_after<=now() ORDER BY created_at LIMIT 20 FOR UPDATE SKIP LOCKED) RETURNING id,payload",
      );
      for (const event of events) {
        try {
          await this.processEvent(event.id, event.payload);
        } catch {
          /* Durable inbox remains pending for retry. */
        }
      }
      const orders = await this.db.query<Order[]>(
        "SELECT * FROM orders WHERE status<>'refunded' AND reconcile_after<=now() AND created_at>now()-interval '30 days' ORDER BY last_reconciled_at NULLS FIRST LIMIT 20",
      );
      for (const order of orders) {
        try {
          await this.reconcileOrder(order);
        } catch {
          /* Retry later; never log payment/customer payloads. */
        }
      }
    } finally {
      this.reconciling = false;
    }
  }

  async callback(body: Record<string, unknown>) {
    const result = (await this.verify(body, false)) as { orderId: string };
    const code = randomBytes(32).toString('base64url');
    await this.db.query(
      "INSERT INTO checkout_codes(code_hash,order_id,expires_at) VALUES($1,$2,now()+interval '5 minutes')",
      [hash(code), result.orderId],
    );
    return code;
  }

  async exchangeCode(code: unknown) {
    if (typeof code !== 'string' || !/^[\w-]{43}$/.test(code))
      throw new BadRequestException('Invalid code.');
    return this.db.transaction(async (manager) => {
      const rows = await manager.query<{ order_id: string }[]>(
        `SELECT order_id FROM checkout_codes WHERE code_hash=$1 AND used_at IS NULL AND expires_at>now() FOR UPDATE`,
        [hash(code)],
      );
      if (!rows[0])
        throw new UnauthorizedException('Code expired or already used.');
      const orders = await manager.query<Order[]>(
        'SELECT * FROM orders WHERE id=$1',
        [rows[0].order_id],
      );
      if (orders[0]?.recovery_token_hash) {
        await manager.query(
          'UPDATE checkout_codes SET used_at=now() WHERE code_hash=$1',
          [hash(code)],
        );
        return { status: 'pending' as const, orderId: rows[0].order_id };
      }
      const access = await this.issueAccess(rows[0].order_id, manager);
      await manager.query(
        'UPDATE checkout_codes SET used_at=now() WHERE code_hash=$1',
        [hash(code)],
      );
      return access;
    });
  }

  async recoverAccess(purchaseId: unknown, token: unknown) {
    if (
      typeof purchaseId !== 'string' ||
      !/^[a-f\d-]{36}$/i.test(purchaseId) ||
      typeof token !== 'string' ||
      !/^[\w-]{43}$/.test(token)
    ) {
      throw new BadRequestException('Invalid purchase access.');
    }
    const rows = await this.db.query<{ id: string }[]>(
      `SELECT p.id FROM purchases p JOIN orders o ON o.id=p.order_id
      WHERE p.id=$1 AND p.access_token_hash=$2 AND p.access_expires_at>now() AND o.status='paid'`,
      [purchaseId, hash(token)],
    );
    if (!rows[0])
      throw new UnauthorizedException(
        'Use the recovery key saved before checkout.',
      );
    return { success: true };
  }

  async library(tokens: unknown) {
    if (
      !Array.isArray(tokens) ||
      tokens.length > 20 ||
      tokens.some(
        (value) => typeof value !== 'string' || !/^[\w-]{43}$/.test(value),
      )
    )
      throw new BadRequestException('Invalid library tokens.');
    if (!tokens.length) return [];
    const rows = await this.db.query<
      (Record<string, unknown> & { tokenHash: string })[]
    >(
      `SELECT DISTINCT ON (p.id) p.id AS "purchaseId",p.product_id AS "productId",d.slug,d.title,p.created_at AS "purchasedAt",p.download_count AS "downloadCount",keys.token_hash AS "tokenHash"
      FROM purchases p JOIN digital_products d ON d.id=p.product_id JOIN orders o ON o.id=p.order_id
      CROSS JOIN LATERAL (SELECT p.access_token_hash AS token_hash UNION ALL
        SELECT e.email_token_hash FROM purchase_email_outbox e WHERE e.purchase_id=p.id) keys
      WHERE keys.token_hash=ANY($1) AND p.access_expires_at>now() AND o.status='paid'
      ORDER BY p.id,keys.token_hash`,
      [tokens.map(hash)],
    );
    const byHash = new Map(
      (tokens as string[]).map((token) => [hash(token), token]),
    );
    return rows.map(({ tokenHash, ...item }) => ({
      ...item,
      accessToken: byHash.get(tokenHash),
    }));
  }

  async download(token: unknown) {
    if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token))
      throw new UnauthorizedException('Invalid access token.');
    const rows = await this.db.query<{ id: string; storage_path: string }[]>(
      `SELECT p.id,d.storage_path FROM purchases p JOIN orders o ON o.id=p.order_id JOIN digital_products d ON d.id=p.product_id
      WHERE (p.access_token_hash=$1 OR EXISTS (SELECT 1 FROM purchase_email_outbox e WHERE e.purchase_id=p.id AND e.email_token_hash=$1))
      AND p.access_expires_at>now() AND o.status='paid'`,
      [hash(token)],
    );
    if (!rows[0]) throw new UnauthorizedException('Access expired or revoked.');
    const url = process.env.SUPABASE_URL;
    const authHeaders = storageAuthHeaders();
    if (!url || !authHeaders)
      throw new ServiceUnavailableException(
        'Private storage is not configured.',
      );
    const path = rows[0].storage_path
      .split('/')
      .map(encodeURIComponent)
      .join('/');
    const response = await fetch(
      `${url.replace(/\/$/, '')}/storage/v1/object/sign/digital-products/${path}`,
      {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: 60 }),
      },
    );
    if (!response.ok)
      throw new ServiceUnavailableException(
        'Download is temporarily unavailable.',
      );
    const signed = (await response.json()) as { signedURL?: string };
    if (!signed.signedURL)
      throw new ServiceUnavailableException(
        'Download link could not be created.',
      );
    const signedUrl = new URL(
      signed.signedURL.replace(/^\//, ''),
      `${url.replace(/\/$/, '')}/storage/v1/`,
    );
    const file = await fetch(signedUrl);
    if (!file.ok)
      throw new ServiceUnavailableException('PDF is temporarily unavailable.');
    const declaredSize = Number(file.headers.get('content-length') || 0);
    if (declaredSize > 25_000_000)
      throw new ServiceUnavailableException('PDF is too large to deliver.');
    const bytes = Buffer.from(await file.arrayBuffer());
    if (
      bytes.length > 25_000_000 ||
      bytes.subarray(0, 5).toString() !== '%PDF-'
    ) {
      throw new ServiceUnavailableException('Stored file is not a valid PDF.');
    }
    await this.db.query(
      'UPDATE purchases SET download_count=download_count+1 WHERE id=$1',
      [rows[0].id],
    );
    const filename =
      rows[0].storage_path
        .split('/')
        .pop()
        ?.replace(/[^a-zA-Z0-9._-]/g, '_') || 'guide.pdf';
    return { bytes, filename };
  }
}
