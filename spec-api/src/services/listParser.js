import * as cheerio from 'cheerio';
import { absUrl, clean, toInt } from '../utils/text.js';
import { classifyStatus } from '../utils/dates.js';

/** Brand index page -> [{ id, name, deviceCount, url }] */
export function parseBrands(html, adapter) {
  const $ = cheerio.load(html);
  const sel = adapter.selectors.brands;
  const brands = [];
  const seen = new Set();
  $(sel.item).each((_, el) => {
    const $el = $(el);
    const id = adapter.ids.brand($el.attr('href'));
    const name = clean($el.find(sel.name).first().text()) || clean($el.text());
    if (!id || !name || seen.has(id)) return;
    seen.add(id);
    brands.push({ id, name, deviceCount: toInt($el.find(sel.count).first().text()), url: `/api/brands/${id}` });
  });
  return brands;
}

/**
 * Any page that lists devices (brand page, search results, latest, upcoming).
 * Returns { items, totalPages, title }. Items without a usable link or name are skipped.
 */
export function parseDeviceList(html, adapter) {
  const $ = cheerio.load(html);
  const sel = adapter.selectors.list;
  const items = [];
  const seen = new Set();

  $(sel.item).each((_, el) => {
    const $el = $(el);
    const href = $el.find(sel.link).first().attr('href') ?? $el.attr('href');
    const id = adapter.ids.device(href);
    const name = clean($el.find(sel.name).first().text());
    if (!id || !name || seen.has(id)) return;
    seen.add(id);
    const img = $el.find(sel.image).first();
    items.push({
      id,
      name,
      image: absUrl(img.attr('src') ?? img.attr('data-src'), adapter.baseUrl),
      status: classifyStatus($el.find(sel.status).first().text()),
      announced: clean($el.find(sel.announced).first().text()) || null,
      url: `/api/device/${id}`,
    });
  });

  const pageNumbers = $(adapter.selectors.pagination)
    .map((_, a) => toInt($(a).text()))
    .get()
    .filter(Boolean);

  return {
    items,
    totalPages: pageNumbers.length ? Math.max(...pageNumbers) : 1,
    title: clean($(adapter.selectors.brandTitle).first().text()) || null,
  };
}
