// Shared helpers for ingestion scripts. Keep in sync with src/content/config.ts and src/lib/metrics.ts.

import { readFileSync } from 'node:fs';

// Categories added in the admin dashboard are valid too.
const admin = JSON.parse(readFileSync(new URL('../../src/data/admin.json', import.meta.url), 'utf8'));
export const CATEGORIES = ['smartphones', 'laptops', 'tablets', ...(admin.categories ?? []).map((c) => c.slug)];

export const GROUPS = [
  'Display', 'Performance', 'Memory', 'Camera', 'Battery', 'Connectivity', 'Software', 'Design', 'Price',
];

export const slugify = (s) =>
  String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

/** First number found in a string, e.g. "Li-Po 5000 mAh" -> 5000. */
export function num(v) {
  if (v === null || v === undefined) return undefined;
  const m = String(v).replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : undefined;
}

/** Set obj[key] only when value is a finite number. */
export function put(obj, key, value) {
  if (typeof value === 'number' && Number.isFinite(value)) obj[key] = value;
}

/** Drop empty strings / undefined and empty groups. */
export function cleanSpecs(specs) {
  const out = {};
  for (const [group, rows] of Object.entries(specs)) {
    const kept = Object.fromEntries(
      Object.entries(rows).filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== ''),
    );
    if (Object.keys(kept).length) out[group] = kept;
  }
  return out;
}

/** Returns a list of human-readable problems. Empty list = valid. */
export function validateDevice(d) {
  const errors = [];
  if (!d || typeof d !== 'object') return ['not an object'];
  if (!d.name || typeof d.name !== 'string') errors.push('name is required');
  if (!d.brand || typeof d.brand !== 'string') errors.push('brand is required');
  if (!CATEGORIES.includes(d.category)) errors.push(`category must be one of ${CATEGORIES.join(', ')}`);
  if (!/^\d{4}(-\d{2}(-\d{2})?)?$/.test(d.released ?? '')) errors.push('released must be YYYY, YYYY-MM or YYYY-MM-DD');
  for (const [k, v] of Object.entries(d.metrics ?? {})) {
    if (typeof v !== 'number' || !Number.isFinite(v)) errors.push(`metrics.${k} must be a number`);
  }
  for (const [group, rows] of Object.entries(d.specs ?? {})) {
    if (!GROUPS.includes(group)) errors.push(`unknown spec group "${group}"`);
    if (typeof rows !== 'object' || rows === null) errors.push(`specs.${group} must be an object`);
  }
  return errors;
}
