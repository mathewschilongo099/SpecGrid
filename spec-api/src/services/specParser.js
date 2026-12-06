import * as cheerio from 'cheerio';
import { ApiError } from '../utils/errors.js';
import { absUrl, camelCase, clean, splitList } from '../utils/text.js';
import { classifyStatus, parseLooseDate } from '../utils/dates.js';

/**
 * Spec section heading (lower-case) -> where it lands in the output.
 * "cameras.main" means output.cameras.main. Unknown headings go to output.extra.
 * Adapters can add or override entries through adapter.categoryAliases.
 */
export const TARGETS = {
  launch: 'launch',
  network: 'network',
  body: 'dimensions',
  dimensions: 'dimensions',
  display: 'display',
  platform: 'platform',
  memory: 'memory',
  'main camera': 'cameras.main',
  camera: 'cameras.main',
  'selfie camera': 'cameras.selfie',
  'front camera': 'cameras.selfie',
  sound: 'audio',
  audio: 'audio',
  comms: 'connectivity',
  connectivity: 'connectivity',
  features: 'features',
  battery: 'battery',
  misc: 'misc',
};

/**
 * Walks every spec table and returns [{ name: "Display", rows: [[label, value], ...] }].
 * A row containing a heading cell starts a new section; rows with label/value cells belong to it.
 */
export function extractSections($, sel) {
  const sections = [];
  $(sel.tables).each((_, table) => {
    let current = null;
    $(table)
      .find(sel.row)
      .each((__, tr) => {
        const $tr = $(tr);
        const heading = $tr.find(sel.heading).first();
        if (heading.length && !$tr.find(sel.label).length) {
          current = { name: clean(heading.text()), rows: [] };
          sections.push(current);
          return;
        }
        const label = clean($tr.find(sel.label).first().text());
        const value = clean($tr.find(sel.value).first().text());
        if (!value) return;
        if (!current) {
          current = { name: 'General', rows: [] };
          sections.push(current);
        }
        current.rows.push([label, value]);
      });
  });
  return sections;
}

/**
 * [["Triple","50 MP"],["","12 MP"]] -> { triple: "50 MP; 12 MP" }
 * A row with an empty label continues the previous one; repeated labels are joined with "; ".
 */
export function rowsToObject(rows) {
  const out = {};
  let last = null;
  for (const [label, value] of rows) {
    if (!label) {
      if (last) out[last] = `${out[last]}; ${value}`;
      continue;
    }
    const key = camelCase(label);
    if (!key) continue;
    out[key] = out[key] ? `${out[key]}; ${value}` : value;
    last = key;
  }
  return out;
}

/**
 * Parses one device specification page into standardized JSON.
 * Missing sections come back as null (or [] for lists) so the response shape never changes.
 *
 * @param {string} html page source
 * @param {object} adapter see adapters/example.js
 * @param {string} id device ID, echoed in the output
 */
export function parseDevice(html, adapter, id) {
  const $ = cheerio.load(html);
  $('br').replaceWith(' ');
  const sel = adapter.selectors.device;

  const name = clean($(sel.name).first().text());
  if (!name) {
    throw new ApiError(502, 'unparseable', 'Could not find a device name on the upstream page. Its layout may have changed.');
  }

  const img = $(sel.image).first();
  const image = absUrl(img.attr('src') ?? img.attr('data-src'), adapter.baseUrl);

  const out = {
    network: null,
    dimensions: null,
    display: null,
    platform: null,
    memory: null,
    cameras: null,
    audio: null,
    connectivity: null,
    features: null,
    battery: null,
  };
  const targets = { ...TARGETS, ...(adapter.categoryAliases ?? {}) };
  const extra = {};
  let launch = {};
  let misc = {};

  for (const section of extractSections($, sel)) {
    const data = rowsToObject(section.rows);
    if (!Object.keys(data).length) continue;
    const target = targets[section.name.toLowerCase()];
    if (!target) {
      extra[section.name] = data;
    } else if (target === 'launch') {
      launch = { ...launch, ...data };
    } else if (target === 'misc') {
      misc = { ...misc, ...data };
    } else if (target.startsWith('cameras.')) {
      const kind = target.slice('cameras.'.length);
      out.cameras ??= {};
      out.cameras[kind] = { ...(out.cameras[kind] ?? {}), ...data };
    } else {
      out[target] = { ...(out[target] ?? {}), ...data };
    }
  }

  const statusText = clean($(sel.status).first().text()) || launch.status || '';
  const status = classifyStatus(statusText);
  const dateInStatus = parseLooseDate(statusText);

  const { colors, models, ...otherMisc } = misc;
  if (Object.keys(otherMisc).length) extra.misc = otherMisc;

  return {
    id,
    name,
    image,
    status,
    releaseDate: {
      announced: parseLooseDate(launch.announced),
      released: status === 'Available' ? dateInStatus : null,
      expected: status && status !== 'Available' ? dateInStatus : null,
    },
    ...out,
    colors: splitList(colors),
    models: splitList(models),
    extra: Object.keys(extra).length ? extra : null,
    source: { url: absUrl(adapter.paths.device(id), adapter.baseUrl) },
  };
}
