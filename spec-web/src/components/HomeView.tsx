import { api, errorMessage } from '@/lib/api';
import { CATEGORY_LABELS, inferCategory, type CategoryKey } from '@/lib/category';
import type { DeviceSummary } from '@/lib/types';
import BrandGrid from './BrandGrid';
import DeviceCard from './DeviceCard';
import Slider from './Slider';
import { EmptyNotice, ErrorNotice } from './ui';

function reason(result: PromiseSettledResult<unknown>): string {
  return result.status === 'rejected' ? errorMessage(result.reason) : '';
}

function Cards({ devices, category, empty }: { devices: DeviceSummary[]; category: CategoryKey | null; empty: string }) {
  const list = category ? devices.filter((d) => inferCategory(d.name) === category) : devices;
  if (list.length === 0) {
    return <EmptyNotice>{category ? `No ${CATEGORY_LABELS[category].toLowerCase()} in this list right now.` : empty}</EmptyNotice>;
  }
  return (
    <>
      {list.map((d) => (
        <DeviceCard key={d.id} device={d} />
      ))}
    </>
  );
}

/** Homepage content, optionally narrowed to one category. Each section fails on its own, so one bad call never blanks the page. */
export default async function HomeView({ category }: { category: CategoryKey | null }) {
  const [brands, latest, upcoming] = await Promise.allSettled([api.brands(), api.latest(), api.upcoming()]);
  const title = category ? CATEGORY_LABELS[category] : 'Compare any gadget, spec by spec';

  return (
    <>
      <section className="rounded-3xl bg-gradient-to-br from-indigo-600 to-violet-600 px-6 py-10 text-white md:px-10 md:py-14">
        <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">{title}</h1>
        <p className="mt-3 max-w-xl text-sm text-indigo-100 md:text-base">
          {category
            ? `The newest and upcoming ${CATEGORY_LABELS[category].toLowerCase()}, with full specifications and side-by-side comparison.`
            : 'Phones, laptops, smartwatches and headphones: full specifications, release status and head-to-head comparison.'}
        </p>
      </section>

      <Slider title="Latest Releases" subtitle="Newly announced and just released">
        {latest.status === 'fulfilled' ? (
          <Cards devices={latest.value.devices} category={category} empty="No recent releases found." />
        ) : (
          <div className="w-full"><ErrorNotice message={reason(latest)} /></div>
        )}
      </Slider>

      <Slider title="Upcoming & Rumored" subtitle="Coming soon, or still just a rumor">
        {upcoming.status === 'fulfilled' ? (
          <Cards devices={upcoming.value.devices} category={category} empty="Nothing upcoming right now." />
        ) : (
          <div className="w-full"><ErrorNotice message={reason(upcoming)} /></div>
        )}
      </Slider>

      <section className="mt-12">
        <h2 className="mb-4 text-xl font-bold tracking-tight text-slate-900 dark:text-white">Brand Directory</h2>
        {brands.status === 'fulfilled' ? (
          brands.value.brands.length > 0 ? (
            <BrandGrid brands={brands.value.brands} />
          ) : (
            <EmptyNotice>No brands found.</EmptyNotice>
          )
        ) : (
          <ErrorNotice message={reason(brands)} />
        )}
      </section>
    </>
  );
}
