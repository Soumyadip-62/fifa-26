import { createHash, timingSafeEqual } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';

function secretMatches(actual: string, expected: string) {
  // Compare SHA-256 digests so the check is constant-time and does not
  // leak the expected secret's length (mirrors credentialMatches in
  // football.devices.ts).
  const actualHash = createHash('sha256').update(actual).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(actualHash, expectedHash);
}

export function assertAdminSecret(
  headers: Record<string, string | string[] | undefined>,
) {
  const expectedSecret = process.env.ADMIN_SECRET;

  if (!expectedSecret) {
    throw new UnauthorizedException('Administrative access is not configured');
  }

  const receivedSecret = headers['x-admin-secret'];
  const normalizedSecret = Array.isArray(receivedSecret)
    ? receivedSecret[0]
    : receivedSecret;

  if (
    typeof normalizedSecret !== 'string' ||
    !secretMatches(normalizedSecret, expectedSecret)
  ) {
    throw new UnauthorizedException('Invalid admin secret');
  }
}
