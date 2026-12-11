'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MAX_COMPARE, useCompare } from '@/context/CompareContext';
import { DeviceImage } from './ui';

/** Floating bar shown while devices are selected. The Compare button unlocks at 2 devices. */
export default function CompareBar() {
  const { items, remove, clear, notice } = useCompare();
  const pathname = usePathname();

  if (items.length === 0 || pathname.startsWith('/compare')) return null;

  const canCompare = items.length >= 2;
  const href = `/compare?ids=${items.map((i) => encodeURIComponent(i.id)).join(',')}`;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 px-4">
      <div className="pointer-events-auto mx-auto flex max-w-3xl flex-col gap-2 rounded-2xl bg-slate-900 p-3 text-white shadow-2xl ring-1 ring-white/10 dark:bg-slate-800">
        {notice && (
          <p role="status" className="rounded-lg bg-amber-400/15 px-3 py-1.5 text-xs font-medium text-amber-200">
            {notice}
          </p>
        )}
        <div className="flex items-center gap-3">
          <ul className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
            {items.map((item) => (
              <li key={item.id} className="relative shrink-0">
                <DeviceImage src={item.image} name={item.name} className="h-12 w-12 rounded-lg bg-white p-1 text-lg" />
                <button
                  type="button"
                  onClick={() => remove(item.id)}
                  aria-label={`Remove ${item.name} from comparison`}
                  className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-slate-600 text-xs leading-none hover:bg-red-500"
                >
                  ×
                </button>
              </li>
            ))}
            {items.length < MAX_COMPARE && (
              <li className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-dashed border-white/30 text-lg text-white/40" aria-hidden="true">
                +
              </li>
            )}
          </ul>

          <div className="shrink-0 text-right">
            <p className="text-xs text-slate-300">
              {items.length}/{MAX_COMPARE} selected
            </p>
            {!canCompare && <p className="text-[11px] text-slate-400">Add one more</p>}
          </div>

          <button type="button" onClick={clear} className="shrink-0 rounded-full px-2 py-1 text-xs text-slate-300 hover:text-white">
            Clear
          </button>

          {canCompare ? (
            <Link href={href} className="shrink-0 rounded-full bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400">
              Compare
            </Link>
          ) : (
            <span aria-disabled="true" className="shrink-0 cursor-not-allowed rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white/40">
              Compare
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
