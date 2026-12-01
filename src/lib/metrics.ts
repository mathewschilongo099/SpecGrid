import admin from '../data/admin.json';

/** A category slug. Built-in ones are below; more can be added in the admin dashboard. */
export type Category = string;

type CategoryInfo = { label: string; singular: string; blurb: string };

const BUILTIN: Record<string, CategoryInfo> = {
  smartphones: {
    label: 'Phones',
    singular: 'Smartphone',
    blurb: 'Specs, scores and side-by-side comparisons for the latest smartphones.',
  },
  laptops: {
    label: 'Laptops',
    singular: 'Laptop',
    blurb: 'Compare processors, memory, battery and build across notebooks.',
  },
  tablets: {
    label: 'Tablets',
    singular: 'Tablet',
    blurb: 'Find the right tablet by display, performance and battery life.',
  },
};

const saved = (admin as { categories?: ({ slug: string } & CategoryInfo)[] }).categories ?? [];

export const CATEGORIES: Record<Category, CategoryInfo> = {
  ...BUILTIN,
  ...Object.fromEntries(saved.map(({ slug, ...info }) => [slug, info])),
};

/** Order in which spec sections appear on device and compare pages. */
export const GROUPS = [
  'Display',
  'Performance',
  'Memory',
  'Camera',
  'Battery',
  'Connectivity',
  'Software',
  'Design',
  'Price',
] as const;

export interface MetricDef {
  key: string;
  label: string;
  group: (typeof GROUPS)[number];
  /** Which side wins when values differ. null = informational only. */
  better: 'higher' | 'lower' | null;
  categories: Category[];
  prefix?: string;
  suffix?: string;
}

const ALL: Category[] = Object.keys(CATEGORIES);

export const METRICS: MetricDef[] = [
  { key: 'displayInches', label: 'Screen size', group: 'Display', better: null, categories: ALL, suffix: '"' },
  { key: 'refreshHz', label: 'Refresh rate', group: 'Display', better: 'higher', categories: ALL, suffix: ' Hz' },
  { key: 'peakNits', label: 'Peak brightness', group: 'Display', better: 'higher', categories: ['smartphones', 'tablets'], suffix: ' nits' },
  { key: 'cpuCores', label: 'CPU cores', group: 'Performance', better: 'higher', categories: ALL },
  { key: 'geekbenchMulti', label: 'Geekbench 6 multi-core', group: 'Performance', better: 'higher', categories: ALL },
  { key: 'ramGB', label: 'RAM', group: 'Memory', better: 'higher', categories: ALL, suffix: ' GB' },
  { key: 'storageGB', label: 'Base storage', group: 'Memory', better: 'higher', categories: ALL, suffix: ' GB' },
  { key: 'mainCameraMP', label: 'Main camera', group: 'Camera', better: 'higher', categories: ['smartphones'], suffix: ' MP' },
  { key: 'batteryMAh', label: 'Battery capacity', group: 'Battery', better: 'higher', categories: ['smartphones', 'tablets'], suffix: ' mAh' },
  { key: 'batteryWh', label: 'Battery capacity', group: 'Battery', better: 'higher', categories: ['laptops'], suffix: ' Wh' },
  { key: 'chargeW', label: 'Wired charging', group: 'Battery', better: 'higher', categories: ALL, suffix: ' W' },
  { key: 'weightG', label: 'Weight', group: 'Design', better: 'lower', categories: ALL, suffix: ' g' },
  { key: 'thicknessMM', label: 'Thickness', group: 'Design', better: 'lower', categories: ALL, suffix: ' mm' },
  { key: 'priceUSD', label: 'Launch price', group: 'Price', better: 'lower', categories: ALL, prefix: '$' },
];

export interface Profile {
  id: string;
  label: string;
  /** metric key -> weight. Only metrics with a "better" direction are scored. */
  weights: Record<string, number>;
}

export const PROFILES: Profile[] = [
  {
    id: 'overall',
    label: 'Overall',
    weights: { refreshHz: 2, peakNits: 1, cpuCores: 1, geekbenchMulti: 4, ramGB: 3, storageGB: 2, mainCameraMP: 1, batteryMAh: 3, batteryWh: 3, chargeW: 2, weightG: 1, priceUSD: 2 },
  },
  {
    id: 'gaming',
    label: 'Gaming',
    weights: { geekbenchMulti: 5, refreshHz: 4, ramGB: 3, cpuCores: 2, peakNits: 1, batteryMAh: 1, batteryWh: 1, chargeW: 1 },
  },
  {
    id: 'camera',
    label: 'Camera',
    weights: { mainCameraMP: 5, peakNits: 1, storageGB: 2, ramGB: 1 },
  },
  {
    id: 'battery',
    label: 'Battery',
    weights: { batteryMAh: 5, batteryWh: 5, chargeW: 3, weightG: 1 },
  },
  {
    id: 'value',
    label: 'Value',
    weights: { priceUSD: 5, ramGB: 2, storageGB: 2, geekbenchMulti: 2, refreshHz: 1, batteryMAh: 1, batteryWh: 1 },
  },
];
