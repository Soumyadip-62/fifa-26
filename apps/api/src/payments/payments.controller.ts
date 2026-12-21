import { Body, Controller, Ip, Post } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { assertRateLimit } from '../common/rate-limit';

@Controller('api')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('create-order')
  createOrder(@Ip() ip: string, @Body() body: Record<string, unknown>) {
    assertRateLimit('support-create-order', ip, 10);
    return this.paymentsService.createOrder(body);
  }

  @Post('verify-payment')
  verifyPayment(@Ip() ip: string, @Body() body: Record<string, unknown>) {
    assertRateLimit('support-verify-payment', ip, 20);
    return this.paymentsService.verifyPayment(body);
  }
}
