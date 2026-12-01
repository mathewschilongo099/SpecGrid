import { METRICS, type Category, type MetricDef } from './metrics';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const STATUS_LABELS = { upcoming: 'Upcoming', new: 'New arrival', discontinued: 'Discontinued' } as const;

export const slugify = (s: string): string =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

/** Stable hue (0-359) from a string, used for brand-coloured placeholder tiles. */
export const hue = (s: string): number => {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
};

export function releaseLabel(released: string): string {
  const [y, m] = released.split('-');
  return m ? `${MONTHS[Number(m) - 1] ?? ''} ${y}`.trim() : y;
}

export function releaseTs(released: string): number {
  const [y, m = '1', d = '1'] = released.split('-');
  return Date.UTC(Number(y), Number(m) - 1, Number(d));
}

export function fmtMetric(def: MetricDef, v: number): string {
  const n = v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return `${def.prefix ?? ''}${n}${def.suffix ?? ''}`;
}

export const fmtPrice = (v?: number): string =>
  typeof v === 'number' ? `$${v.toLocaleString('en-US')}` : 'Price n/a';

export const fmtValue = (v: string | number | boolean): string =>
  v === true ? 'Yes' : v === false ? 'No' : String(v);

const OTHER_SPECS: [string, string][] = [['displayInches', 'Screen'], ['ramGB', 'RAM'], ['storageGB', 'Storage'], ['batteryMAh', 'Battery']];

const KEY_SPECS: Record<Category, [string, string][]> = {
  smartphones: [['displayInches', 'Screen'], ['ramGB', 'RAM'], ['batteryMAh', 'Battery'], ['mainCameraMP', 'Camera']],
  laptops: [['displayInches', 'Screen'], ['ramGB', 'RAM'], ['storageGB', 'Storage'], ['batteryWh', 'Battery']],
  tablets: [['displayInches', 'Screen'], ['ramGB', 'RAM'], ['storageGB', 'Storage'], ['batteryMAh', 'Battery']],
};

/** The 4 headline specs shown on cards and device headers. */
export function keySpecs(d: { category: Category; metrics: Record<string, number> }) {
  const out: { label: string; value: string }[] = [];
  for (const [key, label] of KEY_SPECS[d.category] ?? OTHER_SPECS) {
    const def = METRICS.find((m) => m.key === key);
    const v = d.metrics[key];
    if (def && typeof v === 'number') out.push({ label, value: fmtMetric(def, v) });
  }
  return out;
}
