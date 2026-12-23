import { randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import Razorpay from 'razorpay';

// Support payments are tips, not product purchases: cap the
// client-chosen amount so this legacy flow can never move large sums.
export const MAX_SUPPORT_AMOUNT_PAISE = 500_000; // ₹5,000

function matchesSignature(actual: string, expected: string) {
  if (!/^[a-f0-9]{64}$/i.test(actual)) return false;
  return timingSafeEqual(
    Buffer.from(actual, 'hex'),
    Buffer.from(expected, 'hex'),
  );
}

@Injectable()
export class PaymentsService {
  private credentials() {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
      throw new InternalServerErrorException(
        'Payment provider is not configured.',
      );
    }
    return { keyId, keySecret };
  }

  async createOrder(body: Record<string, unknown>) {
    const { amount, currency = 'INR' } = body ?? {};
    if (!Number.isSafeInteger(amount) || (amount as number) < 100) {
      throw new BadRequestException('Amount must be at least 100 paise.');
    }
    if ((amount as number) > MAX_SUPPORT_AMOUNT_PAISE) {
      throw new BadRequestException(
        `Amount must be at most ${MAX_SUPPORT_AMOUNT_PAISE} paise.`,
      );
    }
    if (currency !== 'INR') {
      throw new BadRequestException('Currency must be INR.');
    }

    const { keyId, keySecret } = this.credentials();
    try {
      const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
      const order = await razorpay.orders.create({
        amount: amount as number,
        currency: 'INR',
        receipt: `np_${randomUUID()}`,
      });
      const orderToken = createHmac('sha256', keySecret)
        .update(order.id)
        .digest('hex');
      return {
        order_id: order.id,
        amount: order.amount,
        currency: order.currency,
        order_token: orderToken,
      };
    } catch (error) {
      const status = Number(
        (error as { statusCode?: number | string })?.statusCode,
      );
      if (status === 401 || status === 403) {
        throw new UnauthorizedException(
          'Payment provider authentication failed.',
        );
      }
      throw new InternalServerErrorException('Could not create payment order.');
    }
  }

  async verifyPayment(body: Record<string, unknown>) {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      order_token,
    } = body ?? {};
    if (
      typeof razorpay_order_id !== 'string' ||
      !razorpay_order_id ||
      typeof razorpay_payment_id !== 'string' ||
      !razorpay_payment_id ||
      typeof razorpay_signature !== 'string' ||
      !razorpay_signature ||
      typeof order_token !== 'string' ||
      !order_token
    ) {
      throw new BadRequestException('Missing payment verification fields.');
    }

    const { keyId, keySecret } = this.credentials();
    const expectedOrderToken = createHmac('sha256', keySecret)
      .update(razorpay_order_id)
      .digest('hex');
    const expectedSignature = createHmac('sha256', keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (
      !matchesSignature(order_token, expectedOrderToken) ||
      !matchesSignature(razorpay_signature, expectedSignature)
    ) {
      throw new BadRequestException('Payment signature verification failed.');
    }

    // A valid signature only proves the checkout completed; confirm with
    // Razorpay that the payment was actually captured, for this order,
    // in INR, and within the support cap before reporting success.
    let payment: {
      status?: string;
      amount?: number | string;
      currency?: string;
      order_id?: string;
    };
    try {
      const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
      payment = await razorpay.payments.fetch(razorpay_payment_id);
    } catch {
      throw new InternalServerErrorException(
        'Could not confirm payment with the provider.',
      );
    }
    const capturedAmount = Number(payment.amount);
    if (
      payment.status !== 'captured' ||
      payment.order_id !== razorpay_order_id ||
      payment.currency !== 'INR' ||
      !Number.isSafeInteger(capturedAmount) ||
      capturedAmount < 100 ||
      capturedAmount > MAX_SUPPORT_AMOUNT_PAISE
    ) {
      throw new BadRequestException('Payment was not captured as expected.');
    }
    return { success: true };
  }
}
