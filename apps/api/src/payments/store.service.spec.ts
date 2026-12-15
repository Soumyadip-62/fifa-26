import { createHmac } from 'node:crypto';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import Razorpay from 'razorpay';
import { StoreService } from './store.service';
import type { DataSource } from 'typeorm';

jest.mock('razorpay', () => jest.fn());

describe('digital product payments', () => {
  const order = {
    id: 'internal-id',
    customer_email: 'buyer@example.com',
    amount_paise: 4900,
    currency: 'INR',
    status: 'created',
    razorpay_order_id: 'order_test',
  };
  const product = {
    id: 'formation-decoder',
    slug: 'formation-decoder',
    title: 'Formation Decoder',
    description: 'Guide',
    price_paise: 4900,
    currency: 'INR',
    storage_path: 'products/formation_decoder.pdf',
  };
  let query: jest.Mock;
  let service: StoreService;
  let create: jest.Mock;
  let fetchPayment: jest.Mock;

  beforeEach(() => {
    jest.restoreAllMocks();
    delete process.env.SUPABASE_SECRET_KEY;
    process.env.RAZORPAY_KEY_ID = 'rzp_test_fake';
    process.env.RAZORPAY_KEY_SECRET = 'secret';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook-secret';
    create = jest.fn().mockResolvedValue({ id: 'order_test' });
    fetchPayment = jest
      .fn()
      .mockResolvedValue({
        id: 'pay_test',
        order_id: 'order_test',
        amount: 4900,
        currency: 'INR',
        status: 'captured',
      });
    (Razorpay as unknown as jest.Mock).mockImplementation(() => ({
      orders: { create },
      payments: { fetch: fetchPayment },
    }));
    query = jest.fn().mockImplementation((sql: string) => {
      if (sql.includes('FROM digital_products')) return [product];
      if (sql.includes('FROM orders')) return [order];
      if (sql.includes('SELECT product_id FROM order_items'))
        return [{ product_id: product.id }];
      if (sql.includes('UPDATE purchases'))
        return [{ id: 'purchase-id', product_id: product.id }];
      return [];
    });
    service = new StoreService({
      query,
      transaction: async (
        work: (manager: { query: jest.Mock }) => Promise<unknown>,
      ) => work({ query }),
    } as unknown as DataSource);
  });

  it('uses the database price even when the browser supplies another amount', async () => {
    const result = await service.createOrder({
      productId: product.id,
      customerEmail: 'buyer@example.com',
      amount: 1,
      recoveryToken: 'x'.repeat(43),
    });
    expect(result.amountPaise).toBe(4900);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 4900, currency: 'INR' }),
    );
  });

  it('requires a valid callback signature and captured provider payment', async () => {
    await expect(
      service.verify({
        razorpay_order_id: 'order_test',
        razorpay_payment_id: 'pay_test',
        razorpay_signature: '0'.repeat(64),
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    const signature = createHmac('sha256', 'secret')
      .update('order_test|pay_test')
      .digest('hex');
    fetchPayment.mockResolvedValueOnce({
      id: 'pay_test',
      order_id: 'order_test',
      amount: 4900,
      currency: 'INR',
      status: 'authorized',
    });
    await expect(
      service.verify({
        razorpay_order_id: 'order_test',
        razorpay_payment_id: 'pay_test',
        razorpay_signature: signature,
      }),
    ).resolves.toMatchObject({ status: 'pending' });
    const result = await service.verify({
      razorpay_order_id: 'order_test',
      razorpay_payment_id: 'pay_test',
      razorpay_signature: signature,
    });
    expect(result).toEqual(
      expect.objectContaining({
        productId: product.id,
        accessToken: expect.any(String),
      }),
    );
    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes('ON CONFLICT(order_id,product_id) DO NOTHING'),
      ),
    ).toBe(true);
  });

  it('rejects an invalid webhook before any database access', async () => {
    await expect(
      service.webhook(Buffer.from('{}'), '0'.repeat(64)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(query).not.toHaveBeenCalled();
  });

  it('requires entitlement and delivers PDF bytes without returning the signed URL', async () => {
    await expect(service.download('invalid')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-test';
    const token = 'x'.repeat(43);
    query.mockImplementation((sql: string) =>
      sql.includes('FROM purchases')
        ? [
            {
              id: 'purchase-id',
              storage_path: 'products/formation_decoder.pdf',
            },
          ]
        : [],
    );
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          signedURL:
            '/object/sign/digital-products/products/formation_decoder.pdf?token=short',
        }),
      } as Response)
      .mockResolvedValueOnce(
        new Response(Buffer.from('%PDF-private'), {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        }),
      );
    const file = await service.download(token);
    expect(file).toEqual({
      bytes: Buffer.from('%PDF-private'),
      filename: 'formation_decoder.pdf',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(
        '/storage/v1/object/sign/digital-products/products/formation_decoder.pdf',
      ),
      expect.objectContaining({ body: JSON.stringify({ expiresIn: 60 }) }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      new URL(
        'https://example.supabase.co/storage/v1/object/sign/digital-products/products/formation_decoder.pdf?token=short',
      ),
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('access_token_hash=$1'),
      [expect.any(String)],
    );
  });

  it('uses a new Supabase secret key only in the apikey header', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    query.mockImplementation((sql: string) =>
      sql.includes('FROM purchases')
        ? [
            {
              id: 'purchase-id',
              storage_path: 'products/formation_decoder.pdf',
            },
          ]
        : [],
    );
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          signedURL:
            '/object/sign/digital-products/products/formation_decoder.pdf?token=short',
        }),
      } as Response)
      .mockResolvedValueOnce(
        new Response(Buffer.from('%PDF-private'), { status: 200 }),
      );
    await service.download('x'.repeat(43));
    const options = fetchMock.mock.calls[0][1] as RequestInit;
    expect(options.headers).toEqual({
      apikey: 'sb_secret_test',
      'Content-Type': 'application/json',
    });
  });

  it('does not consume a return code when its purchase is not ready', async () => {
    query.mockImplementation((sql: string) => {
      if (sql.includes('SELECT order_id FROM checkout_codes'))
        return [{ order_id: order.id }];
      if (sql.includes('FROM orders')) return [order];
      return [];
    });
    await expect(service.exchangeCode('x'.repeat(43))).rejects.toThrow(
      'Purchase is not ready.',
    );
    expect(
      query.mock.calls.some(([sql]) => sql.includes('SET used_at=now()')),
    ).toBe(false);
  });

  it('only confirms access when the existing token belongs to the paid purchase', async () => {
    await expect(
      service.recoverAccess('bad', 'x'.repeat(43)),
    ).rejects.toBeInstanceOf(BadRequestException);
    query.mockResolvedValueOnce([{ id: 'purchase-id' }]);
    await expect(
      service.recoverAccess(
        '11111111-1111-4111-8111-111111111111',
        'x'.repeat(43),
      ),
    ).resolves.toEqual({ success: true });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('p.access_token_hash=$2'),
      ['11111111-1111-4111-8111-111111111111', expect.any(String)],
    );
  });
});
