import Image from 'next/image';
import { cn } from '@/lib/utils/cn';
import { guideDetails } from './product-content';

export function ProductCover({ slug, title, className, priority = false, sizes = '(max-width: 640px) 80vw, 360px' }: {
  slug: string;
  title: string;
  className?: string;
  priority?: boolean;
  sizes?: string;
}) {
  const guide = guideDetails(slug);
  return <div className={cn('relative aspect-[3/4] overflow-hidden rounded-xl bg-[#10251e]', className)}>
    {guide ? <Image src={guide.cover} alt={`${title} ebook cover`} fill sizes={sizes} priority={priority} className="object-cover" />
      : <div className="flex h-full flex-col justify-between bg-gradient-to-br from-[#18392d] to-[#071714] p-6 text-white"><span className="text-xs font-bold uppercase tracking-widest text-lime-300">NinetyPlus guide</span><strong className="text-2xl leading-tight">{title}</strong><span className="text-xs uppercase tracking-widest text-lime-300">Learn football</span></div>}
  </div>;
}
