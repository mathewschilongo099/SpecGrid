// Usage: node scripts/enrich.mjs [--limit 25] [--force] [--dry]
// Adds an AI-written "analysis" (summary, pros, cons, best-for) to each live device.
// The model only sees the specs already stored for the device and is told not to invent facts.
// Needs ANTHROPIC_API_KEY or GEMINI_API_KEY (set AI_PROVIDER=anthropic|gemini to force one).
import { createHash } from 'node:crypto';
import { listSlugs, readDevice, writeDevice } from './lib/store.mjs';

const args = process.argv.slice(2);
const valueOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const limit = Number(valueOf('--limit')) || 25;
const force = args.includes('--force');
const dry = args.includes('--dry');
const TODAY = new Date().toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const provider =
  process.env.AI_PROVIDER ||
  (process.env.ANTHROPIC_API_KEY ? 'anthropic' : process.env.GEMINI_API_KEY ? 'gemini' : '');
if (!provider) {
  console.log('No AI key set (ANTHROPIC_API_KEY or GEMINI_API_KEY). Skipping analysis.');
  process.exit(0);
}
const MODEL =
  provider === 'anthropic'
    ? process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5'
    : process.env.GEMINI_MODEL || 'gemini-2.5-flash';
// The Gemini free tier allows only a handful of requests per minute.
const DELAY_MS = Number(process.env.AI_DELAY_MS) || (provider === 'gemini' ? 6500 : 400);

const SYSTEM =
  'You write short, neutral buying notes for a gadget specification website. ' +
  'Use ONLY the facts in the data you are given. Never add a number, feature, price or release detail that is not in the data. ' +
  'If the data is thin, say less. No marketing language. Reply with a single JSON object and nothing else.';

async function post(url, headers, body) {
  const res = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(60000),
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

async function ask(prompt) {
  if (provider === 'anthropic') {
    const json = await post(
      'https://api.anthropic.com/v1/messages',
      { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      { model: MODEL, max_tokens: 700, system: SYSTEM, messages: [{ role: 'user', content: prompt }] },
    );
    return json.content?.map((b) => b.text ?? '').join('') ?? '';
  }
  const json = await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    { 'x-goog-api-key': process.env.GEMINI_API_KEY },
    {
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
    },
  );
  return json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
}

const hashOf = (d) => createHash('sha1').update(JSON.stringify({ n: d.name, m: d.metrics, s: d.specs })).digest('hex').slice(0, 12);

function buildPrompt(d) {
  const facts = JSON.stringify({ name: d.name, category: d.category, released: d.released, metrics: d.metrics, specs: d.specs });
  return (
    `Device data:\n${facts.slice(0, 7000)}\n\n` +
    'Return JSON with exactly these keys:\n' +
    '{"summary": string (max 45 words),\n "pros": string[] (3 to 4 short items),\n "cons": string[] (2 to 3 short items),\n "bestFor": string[] (2 to 3 short phrases, e.g. "mobile gaming")}'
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

console.log(`AI analysis via ${provider} (${MODEL})${dry ? ' [dry run]' : ''}`);
let done = 0;
let failed = 0;
for (const slug of await listSlugs()) {
  if (done >= limit) break;
  const d = await readDevice(slug);
  if (!d || d.source === 'sample') continue; // only analyse live data
  const hash = hashOf(d);
  if (!force && d.analysis?.hash === hash) continue; // specs unchanged since last analysis
  try {
    const analysis = { ...parse(await ask(buildPrompt(d))), model: MODEL, hash, generated: TODAY };
    if (!dry) await writeDevice(slug, { ...d, analysis });
    console.log(`  + ${slug}`);
    done++;
  } catch (e) {
    console.error(`  ! ${slug}: ${e.message}`);
    failed++;
    if (/\b(401|403|429)\b/.test(e.message)) break; // key or quota problem: stop early
  }
  await sleep(DELAY_MS);
}
console.log(`Done: ${done} analysed, ${failed} failed.`);
if (failed && !done) process.exit(1);
