// Usage:
//   npm run ingest -- "Galaxy S24" "MacBook Air" [--limit 3] [--dry]
//   npm run ingest -- --file scripts/watchlist.txt,scripts/watchlist.auto.txt --skip-existing --prune-samples
// Options:
//   --source all|mobileapi|phone-specs-api|gemini-web   (comma list allowed; default: all configured sources)
//   --file <a,b>       read search terms from one or more files, one per line (missing files are ignored)
//   --limit <n>        results per search term and source (default 3)
//   --skip-existing    skip terms that already have a live (non-sample) device, saving API credits
//   --dry              show what would change without writing files
//   --drafts           save newly found devices as drafts (hidden until published in the admin)
//   --max-new <n>      add at most n new devices per run
//   --prune-samples    after a successful run, delete leftover demo files in categories that now have live data
// Env: MOBILEAPI_KEY enables MobileAPI.dev. GEMINI_API_KEY enables the web-search fallback.
//      phone-specs-api needs no key.
import { readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { validateDevice, slugify } from './lib/schema.mjs';
import { readDevice, writeDevice, merge, listSlugs, DEVICES_DIR } from './lib/store.mjs';

const args = process.argv.slice(2);
const valueOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const limit = Number(valueOf('--limit')) || 3;
const dry = args.includes('--dry');
const prune = args.includes('--prune-samples');
const skipExisting = args.includes('--skip-existing');
const drafts = args.includes('--drafts');
const maxNew = Number(valueOf('--max-new')) || Infinity;
const files = (valueOf('--file') || '').split(',').map((s) => s.trim()).filter(Boolean);
const requested = valueOf('--source') || 'all';
const TODAY = new Date().toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ALL = {
  'phone-specs-api': './sources/phone-specs-api.mjs',
  mobileapi: './sources/mobileapi.mjs',
  'gemini-web': './sources/gemini-web.mjs',
};
// Lower-priority sources run first so the primary source wins when values differ.
// Fallback sources (gemini-web) only run for terms nothing else could answer.
const ORDER = ['phone-specs-api', 'mobileapi', 'gemini-web'];
const NEEDS_KEY = { mobileapi: 'MOBILEAPI_KEY', 'gemini-web': 'GEMINI_API_KEY' };

let names;
if (requested === 'all') {
  names = ORDER.filter((n) => !NEEDS_KEY[n] || process.env[NEEDS_KEY[n]]);
  for (const [n, k] of Object.entries(NEEDS_KEY)) {
    if (!process.env[k]) console.warn(`! ${k} not set: skipping ${n}.`);
  }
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

const fromFiles = [];
for (const f of files) {
  try {
    const lines = (await readFile(f, 'utf8')).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    fromFiles.push(...lines);
  } catch (e) {
    if (e.code === 'ENOENT') console.warn(`! ${f} not found, skipping.`);
    else throw e;
  }
}
const cliTerms = args.filter((a, i) => !a.startsWith('--') && !['--limit', '--file', '--source', '--max-new'].includes(args[i - 1]));
let queries = [...new Set([...cliTerms, ...fromFiles])];
if (!queries.length) {
  console.error('Give at least one search term, e.g. npm run ingest -- "Galaxy S24"');
  process.exit(1);
}

// Devices deleted (or hidden and then removed) in the admin are never added again.
let blocked = [];
try {
  const admin = JSON.parse(await readFile(new URL('../src/data/admin.json', import.meta.url), 'utf8'));
  blocked = [...(admin.deleted ?? []), ...(admin.hidden ?? [])];
} catch {}

if (skipExisting) {
  const live = [];
  for (const slug of await listSlugs()) {
    const d = await readDevice(slug);
    if (d && d.source !== 'sample') live.push(slug);
  }
  const before = queries.length;
  const gone = (q) => blocked.some((s) => s === slugify(q) || s.endsWith(`-${slugify(q)}`));
  queries = queries.filter((q) => !gone(q) && !live.some((s) => s.includes(slugify(q))));
  console.log(`Skipping ${before - queries.length} terms that already have data or were deleted.`);
}
console.log(`Sources: ${names.join(' -> ')} | ${queries.length} search terms${dry ? ' | dry run' : ''}`);

const active = new Set(names);
const pending = new Map(); // keeps dry runs and multi-source merges consistent
let saved = 0;
let skipped = 0;
let failed = 0;
const added = new Set();

for (const q of queries) {
  if (added.size >= maxNew) {
    console.log(`Reached the limit of ${maxNew} new devices. The next run continues.`);
    break;
  }
  console.log(`Searching "${q}"...`);
  let savedForQuery = 0;
  for (const src of sources) {
    if (!active.has(src.name)) continue;
    if (src.fallback && savedForQuery > 0) continue; // an API already answered this term
    let results = [];
    try {
      results = await src.fetchPhones(q, limit);
    } catch (e) {
      console.error(`  ! ${src.name}: ${e.message}`);
      failed++;
      if (/MOBILEAPI_KEY|GEMINI_API_KEY|\b401\b|\b429\b|credits/.test(e.message)) active.delete(src.name); // no point continuing
      continue;
    } finally {
      if (src.delayMs) await sleep(src.delayMs);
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
      if (!existing && (blocked.includes(slug) || added.size >= maxNew)) continue;
      // Demo data is replaced outright; live data is merged.
      const live = existing && existing.source !== 'sample' ? existing : null;
      const next = { ...(live ? merge(live, device) : device), updated: TODAY };
      const errors = validateDevice(next);
      if (errors.length) {
        console.warn(`  - skipped ${slug} (${src.name}): ${errors.join('; ')}`);
        skipped++;
        continue;
      }
      if (!existing) {
        if (drafts) next.draft = true;
        added.add(slug);
      }
      pending.set(slug, next);
      if (!dry) await writeDevice(slug, next);
      console.log(`  + ${src.name} ${live ? 'updated' : 'added'} ${slug}`);
      saved++;
      savedForQuery++;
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

console.log(`${dry ? '[dry run] ' : ''}Done: ${saved} saved, ${skipped} skipped, ${failed} failed lookups.`);
if (failed && !saved) process.exit(1);
