'use client';

import { useCallback, useEffect, useState } from 'react';
import { completePendingPurchase, getOrderStatus, pendingPurchases, saveAccess, savePendingPurchase, type Access } from '@/lib/api/store';

export function PurchaseRecovery({ onAccess }: { onAccess: (access: Access) => void }) {
  const [key, setKey] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const restore = useCallback(async (token: string) => {
    const result = await getOrderStatus(token);
    if (result.status === 'paid') {
      saveAccess(result.access);
      completePendingPurchase(token);
      onAccess(result.access);
      return 'Your purchase is ready.';
    }
    if (result.status === 'refunded') {
      completePendingPurchase(token);
      return 'This purchase was refunded. Download access has ended.';
    }
    savePendingPurchase({ recoveryToken: token, productId: 'pending', orderId: result.orderId });
    return 'Payment confirmation is pending. We check saved purchases automatically. If you were charged, do not pay again.';
  }, [onAccess]);
  useEffect(() => {
    let active = true;
    let running = false;
    async function check() {
      if (running || document.hidden) return;
      running = true;
      try {
        for (const purchase of pendingPurchases()) {
          if (!active) break;
          try { const status = await restore(purchase.recoveryToken); if (active) setMessage(status); }
          catch { if (active) setMessage('We could not confirm a saved purchase yet. Keep your recovery key and try again shortly.'); }
        }
      } finally { running = false; }
    }
    void check();
    const timer = window.setInterval(() => { void check(); }, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [restore]);
  return <section className="mt-8 space-y-3 rounded-xl border border-border p-4" aria-label="Recover a purchase">
    <h2 className="font-bold">Recover a purchase</h2>
    <p className="text-sm text-muted-foreground">Closed checkout or using another device? Enter the private recovery key you saved before paying or received in your purchase email.</p>
    <form className="flex flex-wrap gap-3" onSubmit={async event => {
      event.preventDefault(); setBusy(true);
      try { setMessage(await restore(key.trim())); setKey(''); }
      catch (error) { setMessage(error instanceof Error ? error.message : 'Could not recover this purchase.'); }
      finally { setBusy(false); }
    }}>
      <label className="w-full text-sm" htmlFor="recovery-key">Recovery key</label>
      <input id="recovery-key" type="password" autoComplete="off" required minLength={43} maxLength={43} value={key} onChange={event => setKey(event.target.value)} className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3" />
      <button disabled={busy} type="submit" className="min-h-11 rounded-lg bg-primary px-4 font-bold text-primary-foreground">{busy ? 'Checking…' : 'Check purchase'}</button>
    </form>
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}

