'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { downloadPurchasedPdf, exchangeCheckoutCode, latestAccess, saveAccess, type Access } from '@/lib/api/store';
import { PurchaseRecovery } from './PurchaseRecovery';

export function CheckoutSuccess() {
  const params = useSearchParams();
  const code = params.get('code');
  const pending = params.has('pending') || params.has('order');
  const [access, setAccess] = useState<Access | null>(null);
  const [message, setMessage] = useState('Checking payment confirmation…');
  const exchangeStarted = useRef(false);
  const accessReady = useRef(false);
  const acceptAccess = useCallback((result: Access) => { accessReady.current = true; setAccess(result); setMessage(''); }, []);
  async function download() {
    if (!access) return;
    try { await downloadPurchasedPdf(access.accessToken, access.productId + '.pdf'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Download is temporarily unavailable. Please retry.'); }
  }
  useEffect(() => {
    if (!code) {
      const saved = pending ? null : latestAccess();
      setAccess(saved);
      setMessage(saved ? '' : 'Your payment may still be processing. Check your saved purchase below or visit your library. If you were charged, do not pay again.');
      return;
    }
    if (exchangeStarted.current) return;
    exchangeStarted.current = true;
    exchangeCheckoutCode(code).then(result => {
      if ('accessToken' in result) { saveAccess(result); acceptAccess(result); }
      else if (!accessReady.current) setMessage('Checking your saved purchase. A pending confirmation does not mean the payment failed.');
      window.history.replaceState(null, '', '/checkout/success');
    }).catch(() => { if (!accessReady.current) setMessage('The return link is unavailable. Recover using your saved key below or check your library. Do not pay again if you were charged.'); });
  }, [code, pending, acceptAccess]);
  return <section className="mx-auto max-w-xl px-4 py-16">
    <h1 className="text-3xl font-black">Payment confirmation</h1>
    {access && <><p className="mt-4">Your guide is ready. Access lasts 30 days from payment confirmation.</p><button type="button" onClick={download} className="mt-6 rounded-lg bg-primary px-5 py-3 font-bold text-primary-foreground">Download PDF</button></>}
    {message && <p role="status" className="mt-4">{message}</p>}
    <p className="mt-6"><Link className="underline" href="/my-library">View my library</Link></p>
    <PurchaseRecovery onAccess={acceptAccess} />
  </section>;
}
