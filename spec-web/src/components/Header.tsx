'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NAV_TABS } from '@/lib/category';
import { useCompare } from '@/context/CompareContext';
import SearchBox from './SearchBox';

function isActive(href: string, pathname: string) {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Tabs({ className = '' }: { className?: string }) {
  const pathname = usePathname();
  const { items } = useCompare();
  return (
    <>
      {NAV_TABS.map((tab) => {
        const active = isActive(tab.href, pathname);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? 'page' : undefined}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${className} ${
              active
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
            {tab.href === '/compare' && items.length > 0 && (
              <span className={`rounded-full px-1.5 text-xs font-bold ${active ? 'bg-white/25 text-white' : 'bg-indigo-600 text-white'}`}>
                {items.length}
              </span>
            )}
          </Link>
        );
      })}
    </>
  );
}

export default function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/85 backdrop-blur dark:border-slate-800 dark:bg-slate-950/85">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 md:h-16 md:gap-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-lg font-extrabold tracking-tight" aria-label="SpecGrid home">
          <svg viewBox="0 0 32 32" className="h-7 w-7 text-indigo-600" aria-hidden="true">
            <rect x="3" y="3" width="11" height="11" rx="3" fill="currentColor" opacity=".4" />
            <rect x="18" y="3" width="11" height="11" rx="3" fill="currentColor" />
            <rect x="3" y="18" width="11" height="11" rx="3" fill="currentColor" />
            <rect x="18" y="18" width="11" height="11" rx="3" fill="currentColor" opacity=".4" />
          </svg>
          <span>
            Spec<span className="text-indigo-600">Grid</span>
          </span>
        </Link>

        <nav aria-label="Categories" className="hidden items-center gap-1 md:flex">
          <Tabs />
        </nav>

        <div className="ml-auto w-full max-w-md">
          <SearchBox />
        </div>
      </div>

      <nav aria-label="Categories" className="no-scrollbar flex h-11 items-center gap-1 overflow-x-auto border-t border-slate-100 px-4 md:hidden dark:border-slate-900">
        <Tabs />
      </nav>
    </header>
  );
}
