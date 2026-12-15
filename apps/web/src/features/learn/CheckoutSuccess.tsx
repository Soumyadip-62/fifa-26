'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { downloadPurchasedPdf, exchangeCheckoutCode, latestAccess, recoverAccess, saveAccess, StoreApiError, type Access } from '@/lib/api/store';

export function CheckoutSuccess() {
  const code = useSearchParams().get('code');
  const [access, setAccess] = useState<Access | null>(null);
  const [message, setMessage] = useState('Confirming your payment…');
  const exchangeStarted = useRef(false);
  async function download() {
    if (!access) return;
    try {
      await downloadPurchasedPdf(access.accessToken, `${access.productId}.pdf`);
    } catch (error) {
      if (error instanceof StoreApiError && error.status === 401) {
        try {
          await recoverAccess(access);
          await downloadPurchasedPdf(access.accessToken, `${access.productId}.pdf`);
          return;
        } catch { /* show the original access error */ }
      }
      setMessage(error instanceof StoreApiError && error.status === 503
        ? 'Your purchase is recorded, but private PDF storage is not configured yet. Please contact support.'
        : error instanceof Error ? error.message : 'Could not create your download link. Please retry.');
    }
  }
  useEffect(() => {
    if (!code) { const saved = latestAccess(); setAccess(saved); setMessage(saved ? '' : 'No recent purchase found on this device.'); return; }
    if (exchangeStarted.current) return;
    exchangeStarted.current = true;
    exchangeCheckoutCode(code).then((result) => {
      saveAccess(result); setAccess(result); setMessage('');
      window.history.replaceState(null, '', '/checkout/success');
    }).catch(() => setMessage('The return link expired or payment could not be confirmed. Check your library or contact support.'));
  }, [code]);
  return <main className="mx-auto max-w-xl px-4 py-16"><h1 className="text-3xl font-black">Payment confirmation</h1>
    {access ? <><p className="mt-4">Your guide is ready. This access link is saved in this browser for 30 days.</p><button type="button" onClick={download} className="mt-6 rounded-lg bg-primary px-5 py-3 font-bold text-primary-foreground">Download PDF</button><p className="mt-6"><Link className="underline" href="/my-library">View my library</Link></p>{message && <p role="status" className="mt-3">{message}</p>}</> : <p role="status" className="mt-4">{message}</p>}
  </main>;
}
