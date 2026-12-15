import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Ip,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request, Response } from 'express';
import { StoreService } from './store.service';

@Controller()
export class StoreController {
  constructor(private readonly store: StoreService) {}

  @Get('products')
  products() {
    return this.store.products();
  }

  @Get('products/:slug')
  product(@Param('slug') slug: string) {
    return this.store.product(slug);
  }

  @Post('payments/create-order')
  async createOrder(@Body() body: Record<string, unknown>, @Ip() ip: string) {
    await this.store.limit('create-order', ip, 10);
    return this.store.createOrder(body);
  }

  @Post('payments/verify')
  async verify(@Body() body: Record<string, unknown>, @Ip() ip: string) {
    await this.store.limit('verify', ip, 20);
    return this.store.verify(body);
  }

  @Post('payments/webhook')
  @HttpCode(200)
  webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature?: string,
  ) {
    return this.store.webhook(request.rawBody ?? Buffer.alloc(0), signature);
  }

  @Post('payments/status')
  @HttpCode(200)
  async status(
    @Body() body: Record<string, unknown>,
    @Ip() ip: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader('Cache-Control', 'private, no-store');
    await this.store.limit('status', ip, 30);
    return this.store.orderStatus(body?.recoveryToken);
  }

  @Post('payments/callback')
  async callback(
    @Body() body: Record<string, unknown>,
    @Res() response: Response,
  ) {
    const base = process.env.APP_BASE_URL || process.env.FRONTEND_URL;
    if (!base)
      return response
        .status(503)
        .send('Checkout return URL is not configured.');
    try {
      const code = await this.store.callback(body);
      return response.redirect(
        303,
        `${base.replace(/\/$/, '')}/checkout/success?code=${encodeURIComponent(code)}`,
      );
    } catch {
      return response.redirect(
        303,
        `${base.replace(/\/$/, '')}/checkout/success?pending=1`,
      );
    }
  }

  @Post('payments/exchange-code')
  async exchange(@Body() body: Record<string, unknown>, @Ip() ip: string) {
    await this.store.limit('exchange', ip, 20);
    return this.store.exchangeCode(body?.code);
  }

  @Post('purchases/library')
  async library(@Body() body: Record<string, unknown>, @Ip() ip: string) {
    await this.store.limit('library', ip, 30);
    return this.store.library(body?.tokens);
  }

  @Post('purchases/recover-access')
  async recoverAccess(@Body() body: Record<string, unknown>, @Ip() ip: string) {
    await this.store.limit('recover-access', ip, 10);
    return this.store.recoverAccess(body?.purchaseId, body?.accessToken);
  }

  @Post('purchases/download')
  async download(
    @Body() body: Record<string, unknown>,
    @Ip() ip: string,
    @Res() response: Response,
  ) {
    await this.store.limit('download', ip, 30);
    const { bytes, filename } = await this.store.download(body?.token);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    response.setHeader('Cache-Control', 'private, no-store, max-age=0');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    return response.send(bytes);
  }
}
