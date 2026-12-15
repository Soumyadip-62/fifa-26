'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { Maximize2, X } from 'lucide-react';
import type { GuidePresentation } from './product-content';

export function PreviewGallery({ previews, title }: { previews: GuidePresentation['previews']; title: string }) {
  const modal = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState(0);
  if (!previews.length) return null;
  const selectedPreview = previews[selected] ?? previews[0]!;
  return <section aria-labelledby="preview-heading" className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-bold uppercase tracking-[0.2em] text-lime-300">A look inside</p><h2 id="preview-heading" className="mt-2 text-2xl font-black text-white sm:text-3xl">Take a Sneak Peek</h2></div>
      <p className="text-sm text-muted-foreground">Selected pages from the actual PDF</p>
    </div>
    <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 scrollbar-hide" aria-label={`${title} sample pages`}>
      {previews.map((preview, index) => <button key={preview.src} type="button" onClick={() => { setSelected(index); modal.current?.showModal(); }} aria-label={`Enlarge page ${preview.page}: ${preview.label}`} className="group w-[min(69vw,290px)] shrink-0 snap-start overflow-hidden rounded-2xl border border-white/10 bg-[#10221c] text-left transition-colors hover:border-lime-300/50 focus-visible:outline-2 focus-visible:outline-lime-300 sm:w-[290px]">
        <div className="relative aspect-[4/5] overflow-hidden"><Image src={preview.src} alt={`Page ${preview.page} preview from ${title}`} fill sizes="(max-width: 640px) 69vw, 290px" className="object-cover object-top transition-transform duration-300 group-hover:scale-[1.025]" /></div>
        <span className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-white"><span><span className="text-lime-300">Page {preview.page}</span> · {preview.label}</span><Maximize2 className="size-4 shrink-0 text-lime-300" aria-hidden="true" /></span>
      </button>)}
    </div>
    <dialog ref={modal} aria-label={`${title} sample page`} onClick={(event) => { if (event.target === modal.current) modal.current?.close(); }} className="max-h-[95vh] max-w-[min(96vw,850px)] overflow-auto rounded-2xl border border-white/15 bg-[#091713] p-3 text-white shadow-2xl backdrop:bg-black/85 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-4"><p className="text-sm font-semibold">Page {selectedPreview.page} · {selectedPreview.label}</p><button type="button" onClick={() => modal.current?.close()} aria-label="Close preview" className="flex size-11 items-center justify-center rounded-lg border border-white/20 hover:bg-white/10"><X className="size-5" /></button></div>
      <Image src={selectedPreview.src} alt={`Enlarged page ${selectedPreview.page} from ${title}`} width={810} height={1013} sizes="(max-width: 850px) 94vw, 810px" className="h-auto max-h-[82vh] w-auto max-w-full rounded-md object-contain" />
    </dialog>
  </section>;
}
