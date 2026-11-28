// Usage: npm run refresh
// The whole data pipeline in one command (this is what the GitHub workflow runs):
//   1. discover new devices with Gemini + Google Search   (needs GEMINI_API_KEY, optional)
//   2. fetch specs from MobileAPI, phone-specs-api, and the Gemini web fallback
//   3. download product photos for new devices             (needs MOBILEAPI_KEY)
//   4. write AI analysis for new or changed devices        (needs an AI key, optional)
//   5. validate every device file
// Change the pipeline here and the workflow picks it up without being edited.
import { spawnSync } from 'node:child_process';

// Google retired gemini-2.5-flash. Set GEMINI_MODEL in the workflow to override this.
const env = { GEMINI_MODEL: 'gemini-3.8-flash', ...process.env };
if (!env.GEMINI_MODEL) env.GEMINI_MODEL = 'gemini-3.8-flash';

function run(label, args, { fatal = true } = {}) {
  console.log(`\n=== ${label} ===`);
  const r = spawnSync(process.execPath, args, { stdio: 'inherit', env });
  if (r.status !== 0) {
    console.error(`${label} exited with code ${r.status}`);
    if (fatal) process.exit(r.status || 1);
  }
}

if (env.GEMINI_API_KEY) run('Discover new devices', ['scripts/discover.mjs'], { fatal: false });
else console.log('GEMINI_API_KEY not set: skipping discovery.');

run('Fetch specs', [
  'scripts/ingest.mjs',
  '--file', 'scripts/watchlist.txt,scripts/watchlist.auto.txt',
  '--limit', '2',
  '--skip-existing',
  '--prune-samples',
]);

run('Product photos', ['scripts/images.mjs', '--limit', '30', '--upgrade'], { fatal: false });
run('AI analysis', ['scripts/enrich.mjs', '--limit', '30'], { fatal: false });
run('Validate', ['scripts/validate.mjs']);
