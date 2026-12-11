import Link from 'next/link';
import type { Brand } from '@/lib/types';

export default function BrandGrid({ brands }: { brands: Brand[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
      {brands.map((b) => (
        <li key={b.id}>
          <Link
            href={`/brand/${b.id}`}
            className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-indigo-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
          >
            <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{b.name}</span>
            <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {b.deviceCount === null ? 'Browse devices' : `${b.deviceCount.toLocaleString('en-US')} device${b.deviceCount === 1 ? '' : 's'}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
