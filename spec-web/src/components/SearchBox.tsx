'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api, errorMessage } from '@/lib/api';
import type { DeviceSummary } from '@/lib/types';
import { DeviceImage, StatusBadge } from './ui';

type State = 'idle' | 'loading' | 'done' | 'error';

/** Instant search: debounced calls to /api/search with a dropdown of thumbnails and status badges. */
export default function SearchBox() {
  const router = useRouter();
  const boxRef = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<DeviceSummary[]>([]);
  const [state, setState] = useState<State>('idle');
  const [error, setError] = useState('');
  const [active, setActive] = useState(-1);

  const term = q.trim();
  const showPanel = open && term.length >= 2;

  useEffect(() => {
    if (term.length < 2) {
      setResults([]);
      setState('idle');
      return;
    }
    setState('loading');
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await api.search(term, controller.signal);
        setResults(data.devices.slice(0, 8));
        setActive(-1);
        setState('done');
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
        setError(errorMessage(e));
        setState('error');
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const go = (id: string) => {
    setOpen(false);
    setQ('');
    router.push(`/device/${id}`);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      const pick = results[active >= 0 ? active : 0];
      if (pick) {
        e.preventDefault();
        go(pick.id);
      }
    }
  };

  return (
    <div ref={boxRef} className="relative w-full">
      <label htmlFor="global-search" className="sr-only">
        Search devices
      </label>
      <input
        id="global-search"
        type="search"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls="search-results"
        autoComplete="off"
        value={q}
        placeholder="Search phones, laptops, watches…"
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="w-full rounded-full border border-slate-300 bg-white py-2 pl-4 pr-4 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />

      {showPanel && (
        <div
          id="search-results"
          role="listbox"
          className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          {state === 'loading' && <p className="px-3 py-3 text-sm text-slate-500">Searching…</p>}
          {state === 'error' && <p className="px-3 py-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
          {state === 'done' && results.length === 0 && <p className="px-3 py-3 text-sm text-slate-500">No devices found for “{term}”.</p>}
          {state === 'done' &&
            results.map((d, i) => (
              <button
                key={d.id}
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(d.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left ${
                  i === active ? 'bg-indigo-50 dark:bg-indigo-500/15' : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <DeviceImage src={d.image} name={d.name} className="h-10 w-10 shrink-0 rounded-lg bg-slate-100 text-base dark:bg-slate-800" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900 dark:text-slate-100">{d.name}</span>
                <StatusBadge status={d.status} />
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
