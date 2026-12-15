import Link from 'next/link';
import { ArrowUpRight, Clock3, FileText } from 'lucide-react';
import { Card } from '@/components/ui/card';
import type { Product } from '@/lib/api/store';
import { ProductCover } from './ProductCover';
import { guideDetails } from './product-content';

export function ProductCard({ product, priority = false }: { product: Product; priority?: boolean }) {
  const guide = guideDetails(product.slug);
  return <Card className="group flex h-full flex-col overflow-hidden rounded-2xl border-white/10 bg-[#101d19] p-3 shadow-[0_18px_50px_-38px_#000] transition-colors hover:border-lime-300/45 sm:p-4">
    <Link href={`/learn/${product.slug}`} aria-label={`View ${product.title}`} className="block overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-lime-300">
      <ProductCover slug={product.slug} title={product.title} priority={priority} sizes="(max-width: 640px) 80vw, (max-width: 1024px) 44vw, 270px" className="transition-transform duration-300 group-hover:scale-[1.025]" />
    </Link>
    <div className="flex flex-1 flex-col px-1 pb-1 pt-5">
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-lime-300">Digital football guide</p>
      <h3 className="mt-2 text-xl font-black leading-tight text-white">{product.title}</h3>
      <p className="mt-2 line-clamp-2 text-sm leading-6 text-[#a7b7ac]">{product.description}</p>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs font-medium text-[#a9bcaf]">
        {guide && <><span className="inline-flex items-center gap-1.5"><FileText className="size-3.5 text-lime-300" />{guide.pages} pages</span><span className="inline-flex items-center gap-1.5"><Clock3 className="size-3.5 text-lime-300" />{guide.readingTime}</span></>}
      </div>
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-white/10 pt-4"><strong className="text-2xl font-black text-white">₹{product.price_paise / 100}</strong><Link href={`/learn/${product.slug}`} className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-lime-300 px-4 text-sm font-extrabold text-[#122015] transition-colors hover:bg-lime-200 focus-visible:outline-2 focus-visible:outline-white">View guide<ArrowUpRight className="size-4" /></Link></div>
    </div>
  </Card>;
}
