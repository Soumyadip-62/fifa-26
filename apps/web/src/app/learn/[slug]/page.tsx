import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BookOpen, Check, Clock3, Download, FileText, ShieldCheck } from 'lucide-react';
import { getProduct, getProducts, StoreApiError } from '@/lib/api/store';
import { guideDetails } from '@/features/learn/product-content';
import { ProductCover } from '@/features/learn/ProductCover';
import { ProductCard } from '@/features/learn/ProductCard';
import { PreviewGallery } from '@/features/learn/PreviewGallery';
import { BuyButton } from '@/features/learn/BuyButton';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const product = await getProduct(slug);
    const guide = guideDetails(slug);
    return { title: `${product.title} | Football Guide`, description: guide?.introduction || product.description };
  } catch { return { title: 'Football guide' }; }
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let product;
  try { product = await getProduct(slug); } catch (error) { if (error instanceof StoreApiError && error.status === 404) notFound(); throw error; }
  const guide = guideDetails(slug);
  const related = await getProducts().then((items) => items.filter((item) => item.id !== product.id).slice(0, 3)).catch(() => []);
  return <main className="mx-auto w-full max-w-7xl space-y-16 px-4 pb-24 pt-7 sm:px-6 lg:px-8">
    <section className="relative overflow-hidden rounded-[28px] border border-[#294437] bg-[#0d211a] p-5 text-white sm:p-8 lg:p-12" aria-labelledby="product-title">
      <div className="pointer-events-none absolute -left-20 top-20 size-[320px] rounded-full bg-lime-400/10 blur-[90px]" />
      <div className="relative grid items-center gap-8 md:grid-cols-[minmax(240px,400px)_1fr] lg:gap-16">
        <div className="mx-auto w-full max-w-[300px] md:max-w-[400px]"><div className="learn-book-mockup"><ProductCover slug={product.slug} title={product.title} priority sizes="(max-width: 640px) 300px, 400px" className="shadow-[18px_22px_40px_-24px_#000]" /></div><div className="mt-5 flex items-center justify-center gap-3 text-[11px] font-extrabold uppercase tracking-[0.18em] text-lime-300"><span>Digital guide</span><span className="size-1 rounded-full bg-lime-300" /><span>PDF edition</span></div></div>
        <div className="max-w-[640px]">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-lime-300">NinetyPlus knowledge series</p>
          <h1 id="product-title" className="mt-4 text-[clamp(2.3rem,5vw,4.8rem)] font-black leading-[1.04] tracking-tight">{product.title}</h1>
          {guide && <p className="mt-4 text-xl font-bold text-[#d9edb3] sm:text-2xl">{guide.subtitle}</p>}
          <p className="mt-5 max-w-xl text-base leading-7 text-[#c5d5c9]">{product.description}</p>
          {guide && <p className="mt-2 max-w-xl text-sm leading-6 text-[#9fb5a7]">{guide.introduction}</p>}
          <div className="mt-7 flex flex-wrap gap-3 text-sm font-semibold text-[#d4e4d6]">
            {guide && <><span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/15 px-4"><FileText className="size-4 text-lime-300" />{guide.pages} pages</span><span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/15 px-4"><Clock3 className="size-4 text-lime-300" />{guide.readingTime}</span></>}
            <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/15 px-4"><Download className="size-4 text-lime-300" />Instant PDF</span>
          </div>
          <div className="mt-9 flex flex-wrap items-center gap-5 border-t border-white/10 pt-7"><div><span className="block text-xs font-semibold uppercase tracking-widest text-[#a8bbaa]">One-time purchase</span><strong className="mt-1 block text-4xl font-black text-white">₹{product.price_paise / 100}</strong></div><Link href="#purchase" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-lime-300 px-6 text-sm font-extrabold uppercase tracking-wide text-[#102016] hover:bg-lime-200">Get this guide<ArrowRight className="size-4" /></Link></div>
        </div>
      </div>
    </section>

    {guide && <section aria-labelledby="learn-outcomes-heading"><div className="max-w-2xl"><p className="text-xs font-bold uppercase tracking-[0.2em] text-lime-300">Your next match, clearer</p><h2 id="learn-outcomes-heading" className="mt-2 text-3xl font-black text-white sm:text-4xl">What you’ll learn</h2><p className="mt-3 text-sm leading-6 text-muted-foreground">Practical ideas you can spot and use while watching football.</p></div><div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{guide.outcomes.map((outcome) => <div key={outcome} className="flex min-h-20 items-start gap-3 rounded-2xl border border-white/10 bg-[#10221c] p-5"><span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-lime-300/15 text-lime-300"><Check className="size-4" /></span><span className="pt-1 text-sm font-semibold leading-6 text-[#e6eee8]">{outcome}</span></div>)}</div></section>}

    {guide && <section aria-labelledby="inside-heading" className="grid gap-8 rounded-[26px] border border-white/10 bg-[#101d19] p-6 sm:p-9 md:grid-cols-[minmax(200px,0.8fr)_1.2fr]"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-lime-300">The playbook</p><h2 id="inside-heading" className="mt-2 text-3xl font-black text-white sm:text-4xl">What’s Inside</h2><p className="mt-4 max-w-sm text-sm leading-7 text-[#aabbad]">A focused path from first idea to practical football understanding.</p><BookOpen className="mt-9 hidden size-20 text-lime-300/20 md:block" strokeWidth={1} /></div><ol className="grid gap-3 sm:grid-cols-2">{guide.chapters.map((chapter, index) => <li key={chapter} className="flex min-h-16 items-center gap-4 rounded-xl border border-white/10 bg-[#15271f] px-4 py-3"><span className="font-mono text-sm font-bold text-lime-300">{String(index + 1).padStart(2, '0')}</span><span className="text-sm font-semibold text-[#ecf5ed]">{chapter}</span></li>)}</ol></section>}

    {guide && <PreviewGallery previews={guide.previews} title={product.title} />}

    <section id="purchase" aria-labelledby="purchase-heading" className="scroll-mt-24 overflow-hidden rounded-[26px] border border-lime-300/25 bg-[#10251c] p-6 text-white sm:p-9">
      <div className="grid gap-7 sm:grid-cols-[110px_1fr] lg:grid-cols-[125px_1fr_320px] lg:items-center">
        <ProductCover slug={product.slug} title={product.title} sizes="125px" className="hidden w-[110px] sm:block lg:w-[125px]" />
        <div><p className="text-xs font-bold uppercase tracking-[0.2em] text-lime-300">Ready when you are</p><h2 id="purchase-heading" className="mt-2 text-2xl font-black sm:text-3xl">{product.title}</h2><p className="mt-3 text-sm text-[#afc1b3]">One payment. Instant access to a practical football guide.</p><div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-[#d3e2d6]"><span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-4 text-lime-300" />One-time purchase</span><span className="inline-flex items-center gap-1.5"><Download className="size-4 text-lime-300" />PDF download</span>{guide && <><span>{guide.pages} pages</span><span>{guide.readingTime}</span></>}</div></div>
        <div className="rounded-2xl border border-white/10 bg-[#0a1b14] p-5"><div className="mb-4 flex items-end justify-between"><span className="text-sm font-semibold text-[#b3c3b6]">Total today</span><strong className="text-3xl font-black">₹{product.price_paise / 100}</strong></div><BuyButton productId={product.id} pricePaise={product.price_paise} /><p className="mt-3 text-xs text-[#99ad9d]">Secure Test Mode checkout · instant access after verification</p></div>
      </div>
    </section>

    {related.length > 0 && <section aria-labelledby="related-heading" className="pb-2"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-lime-300">Keep learning</p><h2 id="related-heading" className="mt-2 text-3xl font-black text-white sm:text-4xl">Related guides</h2></div><Link href="/learn" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-lime-300 hover:underline">View all guides<ArrowRight className="size-4" /></Link></div><div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{related.map((item) => <ProductCard key={item.id} product={item} />)}</div></section>}
  </main>;
}
