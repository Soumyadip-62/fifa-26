import { Body, Controller, Post } from '@nestjs/common';
import { PaymentsService } from './payments.service';

@Controller('api')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('create-order')
  createOrder(@Body() body: Record<string, unknown>) {
    return this.paymentsService.createOrder(body);
  }

  @Post('verify-payment')
  verifyPayment(@Body() body: Record<string, unknown>) {
    return this.paymentsService.verifyPayment(body);
  }
}
