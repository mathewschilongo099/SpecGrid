// Usage:
//   npm run ingest -- "Galaxy S24" "MacBook Air" [--limit 3] [--dry]
//   npm run ingest -- --file scripts/watchlist.txt --prune-samples
// Options:
//   --source all|mobileapi|phone-specs-api   (comma list allowed; default: all configured sources)
//   --file <path>      read search terms from a file, one per line
//   --limit <n>        results per search term and source (default 3)
//   --dry              show what would change without writing files
//   --prune-samples    after a successful run, delete leftover demo files in categories that now have live data
// Env: MOBILEAPI_KEY enables the MobileAPI.dev source. phone-specs-api needs no key.
import { readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { validateDevice, slugify } from './lib/schema.mjs';
import { readDevice, writeDevice, merge, listSlugs, DEVICES_DIR } from './lib/store.mjs';

const args = process.argv.slice(2);
const valueOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const limit = Number(valueOf('--limit')) || 3;
const dry = args.includes('--dry');
const prune = args.includes('--prune-samples');
const file = valueOf('--file');
const requested = valueOf('--source') || 'all';
const TODAY = new Date().toISOString().slice(0, 10);

const ALL = { 'phone-specs-api': './sources/phone-specs-api.mjs', mobileapi: './sources/mobileapi.mjs' };
// Lower-priority sources run first, so the primary source (last) wins when values differ.
const ORDER = ['phone-specs-api', 'mobileapi'];

let names;
if (requested === 'all') {
  names = ORDER.filter((n) => n !== 'mobileapi' || process.env.MOBILEAPI_KEY);
  if (!process.env.MOBILEAPI_KEY) console.warn('! MOBILEAPI_KEY not set: skipping MobileAPI (no laptops or tablets without it).');
} else {
  const wanted = requested.split(',').map((s) => s.trim());
  const unknown = wanted.filter((n) => !ALL[n]);
  if (unknown.length) {
    console.error(`Unknown source "${unknown.join(', ')}". Use one of: all, ${Object.keys(ALL).join(', ')}`);
    process.exit(1);
  }
  names = ORDER.filter((n) => wanted.includes(n));
}
const sources = [];
for (const name of names) sources.push({ name, ...(await import(ALL[name])) });

const fromFile = file
  ? (await readFile(file, 'utf8')).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  : [];
const queries = [
  ...args.filter((a, i) => !a.startsWith('--') && !['--limit', '--file', '--source'].includes(args[i - 1])),
  ...fromFile,
];
if (!queries.length) {
  console.error('Give at least one search term, e.g. npm run ingest -- "Galaxy S24"');
  process.exit(1);
}
console.log(`Sources: ${names.join(' -> ')} | ${queries.length} search terms${dry ? ' | dry run' : ''}`);

const active = new Set(names);
const pending = new Map(); // keeps dry runs and multi-source merges consistent
let saved = 0;
let skipped = 0;
let failed = 0;

for (const q of queries) {
  console.log(`Searching "${q}"...`);
  for (const src of sources) {
    if (!active.has(src.name)) continue;
    let results = [];
    try {
      results = await src.fetchPhones(q, limit);
    } catch (e) {
      console.error(`  ! ${src.name}: ${e.message}`);
      failed++;
      if (/MOBILEAPI_KEY|401|429|credits/.test(e.message)) active.delete(src.name); // no point continuing
      continue;
    }
    if (!results.length) console.log(`  ${src.name}: no matches`);
    for (const { device } of results) {
      // Names always include the brand, e.g. "Samsung Galaxy S24".
      if (device.brand && !device.name.toLowerCase().startsWith(device.brand.toLowerCase())) {
        device.name = `${device.brand} ${device.name}`;
      }
      const slug = slugify(device.name);
      const existing = pending.get(slug) ?? (await readDevice(slug));
      if (existing?.source?.startsWith('manual')) {
        console.log(`  = kept manual entry ${slug}`);
        continue;
      }
      // Demo data is replaced outright; live data is merged.
      const live = existing && existing.source !== 'sample' ? existing : null;
      const next = { ...(live ? merge(live, device) : device), updated: TODAY };
      const errors = validateDevice(next);
      if (errors.length) {
        console.warn(`  - skipped ${slug} (${src.name}): ${errors.join('; ')}`);
        skipped++;
        continue;
      }
      pending.set(slug, next);
      if (!dry) await writeDevice(slug, next);
      console.log(`  + ${src.name} ${live ? 'updated' : 'added'} ${slug}`);
      saved++;
    }
  }
}

if (prune && saved > 0 && !dry) {
  const rows = [];
  for (const slug of await listSlugs()) rows.push({ slug, d: await readDevice(slug) });
  const liveCats = new Set(rows.filter((r) => r.d && r.d.source !== 'sample').map((r) => r.d.category));
  for (const { slug, d } of rows) {
    if (d?.source === 'sample' && liveCats.has(d.category)) {
      await unlink(join(DEVICES_DIR, `${slug}.json`));
      console.log(`  - removed demo entry ${slug}`);
    }
  }
}

console.log(`${dry ? '[dry run] ' : ''}Done: ${saved} saved, ${skipped} skipped, ${failed} failed searches.`);
if (failed && !saved) process.exit(1);
