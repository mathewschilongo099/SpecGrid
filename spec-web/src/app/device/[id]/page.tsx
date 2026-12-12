import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ApiClientError, api, errorMessage } from '@/lib/api';
import { CATEGORY_LABELS, inferCategory } from '@/lib/category';
import { formatDate } from '@/lib/format';
import type { DeviceDetail } from '@/lib/types';
import CompareToggle from '@/components/CompareToggle';
import { HighlightStrip, SpecTables } from '@/components/DeviceSections';
import { DeviceImage, ErrorNotice, StatusBadge } from '@/components/ui';

export const dynamic = 'force-dynamic';

type Props = { params: { id: string } };

async function load(id: string): Promise<{ device: DeviceDetail } | { error: string }> {
  try {
    return { device: await api.device(id) };
  } catch (e) {
    if (e instanceof ApiClientError && (e.status === 404 || e.code === 'invalid_id')) notFound();
    return { error: errorMessage(e) };
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  try {
    const d = await api.device(params.id);
    return { title: `${d.name} specs`, description: `${d.name} full specifications, release status and comparison.` };
  } catch {
    return { title: 'Device' };
  }
}

export default async function DevicePage({ params }: Props) {
  const result = await load(params.id);
  if ('error' in result) {
    return (
      <div className="mx-auto max-w-xl pt-8">
        <ErrorNotice message={result.error} />
      </div>
    );
  }

  const d = result.device;
  const category = inferCategory(d.name);
  const dates = [
    ['Announced', formatDate(d.releaseDate.announced)],
    ['Released', formatDate(d.releaseDate.released)],
    ['Expected', formatDate(d.releaseDate.expected)],
  ].filter((row): row is [string, string] => Boolean(row[1]));

  return (
    <>
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-indigo-600">Home</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/c/${category === 'tablets' ? 'phones' : category}`} className="hover:text-indigo-600">
          {CATEGORY_LABELS[category]}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="truncate text-slate-700 dark:text-slate-200">{d.name}</span>
      </nav>

      <section className="mt-4 grid gap-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-[18rem_1fr] md:p-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-center rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
          <DeviceImage src={d.image} name={d.name} className="h-56 w-full md:h-64" />
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={d.status} />
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {CATEGORY_LABELS[category]}
            </span>
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 md:text-3xl dark:text-white">{d.name}</h1>

          {dates.length > 0 && (
            <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
              {dates.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">{value}</dd>
                </div>
              ))}
            </dl>
          )}

          {d.colors.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Colors">
              {d.colors.map((c) => (
                <li key={c} className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
                  {c}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-auto flex flex-wrap items-center gap-3">
            <CompareToggle device={{ id: d.id, name: d.name, image: d.image }} size="lg" />
            {d.source.url && (
              <a href={d.source.url} target="_blank" rel="noopener noreferrer" className="text-sm text-slate-500 underline hover:text-indigo-600 dark:text-slate-400">
                Source page
              </a>
            )}
          </div>
        </div>
      </section>

      <HighlightStrip device={d} />
      <SpecTables device={d} />
    </>
  );
}
