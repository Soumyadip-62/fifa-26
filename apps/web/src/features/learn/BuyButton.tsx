'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Script from 'next/script';
import { Button } from '@/components/ui/button';
import { callbackUrl, createStoreOrder, saveAccess, verifyStorePayment, newRecoveryToken, savePendingPurchase, type StoreOrder } from '@/lib/api/store';

type Checkout = { open(): void; on(event: 'payment.failed', callback: (event: { error?: { description?: string } }) => void): void };
type CheckoutWindow = Window & { Razorpay?: new (options: Record<string, unknown>) => Checkout };

export function BuyButton({ productId, pricePaise }: { productId: string; pricePaise: number }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [prepared, setPrepared] = useState<{ order: StoreOrder; token: string } | null>(null);
  async function buy() {
    if (!email.trim()) { setMessage('Enter your email address.'); return; }
    const RazorpayCheckout = (window as CheckoutWindow).Razorpay;
    if (!RazorpayCheckout) { setMessage('Checkout is still loading.'); return; }
    setBusy(true); setMessage('');
    try {
      const token = newRecoveryToken();
      savePendingPurchase({ recoveryToken: token, productId });
      const order = await createStoreOrder(productId, email.trim(), token);
      savePendingPurchase({ recoveryToken: token, productId, orderId: order.orderId });
      setPrepared({ order, token }); setBusy(false);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Checkout failed.'); setBusy(false); }
  }
  function openCheckout() {
    const RazorpayCheckout = (window as CheckoutWindow).Razorpay;
    if (!prepared || !RazorpayCheckout) return;
    const { order, token } = prepared;
    setBusy(true);
    try {
      const checkout = new RazorpayCheckout({
        key: order.keyId, amount: order.amountPaise, currency: order.currency,
        name: 'NinetyPlus', description: order.productTitle,
        order_id: order.razorpayOrderId, prefill: { email: order.customerEmail },
        callback_url: callbackUrl(), redirect: true,
        handler: async (payment: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            const access = await verifyStorePayment(payment, token);
            if ('accessToken' in access) saveAccess(access);
            router.push(`/checkout/success?order=${encodeURIComponent(order.orderId)}`);
          } catch { router.push(`/checkout/success?order=${encodeURIComponent(order.orderId)}`); }
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      checkout.on('payment.failed', (event) => {
        setMessage(event.error?.description || 'Payment failed. Please retry.');
        setBusy(false);
      });
      checkout.open();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Checkout failed.'); setBusy(false); }
  }
  return <div className="space-y-3">
    <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" onReady={() => setReady(true)} onError={() => setMessage('Checkout could not load.')} />
    <label className="block text-sm font-medium" htmlFor={`email-${productId}`}>Email for this purchase</label>
    <input id={`email-${productId}`} type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="min-h-12 w-full rounded-xl border border-border bg-background px-4 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary" />
    {!prepared && <Button type="button" onClick={buy} disabled={!ready || busy} className="min-h-12 w-full px-6 text-sm font-extrabold uppercase tracking-wide sm:w-auto">{busy ? 'Opening checkout…' : `Buy now — ₹${pricePaise / 100}`}</Button>}
    {prepared && <div className="space-y-3 rounded-xl border border-border p-4">
      <p className="text-sm">Save this recovery key before paying. It restores this purchase if you close checkout, clear browser storage, or switch devices. Keep it private.</p>
      <input aria-label="Purchase recovery key" readOnly value={prepared.token} onFocus={event => event.target.select()} className="w-full rounded border border-border bg-background p-2 font-mono text-xs" />
      <a className="inline-block underline" download="ninetyplus-recovery.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(prepared.token)}`}>Save recovery key</a>
      <p className="text-xs text-muted-foreground">Access lasts 30 days after payment confirmation. Keep your recovery key so you can restore your purchase on another device.</p>
      <Button type="button" onClick={openCheckout} disabled={busy}>Continue to payment</Button>
    </div>}
    {message && <p role="status" className="text-sm text-destructive">{message}</p>}
  </div>;
}
