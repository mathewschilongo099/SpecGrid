// Usage: npm run ingest -- "Galaxy S24" "Pixel 9" [--limit 3] [--dry] [--file scripts/watchlist.txt]
// Fetches phones from the free API, validates them and merges them into src/content/devices/.
import { readFile } from 'node:fs/promises';
import { validateDevice } from './lib/schema.mjs';
import { readDevice, writeDevice, merge } from './lib/store.mjs';
import { fetchPhones } from './sources/phone-specs-api.mjs';

const args = process.argv.slice(2);
const valueOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const limit = Number(valueOf('--limit')) || 3;
const dry = args.includes('--dry');
const file = valueOf('--file');

const fromFile = file
  ? (await readFile(file, 'utf8')).split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'))
  : [];
const queries = [
  ...args.filter((a, i) => !a.startsWith('--') && !['--limit', '--file'].includes(args[i - 1])),
  ...fromFile,
];

if (!queries.length) {
  console.error('Give at least one search term, e.g. npm run ingest -- "Galaxy S24"');
  process.exit(1);
}

let saved = 0;
let skipped = 0;
for (const q of queries) {
  console.log(`Searching "${q}"...`);
  let results = [];
  try {
    results = await fetchPhones(q, limit);
  } catch (e) {
    console.error(`  ! search failed: ${e.message}`);
    continue;
  }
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
console.log(`${dry ? '[dry run] ' : ''}Done: ${saved} saved, ${skipped} skipped.`);
