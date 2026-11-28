// Usage: npm run validate. Checks every file in src/content/devices/ against the schema.
import { validateDevice } from './lib/schema.mjs';
import { listSlugs, readDevice } from './lib/store.mjs';

let bad = 0;
const slugs = await listSlugs();
for (const slug of slugs) {
  let errors;
  try {
    errors = validateDevice(await readDevice(slug));
  } catch (e) {
    errors = [`invalid JSON: ${e.message}`];
  }
  if (errors.length) {
    bad++;
    console.error(`x ${slug}\n    ${errors.join('\n    ')}`);
  }
}
console.log(`${slugs.length - bad}/${slugs.length} devices valid.`);
process.exit(bad ? 1 : 0);
