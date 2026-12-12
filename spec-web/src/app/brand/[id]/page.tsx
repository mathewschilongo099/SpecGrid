import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ApiClientError, api, errorMessage } from '@/lib/api';
import DeviceCard from '@/components/DeviceCard';
import { EmptyNotice, ErrorNotice } from '@/components/ui';

export const dynamic = 'force-dynamic';

type Props = { params: { id: string }; searchParams: { page?: string } };

export default async function BrandPage({ params, searchParams }: Props) {
  const page = Math.max(1, Number.parseInt(searchParams.page ?? '1', 10) || 1);

  let data: Awaited<ReturnType<typeof api.brandDevices>>;
  try {
    data = await api.brandDevices(params.id, page);
  } catch (e) {
    if (e instanceof ApiClientError && (e.status === 404 || e.code === 'invalid_id')) notFound();
    return <ErrorNotice message={errorMessage(e)} />;
  }

  const name = data.brand.name ?? params.id;
  const pager = 'rounded-full border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800';

  return (
    <>
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-indigo-600">Home</Link>
        <span aria-hidden="true">/</span>
        <span className="text-slate-700 dark:text-slate-200">{name}</span>
      </nav>
      <h1 className="mt-3 text-2xl font-extrabold tracking-tight md:text-3xl">{name}</h1>

      <div className="mt-6">
        {data.devices.length === 0 ? (
          <EmptyNotice>No devices on this page.</EmptyNotice>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {data.devices.map((d) => (
              <DeviceCard key={d.id} device={d} className="w-full" />
            ))}
          </div>
        )}
      </div>

      {data.totalPages > 1 && (
        <div className="mt-8 flex items-center justify-between">
          {page > 1 ? (
            <Link href={`/brand/${params.id}?page=${page - 1}`} className={pager}>
              ← Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-slate-500">
            Page {data.page} of {data.totalPages}
          </span>
          {page < data.totalPages ? (
            <Link href={`/brand/${params.id}?page=${page + 1}`} className={pager}>
              Next →
            </Link>
          ) : (
            <span />
          )}
        </div>
      )}
    </>
  );
}
