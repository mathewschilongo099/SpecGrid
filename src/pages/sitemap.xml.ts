import type { APIRoute } from 'astro';
import { allDevices, urlFor } from '../lib/devices';
import { CATEGORIES } from '../lib/metrics';
import { slugify } from '../lib/format';
import { SITE } from '../site.config';
import pagesData from '../data/pages.json';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Lists every public page. Needs the site address (Settings in the admin); without it the list is empty. */
export const GET: APIRoute = async () => {
  const base = String(SITE.url || '').replace(/\/+$/, '');
  const devices = await allDevices();
  const pages = ((pagesData as { pages?: { slug: string; status: string }[] }).pages ?? []).filter((p) => p.status === 'published');
  const paths = base
    ? [
        '/',
        '/compare',
        ...Object.keys(CATEGORIES).map((c) => `/${c}`),
        ...[...new Set(devices.map((d) => d.data.brand))].map((b) => `/brands/${slugify(b)}`),
        ...devices.map((d) => urlFor(d)),
        ...pages.map((p) => `/p/${p.slug}`),
      ]
    : [];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `  <url><loc>${esc(base + p)}</loc></url>`).join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
