'use client';

import { useRef, type ReactNode } from 'react';

/** Horizontal scroll-snap row with prev/next buttons on larger screens (touch scrolling on phones). */
export default function Slider({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) => {
    const el = track.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' });
  };

  const arrow =
    'hidden h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 md:flex dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';

  return (
    <section className="mt-10">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => scroll(-1)} aria-label={`Scroll ${title} left`} className={arrow}>
            ‹
          </button>
          <button type="button" onClick={() => scroll(1)} aria-label={`Scroll ${title} right`} className={arrow}>
            ›
          </button>
        </div>
      </div>
      <div ref={track} className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 [&>*]:snap-start">
        {children}
      </div>
    </section>
  );
}
