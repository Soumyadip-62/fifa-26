import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { StoreController } from './store.controller';
import { StoreService } from './store.service';
import { PurchaseEmailService } from './purchase-email.service';

@Module({
  controllers: [PaymentsController, StoreController],
  providers: [PaymentsService, StoreService, PurchaseEmailService],
})
export class PaymentsModule {}
