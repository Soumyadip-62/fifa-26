import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

function loadEnvFile() {
  const envFilePath = [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), 'apps/api/.env'),
  ].find((filePath) => existsSync(filePath));

  if (!envFilePath) {
    return;
  }

  const envFile = readFileSync(envFilePath, 'utf8');

  for (const line of envFile.split(/\r?\n/)) {
    const trimmedLine = line.trim();

    if (!trimmedLine || trimmedLine.startsWith('#')) {
      continue;
    }

    const separatorIndex = trimmedLine.indexOf('=');

    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmedLine.slice(0, separatorIndex).trim();
    const value = trimmedLine.slice(separatorIndex + 1).trim();

    process.env[key] ??= value;
  }
}

async function bootstrap() {
  loadEnvFile();

  const app = await NestFactory.create(AppModule, { rawBody: true });
  const frontendUrl = process.env.FRONTEND_URL?.replace(/\/+$/, '');
  const isProduction = process.env.NODE_ENV === 'production';

  // Behind Render's proxy, req.ip is the proxy unless trust proxy is on;
  // rate limiters key on req.ip, so this keeps limits per client. Only
  // the first proxy hop is trusted, so clients cannot spoof
  // x-forwarded-for beyond it.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);

  // Helmet-equivalent security headers without an extra dependency.
  // This API serves JSON only, so a deny-all CSP is safe here.
  app.use(
    (
      _request: unknown,
      response: { setHeader(name: string, value: string): void },
      next: () => void,
    ) => {
      response.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      );
      response.setHeader('X-Content-Type-Options', 'nosniff');
      response.setHeader('X-Frame-Options', 'DENY');
      response.setHeader('Referrer-Policy', 'no-referrer');
      response.setHeader(
        'Permissions-Policy',
        'camera=(), microphone=(), geolocation=()',
      );
      if (isProduction) {
        response.setHeader(
          'Strict-Transport-Security',
          'max-age=31536000; includeSubDomains',
        );
      }
      next();
    },
  );

  app.enableCors({
    origin: [
      // Local dev origins are never trusted in production.
      ...(isProduction
        ? []
        : [
            'http://localhost:14000',
            'http://127.0.0.1:14000',
            'http://localhost:3000',
            'http://127.0.0.1:3000',
          ]),
      'https://fifa-26-web.vercel.app',
      'https://www.wccompanion.online',
      frontendUrl,
    ].filter(Boolean),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
  });

  await app.listen(process.env.PORT ?? 3001);
}
void bootstrap();
