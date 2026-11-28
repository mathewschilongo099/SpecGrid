import type { APIRoute } from 'astro';
import { allDevices, slugOf } from '../lib/devices';
import { CATEGORIES, GROUPS, METRICS, PROFILES } from '../lib/metrics';

/**
 * Static JSON index consumed by search suggestions and the compare page.
 * For very large catalogues, split this into per-device files and keep only a slim search index here.
 */
export const GET: APIRoute = async () => {
  const devices = (await allDevices()).map((d) => ({ slug: slugOf(d), ...d.data }));
  const body = JSON.stringify({ groups: GROUPS, metrics: METRICS, profiles: PROFILES, categories: CATEGORIES, devices });
  return new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
