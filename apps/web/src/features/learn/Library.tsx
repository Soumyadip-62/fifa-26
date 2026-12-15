'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { downloadPurchasedPdf, getLibrary, savedTokens, StoreApiError, type LibraryItem } from '@/lib/api/store';
import { ProductCover } from './ProductCover';
import { PurchaseRecovery } from './PurchaseRecovery';

export function Library() {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [message, setMessage] = useState('Loading your guides…');
  const refresh = useCallback(() => {
    const stored = savedTokens();
    if (!stored.length) { setMessage('No guides saved on this device yet.'); return; }
    getLibrary(stored).then((result) => { setItems(result); setMessage(result.length ? '' : 'Your saved access has expired.'); }).catch(() => setMessage('Could not load your library. Please try again.'));
  }, []);
  useEffect(refresh, [refresh]);
  async function download(item: LibraryItem) {
    try { await downloadPurchasedPdf(item.accessToken, `${item.slug}.pdf`); }
    catch (error) { setMessage(error instanceof StoreApiError && error.status === 503
      ? 'Private PDF storage is not configured yet. Please contact support.'
      : error instanceof Error ? error.message : 'Could not create your download link. Please retry.'); }
  }
  return <main className="mx-auto max-w-6xl px-4 pb-20 pt-10 text-white sm:px-6"><p className="text-xs font-bold uppercase tracking-[0.2em] text-lime-300">Your football shelf</p><h1 className="mt-2 text-4xl font-black">My library</h1><p className="mt-3 text-sm text-muted-foreground">Guides purchased in this browser appear here while their access token is valid.</p>
    {message && <p role="status" className="mt-6">{message}</p>}
    <div className="mt-7 grid gap-4 sm:grid-cols-2">{items.map((item) => <article key={item.purchaseId} className="grid grid-cols-[90px_1fr] gap-4 rounded-2xl border border-white/10 bg-[#10221b] p-4 sm:grid-cols-[110px_1fr]"><ProductCover slug={item.slug} title={item.title} sizes="110px" /><div className="flex flex-col"><p className="text-[11px] font-bold uppercase tracking-widest text-lime-300">Purchased guide</p><h2 className="mt-2 text-lg font-black leading-tight">{item.title}</h2><p className="mt-2 text-xs text-muted-foreground">Purchased {new Date(item.purchasedAt).toLocaleDateString()}</p><div className="mt-auto flex flex-wrap items-center gap-3 pt-4"><button type="button" className="min-h-10 rounded-lg bg-lime-300 px-4 text-xs font-extrabold uppercase text-[#102016]" onClick={() => download(item)}>Download PDF</button><Link className="text-xs font-semibold text-lime-300 hover:underline" href={`/learn/${item.slug}`}>Guide details</Link></div></div></article>)}</div>
    <PurchaseRecovery onAccess={refresh} />
    <Link className="mt-8 inline-block underline" href="/learn">Browse more guides</Link>
  </main>;
}
