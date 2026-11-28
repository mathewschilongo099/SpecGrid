// Usage: npm run ingest -- "Galaxy S24" "MacBook Air" [--limit 3] [--dry] [--file scripts/watchlist.txt] [--source mobileapi]
// Fetches devices from an API, validates them and merges them into src/content/devices/.
// Needs MOBILEAPI_KEY in the environment for the default source.
import { readFile } from 'node:fs/promises';
import { validateDevice } from './lib/schema.mjs';
import { readDevice, writeDevice, merge } from './lib/store.mjs';

const args = process.argv.slice(2);
const valueOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const limit = Number(valueOf('--limit')) || 3;
const dry = args.includes('--dry');
const file = valueOf('--file');
const source = valueOf('--source') || 'mobileapi';

const SOURCES = { mobileapi: './sources/mobileapi.mjs', 'phone-specs-api': './sources/phone-specs-api.mjs' };
if (!SOURCES[source]) {
  console.error(`Unknown source "${source}". Use one of: ${Object.keys(SOURCES).join(', ')}`);
  process.exit(1);
}
const { fetchPhones } = await import(SOURCES[source]);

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

let saved = 0;
let skipped = 0;
let failed = 0;
for (const q of queries) {
  console.log(`Searching "${q}"...`);
  let results = [];
  try {
    results = await fetchPhones(q, limit);
  } catch (e) {
    console.error(`  ! search failed: ${e.message}`);
    failed++;
    if (/MOBILEAPI_KEY|401|429|credits/.test(e.message)) break; // no point continuing
    continue;
  }
  if (!results.length) console.log('  (no matches)');
  for (const { slug, device } of results) {
    const existing = await readDevice(slug);
    const next = existing ? merge(existing, device) : device;
    const errors = validateDevice(next);
    if (errors.length) {
      console.warn(`  - skipped ${slug}: ${errors.join('; ')}`);
      skipped++;
      continue;
    }
    if (!dry) await writeDevice(slug, next);
    console.log(`  + ${existing ? 'updated' : 'added'} ${slug}`);
    saved++;
  }
}
console.log(`${dry ? '[dry run] ' : ''}Done: ${saved} saved, ${skipped} skipped, ${failed} failed searches.`);
if (failed && !saved) process.exit(1);
