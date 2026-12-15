import { createHmac } from 'node:crypto';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import Razorpay from 'razorpay';
import { PaymentsService } from './payments.service';

jest.mock('razorpay', () =>
  jest.fn().mockImplementation(() => ({
    orders: { create: jest.fn() },
  })),
);

describe('PaymentsService', () => {
  const service = new PaymentsService();
  const secret = 'test_secret';

  beforeEach(() => {
    process.env.RAZORPAY_KEY_ID = 'test_key';
    process.env.RAZORPAY_KEY_SECRET = secret;
    jest.clearAllMocks();
  });

  it('rejects amounts below 100 paise', async () => {
    await expect(service.createOrder({ amount: 99 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('creates an order and verifies only its matching payment signature', async () => {
    const create = jest.fn().mockResolvedValue({
      id: 'order_test',
      amount: 100,
      currency: 'INR',
    });
    (Razorpay as unknown as jest.Mock).mockImplementation(() => ({
      orders: { create },
    }));

    const order = await service.createOrder({ amount: 100, currency: 'INR' });
    expect(create).toHaveBeenCalledWith({
      amount: 100,
      currency: 'INR',
      receipt: expect.stringMatching(/^np_[a-f0-9-]{36}$/) as string,
    });
    const payment = {
      razorpay_order_id: order.order_id,
      razorpay_payment_id: 'pay_test',
      order_token: order.order_token,
      razorpay_signature: createHmac('sha256', secret)
        .update('order_test|pay_test')
        .digest('hex'),
    };
    expect(service.verifyPayment(payment)).toEqual({ success: true });
    expect(() =>
      service.verifyPayment({ ...payment, razorpay_signature: '0'.repeat(64) }),
    ).toThrow(BadRequestException);
    expect(() =>
      service.verifyPayment({ ...payment, razorpay_order_id: 'order_other' }),
    ).toThrow(BadRequestException);
  });

  it('rejects missing verification fields', () => {
    expect(() => service.verifyPayment({})).toThrow(BadRequestException);
  });

  it('maps provider authentication errors to 401', async () => {
    (Razorpay as unknown as jest.Mock).mockImplementation(() => ({
      orders: { create: jest.fn().mockRejectedValue({ statusCode: 401 }) },
    }));
    await expect(service.createOrder({ amount: 100 })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
