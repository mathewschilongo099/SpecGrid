'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { errorMessage, fetchDeviceCached } from '@/lib/api';
import { buildSections } from '@/lib/format';
import type { DeviceDetail } from '@/lib/types';
import { MAX_COMPARE, useCompare } from '@/context/CompareContext';
import { DeviceImage, EmptyNotice, ErrorNotice, StatusBadge } from './ui';

type Loaded = Record<string, DeviceDetail | { error: string }>;

interface Row {
  label: string;
  values: (string | undefined)[];
  differs: boolean;
}
interface ComparisonSection {
  title: string;
  rows: Row[];
}

const ORDER = ['Network', 'Body', 'Display', 'Platform', 'Memory', 'Main camera', 'Selfie camera', 'Audio', 'Battery', 'Connectivity', 'Features', 'Misc'];
const orderOf = (title: string) => {
  const i = ORDER.indexOf(title);
  return i === -1 ? ORDER.length : i;
};

/** Lines every device's spec rows up by section and label. A row "differs" when the devices do not all share the same value. */
function buildComparison(devices: DeviceDetail[]): ComparisonSection[] {
  const perDevice = devices.map((d) => buildSections(d));
  const titles: string[] = [];
  for (const sections of perDevice) for (const s of sections) if (!titles.includes(s.title)) titles.push(s.title);
  titles.sort((a, b) => orderOf(a) - orderOf(b));

  return titles.map((title) => {
    const labels: string[] = [];
    for (const sections of perDevice) {
      sections.find((s) => s.title === title)?.rows.forEach(([label]) => {
        if (!labels.includes(label)) labels.push(label);
      });
    }
    const rows = labels.map((label) => {
      const values = perDevice.map((sections) => sections.find((s) => s.title === title)?.rows.find(([l]) => l === label)?.[1]);
      const normalised = values.map((v) => (v ?? '').trim().toLowerCase());
      return { label, values, differs: new Set(normalised).size > 1 };
    });
    return { title, rows };
  });
}

export default function CompareView() {
  const router = useRouter();
  const params = useSearchParams();
  const { items, ready, remove, replaceAll } = useCompare();
  const [ids, setIds] = useState<string[] | null>(null);
  const [loaded, setLoaded] = useState<Loaded>({});
  const [highlight, setHighlight] = useState(false);
  const requested = useRef(new Set<string>());

  // 1. Decide what to compare: ?ids= in the URL wins, otherwise the saved selection.
  useEffect(() => {
    if (!ready || ids !== null) return;
    const fromUrl = (params.get('ids') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, MAX_COMPARE);
    setIds(fromUrl.length ? fromUrl : items.map((i) => i.id));
  }, [ready, ids, params, items]);

  // 2. Fetch each device once (shared with the cards through the API client cache).
  useEffect(() => {
    for (const id of ids ?? []) {
      if (requested.current.has(id)) continue;
      requested.current.add(id);
      fetchDeviceCached(id)
        .then((d) => setLoaded((prev) => ({ ...prev, [id]: d })))
        .catch((e) => setLoaded((prev) => ({ ...prev, [id]: { error: errorMessage(e) } })));
    }
  }, [ids]);

  const devices = (ids ?? [])
    .map((id) => loaded[id])
    .filter((v): v is DeviceDetail => v !== undefined && !('error' in v));
  const failures = (ids ?? []).flatMap((id) => {
    const v = loaded[id];
    return v && 'error' in v ? [{ id, message: v.error }] : [];
  });
  const pending = (ids ?? []).some((id) => loaded[id] === undefined);

  // 3. Keep the floating bar's selection in step with what is shown here (matters when arriving from a shared link).
  useEffect(() => {
    if (!ids || pending) return;
    const next = devices.map((d) => ({ id: d.id, name: d.name, image: d.image }));
    if (next.map((i) => i.id).join() !== items.map((i) => i.id).join()) replaceAll(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, pending, loaded]);

  const sections = useMemo(() => buildComparison(devices), [devices.map((d) => d.id).join(), loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const diffCount = sections.reduce((n, s) => n + s.rows.filter((r) => r.differs).length, 0);
  const totalRows = sections.reduce((n, s) => n + s.rows.length, 0);

  const removeDevice = (id: string) => {
    const next = (ids ?? []).filter((x) => x !== id);
    setIds(next);
    remove(id);
    router.replace(next.length ? `/compare?ids=${next.join(',')}` : '/compare', { scroll: false });
  };

  if (ids === null) return <p className="py-10 text-center text-sm text-slate-500">Loading your comparison…</p>;

  if (ids.length < 2 && !pending && failures.length === 0) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <EmptyNotice>
          <p className="font-medium text-slate-700 dark:text-slate-200">Pick at least two devices to compare.</p>
          <p className="mt-1">
            Tap <b>+ Compare</b> on any device card, or search above. You can compare up to {MAX_COMPARE}.
          </p>
          <Link href="/" className="mt-4 inline-block rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
            Browse devices
          </Link>
        </EmptyNotice>
      </div>
    );
  }

  const cols = Math.max(devices.length, 1);
  const cssVars = { '--cols': cols } as CSSProperties;
  const gridCls = 'grid grid-cols-[repeat(var(--cols),minmax(0,1fr))] md:grid-cols-[11rem_repeat(var(--cols),minmax(0,1fr))]';

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">Compare</h1>
          {devices.length >= 2 && (
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {diffCount} of {totalRows} specs differ
            </p>
          )}
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={highlight}
          onClick={() => setHighlight((v) => !v)}
          className="flex items-center gap-3 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium dark:border-slate-700 dark:bg-slate-900"
        >
          <span className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${highlight ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-600'}`}>
            <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${highlight ? 'translate-x-[1.375rem]' : 'translate-x-0.5'}`} />
          </span>
          Highlight differences
        </button>
      </div>

      {failures.map((f) => (
        <div key={f.id} className="mt-4">
          <ErrorNotice title={`Could not load “${f.id}”`} message={f.message} />
        </div>
      ))}

      {pending && devices.length === 0 && <p className="py-10 text-center text-sm text-slate-500">Loading specifications…</p>}

      {devices.length > 0 && (
        <>
          <div className="sticky top-[6.3rem] z-30 mt-4 rounded-b-2xl border-b border-slate-200 bg-slate-50/95 backdrop-blur md:top-16 dark:border-slate-800 dark:bg-slate-950/95">
            <div className={gridCls} style={cssVars}>
              <div className="hidden md:block" />
              {devices.map((d) => (
                <div key={d.id} className="flex flex-col items-center gap-1.5 px-2 py-3 text-center">
                  <DeviceImage src={d.image} name={d.name} className="h-12 w-12 md:h-20 md:w-20" />
                  <Link href={`/device/${d.id}`} className="line-clamp-2 text-xs font-semibold leading-4 hover:text-indigo-600 md:text-sm">
                    {d.name}
                  </Link>
                  <StatusBadge status={d.status} />
                  <button type="button" onClick={() => removeDevice(d.id)} className="text-xs text-slate-500 underline hover:text-red-600">
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>

          {sections.map((section) => (
            <section key={section.title} className="mt-6 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
              <h2 className="border-b border-slate-200 bg-slate-100 px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-slate-700 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200">
                {section.title}
              </h2>
              {section.rows.map((row, i) => {
                const marked = highlight && row.differs;
                const dimmed = highlight && !row.differs;
                const tone = marked
                  ? 'bg-amber-50 dark:bg-amber-400/10'
                  : i % 2
                    ? 'bg-slate-50 dark:bg-slate-800/40'
                    : 'bg-white dark:bg-slate-900';
                return (
                  <div key={`${row.label}-${i}`} className={`${gridCls} ${tone} ${dimmed ? 'opacity-45' : ''}`} style={cssVars}>
                    <div className="col-span-full px-3 pt-2.5 text-[11px] font-medium uppercase tracking-wide text-slate-500 md:col-span-1 md:py-3 md:text-sm md:normal-case md:tracking-normal dark:text-slate-400">
                      {row.label}
                    </div>
                    {row.values.map((v, j) => (
                      <div
                        key={j}
                        className={`break-words px-3 pb-2.5 text-xs md:py-3 md:text-sm ${marked ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-800 dark:text-slate-200'}`}
                      >
                        {v ?? '—'}
                      </div>
                    ))}
                  </div>
                );
              })}
            </section>
          ))}
        </>
      )}
    </>
  );
}
