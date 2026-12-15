import { createHmac } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import Razorpay from 'razorpay';
import { StoreService } from './store.service';

jest.mock('razorpay', () => jest.fn());

describe('payment safety regressions', () => {
  const order = {
    id: '11111111-1111-4111-8111-111111111111',
    customer_email: 'buyer@example.com',
    amount_paise: 4900,
    currency: 'INR',
    status: 'created',
    razorpay_order_id: 'order_test',
  };
  const payment = {
    id: 'pay_test',
    order_id: 'order_test',
    amount: 4900,
    currency: 'INR',
    status: 'authorized',
  };
  let query: jest.Mock;
  let service: StoreService;

  beforeEach(() => {
    process.env.RAZORPAY_KEY_ID = 'rzp_test_fake';
    process.env.RAZORPAY_KEY_SECRET = 'secret';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook-secret';
    (Razorpay as unknown as jest.Mock).mockImplementation(() => ({
      payments: { fetch: jest.fn().mockResolvedValue(payment) },
    }));
    query = jest
      .fn()
      .mockImplementation((sql: string) =>
        sql.includes('FROM orders') ? [order] : [],
      );
    service = new StoreService({
      query,
      transaction: async (
        work: (manager: { query: jest.Mock }) => Promise<unknown>,
      ) => work({ query }),
    } as unknown as DataSource);
  });

  it('reports authorized payments as pending instead of failing a paid-buyer return', async () => {
    const signature = createHmac('sha256', 'secret')
      .update('order_test|pay_test')
      .digest('hex');
    await expect(
      service.verify({
        razorpay_order_id: 'order_test',
        razorpay_payment_id: 'pay_test',
        razorpay_signature: signature,
      }),
    ).resolves.toMatchObject({ status: 'pending', orderId: order.id });
  });

  it('does not claim an unowned purchase using only a UUID and a new token', async () => {
    await expect(
      service.recoverAccess(order.id, 'x'.repeat(43)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(
      query.mock.calls.some(([sql]: [string]) =>
        sql.startsWith('UPDATE purchases'),
      ),
    ).toBe(false);
  });
});
