import { buildSections, highlights } from '@/lib/format';
import type { DeviceDetail } from '@/lib/types';

/** The 4-box strip: Display, Processor, Camera or Audio or Sensors, Battery. */
export function HighlightStrip({ device }: { device: DeviceDetail }) {
  return (
    <section aria-label="Key highlights" className="mt-4">
      <h2 className="sr-only">Key highlights</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {highlights(device).map((h) => (
          <div key={h.label} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">{h.label}</p>
            <p className="mt-1 line-clamp-2 text-base font-bold leading-snug text-slate-900 md:text-lg dark:text-white">{h.value}</p>
            {h.sub && <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{h.sub}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Zebra-striped spec tables. On phones each row stacks (label above value) so long values stay readable;
 * from the sm breakpoint up it is a classic two-column table.
 */
export function SpecTables({ device }: { device: DeviceDetail }) {
  const sections = buildSections(device);
  if (sections.length === 0) {
    return <p className="mt-6 text-sm text-slate-500">No detailed specifications are available for this device yet.</p>;
  }
  return (
    <div className="mt-6 space-y-5">
      {sections.map((section) => (
        <section key={section.title} className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <h2 className="border-b border-slate-200 bg-slate-100 px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-slate-700 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200">
            {section.title}
          </h2>
          <table className="block w-full text-sm sm:table">
            <tbody className="block sm:table-row-group">
              {section.rows.map(([label, value], i) => (
                <tr key={`${label}-${i}`} className="block odd:bg-white even:bg-slate-50 sm:table-row dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                  <th
                    scope="row"
                    className="block px-4 pb-0.5 pt-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 sm:table-cell sm:w-1/3 sm:py-3 sm:align-top sm:text-sm sm:normal-case sm:tracking-normal dark:text-slate-400"
                  >
                    {label}
                  </th>
                  <td className="block break-words px-4 pb-3 text-slate-900 sm:table-cell sm:py-3 dark:text-slate-100">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
