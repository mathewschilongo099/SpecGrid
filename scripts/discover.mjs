// Usage: node scripts/discover.mjs [--dry]
// Asks Gemini (with Google Search) which notable devices launched recently and adds their names to
// scripts/watchlist.auto.txt. The ingest step then looks each one up in the spec APIs.
// Needs GEMINI_API_KEY. Your own list in scripts/watchlist.txt is never touched.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { askGrounded, parseJson } from './lib/gemini.mjs';

const dry = process.argv.includes('--dry');
const OUT = fileURLToPath(new URL('./watchlist.auto.txt', import.meta.url));
const MAX_LINES = 400;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// [what to search for, how many to ask for]
const PLAN = [
  ['smartphones from Samsung, Apple and Google', 12],
  ['smartphones from Tecno, Infinix and itel', 12],
  ['smartphones from Xiaomi, Redmi, Poco, Oppo, vivo and realme', 12],
  ['smartphones from Honor, Huawei, OnePlus, Motorola, Nokia (HMD) and Nothing', 10],
  ['tablets', 4],
  ['laptops', 4],
];

const promptFor = (category, n) => `Today is ${new Date().toISOString().slice(0, 10)}.
Use Google Search to list up to ${n} consumer ${category} that were launched or officially announced in roughly the last 9 months and are widely covered by tech reviewers.
Only include real devices. Use the full marketing name including the brand, one entry per model.
Reply with ONE JSON object and nothing else: {"devices": ["Brand Model", ...]}`;

let existing = [];
try {
  existing = (await readFile(OUT, 'utf8')).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
} catch {
  /* first run */
}

const seen = new Set(existing.map((l) => l.toLowerCase()));
const added = [];
for (const [category, n] of PLAN) {
  try {
    const { text } = await askGrounded(promptFor(category, n));
    const list = parseJson(text).devices;
    for (const raw of Array.isArray(list) ? list : []) {
      const name = String(raw).replace(/\s+/g, ' ').trim();
      if (name.length < 4 || name.length > 80 || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      added.push(name);
    }
    console.log(`  ${category}: ${added.length} new so far`);
  } catch (e) {
    console.error(`  ! ${category}: ${e.message}`);
    if (/\b(401|403|429)\b/.test(e.message)) break;
  }
  await sleep(6500);
}

const all = [...existing, ...added].slice(-MAX_LINES);
console.log(`${dry ? '[dry run] ' : ''}Discovered ${added.length} new device names (${all.length} in list).`);
if (added.length && !dry) {
  const header = '# Auto-discovered by scripts/discover.mjs. Safe to edit or delete lines; your own list is scripts/watchlist.txt.\n';
  await writeFile(OUT, header + all.join('\n') + '\n');
}
