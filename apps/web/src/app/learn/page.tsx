import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowDownRight, BookOpen, Clock3, Download } from 'lucide-react';
import { getProducts } from '@/lib/api/store';
import { ProductCover } from '@/features/learn/ProductCover';
import { ProductCard } from '@/features/learn/ProductCard';

export const metadata: Metadata = {
  title: 'Football Guides',
  description: 'Quick visual football guides from NinetyPlus. Learn formations, offside, referee decisions and matchday tactics.',
};

export default async function LearnPage() {
  let products;
  try { products = await getProducts(); } catch { return <main className="mx-auto max-w-6xl px-4 py-12"><h1 className="text-3xl font-bold">Football Guides</h1><p className="mt-4">The store is temporarily unavailable. Please try again soon.</p></main>; }
  return <main className="mx-auto w-full max-w-7xl overflow-hidden px-4 pb-20 pt-7 sm:px-6 lg:px-8">
    <section className="relative overflow-hidden rounded-[28px] border border-[#335346] bg-[#0d211a] px-6 py-12 text-white sm:px-10 md:min-h-[480px] md:py-16 lg:px-16" aria-labelledby="learn-heading">
      <div className="pointer-events-none absolute -right-16 -top-24 size-[390px] rounded-full bg-[#5ed88c]/10 blur-[90px]" />
      <div className="learn-hero-field pointer-events-none absolute inset-0" />
      <div className="relative z-10 max-w-[610px]">
        <p className="inline-flex items-center gap-2 rounded-full border border-lime-300/30 bg-lime-300/10 px-4 py-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-lime-300"><BookOpen className="size-4" /> NinetyPlus knowledge series</p>
        <h1 id="learn-heading" className="mt-8 max-w-xl text-[clamp(2.6rem,5vw,4.7rem)] font-black leading-[1.02] tracking-tight">Learn Football.<br /><span className="text-lime-300">Understand the Game.</span></h1>
        <p className="mt-6 max-w-lg text-base leading-7 text-[#b7cdbd] sm:text-lg">Quick visual guides for football fans who want to understand more.</p>
        <div className="mt-8 flex flex-wrap gap-4 text-xs font-semibold text-[#d5e5d7] sm:gap-6"><span className="inline-flex items-center gap-2"><Clock3 className="size-4 text-lime-300" />Short, focused reads</span><span className="inline-flex items-center gap-2"><Download className="size-4 text-lime-300" />Instant PDF access</span></div>
        <Link href="#guides" className="mt-9 inline-flex min-h-12 items-center gap-2 rounded-xl bg-lime-300 px-6 text-sm font-extrabold uppercase tracking-wide text-[#102016] transition-colors hover:bg-lime-200">Explore guides <ArrowDownRight className="size-5" /></Link>
      </div>
      <div className="pointer-events-none absolute -bottom-16 right-0 hidden h-[420px] w-[47%] md:block" aria-hidden="true">
        <div className="absolute bottom-3 left-[2%] w-[40%] -rotate-12 opacity-75"><ProductCover slug="offside-finally-explained" title="Offside, Finally Explained" sizes="240px" /></div>
        <div className="absolute bottom-3 right-[4%] w-[40%] rotate-10 opacity-75"><ProductCover slug="youre-the-manager" title="You're the Manager!" sizes="240px" /></div>
        <div className="absolute bottom-8 left-[29%] z-10 w-[43%] -rotate-2 shadow-2xl"><ProductCover slug="formation-decoder" title="Formation Decoder" sizes="270px" /></div>
      </div>
    </section>

    <section id="guides" className="scroll-mt-28 pt-14 sm:pt-16" aria-labelledby="guides-heading">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-lime-300">The collection</p><h2 id="guides-heading" className="mt-2 text-3xl font-black text-white sm:text-4xl">Find your next football insight</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Short guides to see the game more clearly, from formations and rules to matchday decisions.</p></div><span className="text-sm font-semibold text-[#a9b9ad]">{products.length} digital guides</span></div>
      {products.length ? <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{products.map((product, index) => <ProductCard key={product.id} product={product} priority={index < 2} />)}</div> : <p className="mt-8 rounded-xl border border-border p-8">No guides are available right now.</p>}
    </section>
  </main>;
}
