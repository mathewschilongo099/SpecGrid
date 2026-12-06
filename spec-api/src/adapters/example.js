import { config } from '../config.js';

const idFrom = (re) => (href) => {
  const m = String(href ?? '').match(re);
  return m ? m[1] : null;
};

/**
 * An adapter describes ONE upstream site: where its pages live and which CSS selectors
 * find the data in them. Everything site-specific is here; the parsers and routes are generic.
 *
 * This default adapter matches the HTML fixtures in test/fixtures (served by `npm run mock`).
 * To use a real site you are permitted to read, copy this file, change the paths and selectors,
 * register it in adapters/index.js and set ADAPTER=<id>.
 */
export default {
  id: 'example',
  baseUrl: config.upstreamBaseUrl,

  /** URL paths on the upstream site. */
  paths: {
    brands: () => '/brands.html',
    brand: (id, page) => (page > 1 ? `/brands/${id}-p${page}.html` : `/brands/${id}.html`),
    search: (q, page) => `/search.html?q=${encodeURIComponent(q)}${page > 1 ? `&page=${page}` : ''}`,
    device: (id) => `/devices/${id}.html`,
    latest: () => '/latest.html',
    upcoming: () => '/upcoming.html',
  },

  /** Extract our IDs from upstream links, e.g. /devices/aurora_x1-101.html -> aurora_x1-101 */
  ids: {
    device: idFrom(/\/devices\/([^/?#]+?)(?:\.html)?(?:[?#].*)?$/i),
    brand: idFrom(/\/brands\/([^/?#]+?)(?:-p\d+)?(?:\.html)?(?:[?#].*)?$/i),
  },

  selectors: {
    brands: { item: '.brand-list a.brand', name: '.name', count: '.count' },
    brandTitle: 'h1.brand-title',
    list: {
      item: '.device-list .device',
      link: 'a',
      name: '.name',
      image: 'img',
      status: '.status',
      announced: '.announced',
    },
    pagination: '.pagination a',
    device: {
      name: 'h1.device-title',
      image: '.device-image img',
      status: '.device-status',
      // A spec "table" holds category heading rows (<th>) followed by label/value rows.
      tables: 'table.specs',
      heading: 'th',
      row: 'tr',
      label: 'td.label',
      value: 'td.value',
    },
  },

  /** Extra heading -> output path mappings for this site, lower-case. See TARGETS in specParser.js. */
  categoryAliases: {},
};
