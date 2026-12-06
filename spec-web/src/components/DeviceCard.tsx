'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { fetchDeviceCached } from '@/lib/api';
import { quickSpecs } from '@/lib/format';
import type { DeviceSummary } from '@/lib/types';
import CompareToggle from './CompareToggle';
import { DeviceImage, StatusBadge } from './ui';

type Spec = { label: string; value: string };

/**
 * Device card. The list endpoints only return name, image and status, so the 3 quick specs
 * are fetched from /api/device/:id the first time the card scrolls into view.
 */
export default function DeviceCard({ device, className = 'w-64 shrink-0' }: { device: DeviceSummary; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const [specs, setSpecs] = useState<Spec[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let alive = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        fetchDeviceCached(device.id)
          .then((detail) => alive && setSpecs(quickSpecs(detail)))
          .catch(() => alive && setFailed(true));
      },
      { rootMargin: '150px' },
    );
    observer.observe(el);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [device.id]);

  return (
    <article
      ref={ref}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      <Link href={`/device/${device.id}`} aria-label={device.name} className="absolute inset-0 z-0" />

      <div className="relative flex h-40 items-center justify-center bg-slate-50 p-4 dark:bg-slate-800/50">
        <DeviceImage src={device.image} name={device.name} className="h-full w-full" />
        <StatusBadge status={device.status} className="absolute left-3 top-3" />
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 text-slate-900 dark:text-slate-100">{device.name}</h3>
          {device.announced && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Announced {device.announced}</p>}
        </div>

        <ul className="flex min-h-[3.75rem] flex-wrap content-start gap-1.5" aria-label="Quick specs">
          {specs === null && !failed &&
            [0, 1, 2].map((i) => <li key={i} className="h-6 w-20 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" />)}
          {specs?.map((s) => (
            <li key={s.label} className="max-w-full truncate rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-slate-100">{s.value}</span> {s.label}
            </li>
          ))}
          {(failed || (specs && specs.length === 0)) && <li className="text-xs text-slate-400">Specs unavailable</li>}
        </ul>

        <div className="mt-auto flex items-center justify-between">
          <span className="text-xs text-slate-400">View specs →</span>
          <CompareToggle device={{ id: device.id, name: device.name, image: device.image }} />
        </div>
      </div>
    </article>
  );
}
