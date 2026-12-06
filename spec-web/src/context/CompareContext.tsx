'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export const MAX_COMPARE = 3;

export interface CompareItem {
  id: string;
  name: string;
  image: string | null;
}

interface CompareContextValue {
  items: CompareItem[];
  /** False until the saved selection has been read from the browser. */
  ready: boolean;
  notice: string | null;
  has: (id: string) => boolean;
  toggle: (item: CompareItem) => void;
  remove: (id: string) => void;
  clear: () => void;
  replaceAll: (items: CompareItem[]) => void;
}

const STORAGE_KEY = 'specgrid:web:compare:v1';
const CompareContext = createContext<CompareContextValue | null>(null);

const isItem = (v: unknown): v is CompareItem =>
  typeof v === 'object' && v !== null && typeof (v as CompareItem).id === 'string' && typeof (v as CompareItem).name === 'string';

export function CompareProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CompareItem[]>([]);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) setItems(parsed.filter(isItem).slice(0, MAX_COMPARE));
    } catch {
      /* ignore unreadable storage */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* storage unavailable: selection just will not persist */
    }
  }, [items, ready]);

  const flash = useCallback((message: string) => {
    setNotice(message);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(null), 2500);
  }, []);

  const toggle = useCallback(
    (item: CompareItem) => {
      const prev = itemsRef.current;
      if (prev.some((i) => i.id === item.id)) setItems(prev.filter((i) => i.id !== item.id));
      else if (prev.length >= MAX_COMPARE) flash(`You can compare up to ${MAX_COMPARE} devices. Remove one first.`);
      else setItems([...prev, item]);
    },
    [flash],
  );

  const value = useMemo<CompareContextValue>(
    () => ({
      items,
      ready,
      notice,
      has: (id) => items.some((i) => i.id === id),
      toggle,
      remove: (id) => setItems((prev) => prev.filter((i) => i.id !== id)),
      clear: () => setItems([]),
      replaceAll: (next) => setItems(next.slice(0, MAX_COMPARE)),
    }),
    [items, ready, notice, toggle],
  );

  return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
}

export function useCompare(): CompareContextValue {
  const ctx = useContext(CompareContext);
  if (!ctx) throw new Error('useCompare must be used inside <CompareProvider>');
  return ctx;
}
