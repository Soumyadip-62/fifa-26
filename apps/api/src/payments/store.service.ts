import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { BadRequestException, HttpException, Injectable, InternalServerErrorException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import Razorpay from 'razorpay';
import { storageAuthHeaders } from './storage-auth';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const validEmail = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const secureMatch = (actual: unknown, expected: string) =>
  typeof actual === 'string' && /^[a-f\d]{64}$/i.test(actual) &&
  timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));

type Product = { id: string; slug: string; title: string; description: string; price_paise: number; currency: string; storage_path: string };
type Order = { id: string; customer_email: string; amount_paise: number; currency: string; status: string; razorpay_order_id: string };
type CapturedPayment = { id: string; order_id: string; amount: number; currency: string; status: string };

@Injectable()
export class StoreService {
  constructor(private readonly db: DataSource) {}

  private credentials() {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId?.startsWith('rzp_test_') || !keySecret) {
      throw new ServiceUnavailableException('Razorpay Test Mode credentials are required.');
    }
    return { keyId, keySecret, razorpay: new Razorpay({ key_id: keyId, key_secret: keySecret }) };
  }

  async limit(scope: string, clientKey: string, maximum: number) {
    const rows = await this.db.query(
      `INSERT INTO payment_rate_limits(scope, client_key, window_start, hits)
       VALUES ($1,$2,now(),1) ON CONFLICT(scope,client_key) DO UPDATE SET
       window_start=CASE WHEN payment_rate_limits.window_start < now()-interval '1 minute' THEN now() ELSE payment_rate_limits.window_start END,
       hits=CASE WHEN payment_rate_limits.window_start < now()-interval '1 minute' THEN 1 ELSE payment_rate_limits.hits+1 END
       RETURNING hits`, [scope, hash(clientKey),],
    ) as { hits: number }[];
    if (rows[0].hits > maximum) throw new HttpException('Try again shortly.', 429);
  }

  async products(): Promise<Omit<Product, 'storage_path'>[]> {
    return this.db.query('SELECT id,slug,title,description,price_paise,currency FROM digital_products WHERE is_active=true ORDER BY price_paise DESC') as Promise<Omit<Product, 'storage_path'>[]>;
  }

  async product(slug: string) {
    const rows = await this.db.query('SELECT id,slug,title,description,price_paise,currency FROM digital_products WHERE slug=$1 AND is_active=true', [slug]) as Product[];
    if (!rows[0]) throw new NotFoundException('Product not found.');
    return rows[0];
  }

  async createOrder(body: Record<string, unknown>) {
    const productId = body?.productId;
    const email = body?.customerEmail;
    if (typeof productId !== 'string' || !/^[a-z-]{1,80}$/.test(productId) || !validEmail(email)) {
      throw new BadRequestException('Valid product ID and email are required.');
    }
    const { keyId, razorpay } = this.credentials();
    const rows = await this.db.query('SELECT * FROM digital_products WHERE id=$1 AND is_active=true', [productId]) as Product[];
    const product = rows[0];
    if (!product) throw new NotFoundException('Product not found.');
    const orderId = randomUUID();
    await this.db.transaction(async (manager) => {
      await manager.query('INSERT INTO orders(id,customer_email,amount_paise,currency) VALUES ($1,$2,$3,$4)', [orderId, email.trim().toLowerCase(), product.price_paise, product.currency]);
      await manager.query('INSERT INTO order_items(id,order_id,product_id,unit_price_paise) VALUES ($1,$2,$3,$4)', [randomUUID(), orderId, product.id, product.price_paise]);
    });
    try {
      const providerOrder = await razorpay.orders.create({ amount: product.price_paise, currency: 'INR', receipt: orderId });
      await this.db.query('UPDATE orders SET razorpay_order_id=$1,updated_at=now() WHERE id=$2', [providerOrder.id, orderId]);
      return { orderId, razorpayOrderId: providerOrder.id, keyId, amountPaise: product.price_paise, currency: product.currency, productTitle: product.title, productSlug: product.slug, customerEmail: email.trim().toLowerCase() };
    } catch {
      await this.db.query("UPDATE orders SET status='failed',updated_at=now() WHERE id=$1", [orderId]);
      throw new ServiceUnavailableException('Could not create Razorpay order. Check Test Mode credentials.');
    }
  }

  private async settle(manager: EntityManager, order: Order, payment: CapturedPayment) {
    if (payment.order_id !== order.razorpay_order_id || payment.amount !== order.amount_paise || payment.currency !== order.currency || payment.status !== 'captured') {
      throw new BadRequestException('Payment has not been captured for this order.');
    }
    if (order.status === 'refunded') throw new BadRequestException('Order was refunded.');
    await manager.query(`INSERT INTO payments(id,order_id,razorpay_payment_id,payment_status,amount_paise)
      VALUES($1,$2,$3,'captured',$4) ON CONFLICT(razorpay_payment_id) DO NOTHING`, [randomUUID(), order.id, payment.id, payment.amount]);
    await manager.query("UPDATE orders SET status='paid',updated_at=now() WHERE id=$1", [order.id]);
    const items = await manager.query('SELECT product_id FROM order_items WHERE order_id=$1', [order.id]) as { product_id: string }[];
    for (const item of items) {
      await manager.query(`INSERT INTO purchases(id,order_id,product_id,customer_email)
        VALUES($1,$2,$3,$4) ON CONFLICT(order_id,product_id) DO NOTHING`,
      [randomUUID(), order.id, item.product_id, order.customer_email]);
    }
  }

  private async captured(orderId: string, paymentId: string) {
    const { razorpay } = this.credentials();
    const payment = await razorpay.payments.fetch(paymentId) as CapturedPayment;
    const orders = await this.db.query('SELECT * FROM orders WHERE razorpay_order_id=$1', [orderId]) as Order[];
    if (!orders[0]) throw new NotFoundException('Order not found.');
    await this.db.transaction(async (manager) => {
      const locked = await manager.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [orders[0].id]) as Order[];
      await this.settle(manager, locked[0], payment);
    });
    return orders[0].id;
  }

  async verify(body: Record<string, unknown>, issueToken = true) {
    const orderId = body?.razorpay_order_id;
    const paymentId = body?.razorpay_payment_id;
    if (typeof orderId !== 'string' || !/^order_[\w-]{1,100}$/.test(orderId) || typeof paymentId !== 'string' || !/^pay_[\w-]{1,100}$/.test(paymentId)) {
      throw new BadRequestException('Invalid payment fields.');
    }
    const { keySecret } = this.credentials();
    const signature = createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest('hex');
    if (!secureMatch(body.razorpay_signature, signature)) throw new UnauthorizedException('Invalid payment signature.');
    const internalOrderId = await this.captured(orderId, paymentId);
    if (!issueToken) return { orderId: internalOrderId };
    return this.issueAccess(internalOrderId);
  }

  private async issueAccess(orderId: string, manager: EntityManager | DataSource = this.db) {
    const token = randomBytes(32).toString('base64url');
    const rows = await manager.query(`UPDATE purchases SET access_token_hash=$1, access_expires_at=now()+interval '30 days'
      WHERE order_id=$2 RETURNING id,product_id`, [hash(token), orderId]) as { id: string; product_id: string }[];
    if (!rows.length) throw new InternalServerErrorException('Purchase is not ready.');
    return { accessToken: token, purchaseId: rows[0].id, productId: rows[0].product_id, expiresInDays: 30 };
  }

  async webhook(rawBody: Buffer, signature: string | undefined) {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret || !signature) throw new UnauthorizedException('Webhook is not configured.');
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    if (!secureMatch(signature, expected)) throw new UnauthorizedException('Invalid webhook signature.');
    const event = JSON.parse(rawBody.toString('utf8')) as { event?: string; payload?: { payment?: { entity?: CapturedPayment } } };
    const payment = event.payload?.payment?.entity;
    if (!payment?.id || !payment.order_id) return { ok: true };
    if ((event.event === 'payment.captured' || event.event === 'order.paid') && payment.status === 'captured') {
      const orders = await this.db.query('SELECT * FROM orders WHERE razorpay_order_id=$1', [payment.order_id]) as Order[];
      if (orders[0]) await this.db.transaction(async (manager) => {
        const locked = await manager.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [orders[0].id]) as Order[];
        await this.settle(manager, locked[0], payment);
      });
    } else if (event.event === 'payment.refunded') {
      await this.db.transaction(async (manager) => {
        const orders = await manager.query('SELECT * FROM orders WHERE razorpay_order_id=$1 FOR UPDATE', [payment.order_id]) as Order[];
        if (!orders[0]) return;
        await manager.query("UPDATE orders SET status='refunded',updated_at=now() WHERE id=$1", [orders[0].id]);
        await manager.query('UPDATE purchases SET access_token_hash=NULL,access_expires_at=NULL WHERE order_id=$1', [orders[0].id]);
      });
    } else if (event.event === 'payment.failed') {
      await this.db.query("UPDATE orders SET status='failed',updated_at=now() WHERE razorpay_order_id=$1 AND status='created'", [payment.order_id]);
    }
    return { ok: true };
  }

  async callback(body: Record<string, unknown>) {
    const result = await this.verify(body, false) as { orderId: string };
    const code = randomBytes(32).toString('base64url');
    await this.db.query("INSERT INTO checkout_codes(code_hash,order_id,expires_at) VALUES($1,$2,now()+interval '5 minutes')", [hash(code), result.orderId]);
    return code;
  }

  async exchangeCode(code: unknown) {
    if (typeof code !== 'string' || !/^[\w-]{43}$/.test(code)) throw new BadRequestException('Invalid code.');
    return this.db.transaction(async (manager) => {
      const rows = await manager.query(`SELECT order_id FROM checkout_codes WHERE code_hash=$1 AND used_at IS NULL AND expires_at>now() FOR UPDATE`, [hash(code)]) as { order_id: string }[];
      if (!rows[0]) throw new UnauthorizedException('Code expired or already used.');
      const access = await this.issueAccess(rows[0].order_id, manager);
      await manager.query('UPDATE checkout_codes SET used_at=now() WHERE code_hash=$1', [hash(code)]);
      return access;
    });
  }

  async recoverAccess(purchaseId: unknown, token: unknown) {
    if (typeof purchaseId !== 'string' || !/^[a-f\d-]{36}$/i.test(purchaseId) || typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) {
      throw new BadRequestException('Invalid purchase access.');
    }
    const tokenHash = hash(token);
    const rows = await this.db.query(`UPDATE purchases p SET access_token_hash=$1,access_expires_at=now()+interval '30 days'
      FROM orders o WHERE p.id=$2 AND p.order_id=o.id AND o.status='paid' AND p.access_token_hash IS NULL
      AND p.created_at>now()-interval '30 days' RETURNING p.id`, [tokenHash, purchaseId]) as { id: string }[];
    if (!rows[0]) throw new UnauthorizedException('Purchase access cannot be restored.');
    return { success: true };
  }

  async library(tokens: unknown) {
    if (!Array.isArray(tokens) || tokens.length > 20 || tokens.some((value) => typeof value !== 'string' || !/^[\w-]{43}$/.test(value))) throw new BadRequestException('Invalid library tokens.');
    if (!tokens.length) return [];
    const rows = await this.db.query(`SELECT p.id AS "purchaseId",p.product_id AS "productId",d.slug,d.title,p.created_at AS "purchasedAt",p.download_count AS "downloadCount",p.access_token_hash AS "tokenHash"
      FROM purchases p JOIN digital_products d ON d.id=p.product_id JOIN orders o ON o.id=p.order_id
      WHERE p.access_token_hash=ANY($1) AND p.access_expires_at>now() AND o.status='paid'`, [tokens.map(hash)]) as (Record<string, unknown> & { tokenHash: string })[];
    const byHash = new Map((tokens as string[]).map((token) => [hash(token), token]));
    return rows.map(({ tokenHash, ...item }) => ({ ...item, accessToken: byHash.get(tokenHash) }));
  }

  async download(token: unknown) {
    if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) throw new UnauthorizedException('Invalid access token.');
    const rows = await this.db.query(`SELECT p.id,d.storage_path FROM purchases p JOIN orders o ON o.id=p.order_id JOIN digital_products d ON d.id=p.product_id
      WHERE p.access_token_hash=$1 AND p.access_expires_at>now() AND o.status='paid'`, [hash(token)]) as { id: string; storage_path: string }[];
    if (!rows[0]) throw new UnauthorizedException('Access expired or revoked.');
    const url = process.env.SUPABASE_URL;
    const authHeaders = storageAuthHeaders();
    if (!url || !authHeaders) throw new ServiceUnavailableException('Private storage is not configured.');
    const path = rows[0].storage_path.split('/').map(encodeURIComponent).join('/');
    const response = await fetch(`${url.replace(/\/$/, '')}/storage/v1/object/sign/digital-products/${path}`, {
      method: 'POST', headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn: 60 }),
    });
    if (!response.ok) throw new ServiceUnavailableException('Download is temporarily unavailable.');
    const signed = await response.json() as { signedURL?: string };
    if (!signed.signedURL) throw new ServiceUnavailableException('Download link could not be created.');
    const signedUrl = new URL(signed.signedURL.replace(/^\//, ''), `${url.replace(/\/$/, '')}/storage/v1/`);
    const file = await fetch(signedUrl);
    if (!file.ok) throw new ServiceUnavailableException('PDF is temporarily unavailable.');
    const declaredSize = Number(file.headers.get('content-length') || 0);
    if (declaredSize > 25_000_000) throw new ServiceUnavailableException('PDF is too large to deliver.');
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.length > 25_000_000 || bytes.subarray(0, 5).toString() !== '%PDF-') {
      throw new ServiceUnavailableException('Stored file is not a valid PDF.');
    }
    await this.db.query('UPDATE purchases SET download_count=download_count+1 WHERE id=$1', [rows[0].id]);
    const filename = rows[0].storage_path.split('/').pop()?.replace(/[^a-zA-Z0-9._-]/g, '_') || 'guide.pdf';
    return { bytes, filename };
  }
}
