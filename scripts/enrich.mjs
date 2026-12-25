// Usage: node scripts/enrich.mjs [--limit 25] [--force] [--dry]
// Adds an AI-written "analysis" (summary, pros, cons, best-for) to each live device.
// The model only sees the specs already stored for the device and is told not to invent facts.
// Providers are tried in a fallback chain, see scripts/lib/ai.mjs for the keys and order.
import { createHash } from 'node:crypto';
import { listSlugs, readDevice, writeDevice } from './lib/store.mjs';
import { askText, configured } from './lib/ai.mjs';

const args = process.argv.slice(2);
const valueOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const limit = Number(valueOf('--limit')) || 25;
const force = args.includes('--force');
const dry = args.includes('--dry');
const TODAY = new Date().toISOString().slice(0, 10);

const providers = configured();
if (!providers.length) {
  console.log('No AI key set (GEMINI_API_KEY, GROQ_API_KEY, ANTHROPIC_API_KEY, ...). Skipping analysis.');
  process.exit(0);
}

const SYSTEM =
  'You are an experienced consumer-tech editor writing clear, natural product notes for readers comparing devices. ' +
  'Sound like a thoughtful human editor, not a catalogue, press release or chatbot. Use varied sentence lengths and ordinary language. ' +
  'Do not begin with phrases like "features", "offers", "is equipped with", "it includes", or "overall". ' +
  'Do not repeat the same specifications in a list after already stating them in the summary. ' +
  'Explain what the combination of specifications means to a buyer, but do not claim hands-on testing, personal use, measured performance or opinions unsupported by the data. ' +
  'Use ONLY facts in the supplied data. Never invent features, benchmarks, prices, camera results, battery life or comparisons. ' +
  'Mention drawbacks plainly where supported. Avoid hype, filler, generic praise and repetitive AI-style wording. ' +
  'If the data is thin, say less. Reply with one valid JSON object and nothing else.';

const EDITORIAL_VERSION = 2; // Rewrites older formulaic summaries on the next refresh.
const hashOf = (d) => createHash('sha1').update(JSON.stringify({ v: EDITORIAL_VERSION, n: d.name, m: d.metrics, s: d.specs })).digest('hex').slice(0, 12);

function buildPrompt(d) {
  const facts = JSON.stringify({ name: d.name, category: d.category, released: d.released, metrics: d.metrics, specs: d.specs });
  return (
    `Device data:\n${facts.slice(0, 7000)}\n\n` +
    'Write a useful, natural 2-3 sentence summary (max 65 words). Lead with the device\'s most relevant buyer-facing distinction, not a copied spec list. ' +
    'Return JSON with exactly these keys:\n' +
    '{"summary": string (max 65 words),\n "pros": string[] (2 to 4 specific, plain-English points),\n "cons": string[] (1 to 3 genuine limitations supported by the data),\n "bestFor": string[] (2 to 3 specific buyer types or uses)}'
  );
}

function parse(text) {
  const clean = text.replace(/```json|```/g, '').trim();
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  const o = JSON.parse(clean.slice(start, end + 1));
  const list = (v, max) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, max) : []);
  const out = {
    summary: String(o.summary ?? '').trim().slice(0, 400),
    pros: list(o.pros, 4),
    cons: list(o.cons, 3),
    bestFor: list(o.bestFor, 3),
  };
  if (!out.summary || !out.pros.length) throw new Error('model reply missing summary or pros');
  return out;
}

console.log(`AI analysis${dry ? ' [dry run]' : ''}. Fallback order: ${providers.join(' -> ')}`);
let done = 0;
let failed = 0;
for (const slug of await listSlugs()) {
  if (done >= limit) break;
  const d = await readDevice(slug);
  if (!d || d.source === 'sample') continue; // only analyse live data
  const hash = hashOf(d);
  if (!force && d.analysis?.hash === hash) continue; // specs unchanged since last analysis
  try {
    const { text, provider, model } = await askText(SYSTEM, buildPrompt(d));
    const analysis = { ...parse(text), model: `${provider}/${model}`, hash, generated: TODAY };
    if (!dry) await writeDevice(slug, { ...d, analysis });
    console.log(`  + ${slug} (${provider})`);
    done++;
  } catch (e) {
    console.error(`  ! ${slug}: ${e.message}`);
    failed++;
    if (e.allFailed) {
      console.error('  Every AI provider is out of quota or failing. Stopping; the next run continues from here.');
      break;
    }
  }
}
console.log(`Done: ${done} analysed, ${failed} failed.`);
if (failed && !done) process.exit(1);
