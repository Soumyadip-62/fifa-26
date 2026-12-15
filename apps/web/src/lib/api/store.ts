import { apiUrl } from './config';

export type Product = { id: string; slug: string; title: string; description: string; price_paise: number; currency: string };
export type StoreOrder = { orderId: string; razorpayOrderId: string; keyId: string; amountPaise: number; currency: string; productTitle: string; productSlug: string; customerEmail: string };
export type Access = { accessToken: string; purchaseId: string; productId: string; expiresInDays: number };
export type LibraryItem = { purchaseId: string; productId: string; slug: string; title: string; purchasedAt: string; downloadCount: number; accessToken: string };

export class StoreApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(apiUrl(path), { cache: 'no-store', ...init });
  if (!response.ok) {
    const data = await response.json().catch(() => ({})) as { message?: string };
    throw new StoreApiError(data.message || 'The store is temporarily unavailable.', response.status);
  }
  return response.json() as Promise<T>;
}

const post = <T>(path: string, body: object) => request<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const getProducts = () => request<Product[]>('/products');
export const getProduct = (slug: string) => request<Product>(`/products/${encodeURIComponent(slug)}`);
export const createStoreOrder = (productId: string, customerEmail: string) => post<StoreOrder>('/payments/create-order', { productId, customerEmail });
export const verifyStorePayment = (payment: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => post<Access>('/payments/verify', payment);
export const exchangeCheckoutCode = (code: string) => post<Access>('/payments/exchange-code', { code });
export const getLibrary = (tokens: string[]) => post<LibraryItem[]>('/purchases/library', { tokens });
export async function downloadPurchasedPdf(token: string, filename: string) {
  const response = await fetch(apiUrl('/purchases/download'), {
    method: 'POST', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({})) as { message?: string };
    throw new StoreApiError(data.message || 'Download is temporarily unavailable.', response.status);
  }
  const objectUrl = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
}
export const recoverAccess = (access: Access) => post<{ success: boolean }>('/purchases/recover-access', access);
export const callbackUrl = () => apiUrl('/payments/callback');

const KEY = 'wccompanion-purchase-tokens';
export function savedTokens(): string[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]') as string[]; } catch { return []; }
}
export function saveAccess(access: Access) {
  const tokens = [access.accessToken, ...savedTokens().filter((token) => token !== access.accessToken)].slice(0, 20);
  localStorage.setItem(KEY, JSON.stringify(tokens));
  sessionStorage.setItem('wccompanion-latest-purchase', JSON.stringify(access));
}
export function latestAccess(): Access | null {
  try { return JSON.parse(sessionStorage.getItem('wccompanion-latest-purchase') || 'null') as Access | null; } catch { return null; }
}
