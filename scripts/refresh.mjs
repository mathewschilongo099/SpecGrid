// Usage: npm run refresh
// The whole data pipeline in one command (this is what the GitHub workflow runs):
//   1. discover new phones from many brands with Gemini + Google Search   (needs a Gemini key, optional)
//   2. fetch specs from MobileAPI, phone-specs-api, and the Gemini web fallback.
//      New devices are saved as hidden drafts; publish them in the admin dashboard.
//   3. fix storage and RAM numbers from the stored memory options (no credits used)
//   4. write AI analysis for new or changed devices        (any AI key, optional; see scripts/lib/ai.mjs)
//   5. validate every device file
// No photos are downloaded: add your own in the admin dashboard.
// Only the final validation can stop the run. A failed or empty fetch no longer blocks photos and analysis.
// Change the pipeline here and the workflow picks it up without being edited.
import { spawnSync } from 'node:child_process';

// The workflow can pass every repository secret as ALL_SECRETS (JSON). Keys added later as GitHub
// secrets are picked up here without editing the workflow again. Explicit env values win.
const env = { ...process.env };
try {
  for (const [k, v] of Object.entries(JSON.parse(env.ALL_SECRETS || '{}'))) {
    if (v && !env[k] && /^(MOBILEAPI|GEMINI|ANTHROPIC|GROQ|CEREBRAS|MISTRAL|OPENROUTER|OPENAI)_|^AI_/.test(k)) env[k] = String(v);
  }
} catch {}
delete env.ALL_SECRETS;

function run(label, args, { fatal = true } = {}) {
  console.log(`\n=== ${label} ===`);
  const r = spawnSync(process.execPath, args, { stdio: 'inherit', env });
  if (r.status !== 0) {
    console.error(`${label} exited with code ${r.status}`);
    if (fatal) process.exit(r.status || 1);
  }
}

const hasGemini = Object.keys(env).some((k) => /^GEMINI_API_KEYS?(_\d)?$/.test(k) && env[k]);
if (hasGemini) run('Discover new devices', ['scripts/discover.mjs'], { fatal: false });
else console.log('No Gemini key set: skipping discovery.');

run('Fetch specs', [
  'scripts/ingest.mjs',
  '--file', 'scripts/watchlist.txt,scripts/watchlist.auto.txt',
  '--limit', '2',
  '--skip-existing',
  '--drafts',
  '--max-new', '25',
  '--prune-samples',
], { fatal: false });

run('Fix memory numbers', ['scripts/normalize.mjs'], { fatal: false });
run('AI analysis', ['scripts/enrich.mjs', '--limit', '30'], { fatal: false });
run('Validate', ['scripts/validate.mjs']);
