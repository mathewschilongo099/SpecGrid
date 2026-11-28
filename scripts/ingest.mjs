// Usage: npm run ingest -- "Galaxy S24" "Pixel 9" [--limit 3] [--dry]
// Fetches phones from the free API, validates them and merges them into src/content/devices/.
import { validateDevice } from './lib/schema.mjs';
import { readDevice, writeDevice, merge } from './lib/store.mjs';
import { fetchPhones } from './sources/phone-specs-api.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const li = args.indexOf('--limit');
const limit = li >= 0 ? Number(args[li + 1]) || 3 : 3;
const queries = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--limit');
const dry = flag('--dry');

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
