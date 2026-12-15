import { Suspense } from 'react';
import { CheckoutSuccess } from '@/features/learn/CheckoutSuccess';
export default function SuccessPage() { return <Suspense fallback={<p className="p-8">Confirming payment…</p>}><CheckoutSuccess /></Suspense>; }
