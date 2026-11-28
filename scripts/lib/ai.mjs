// Text generation with a long fallback chain. Providers are tried in order; when one hits a quota,
// auth or model error it is skipped for the rest of the run and the next one answers.
//
// Keys (GitHub secrets). Each accepts a comma list, or _2 ... _9 suffixes, for several keys:
//   GEMINI_API_KEY  GROQ_API_KEY  CEREBRAS_API_KEY  MISTRAL_API_KEY  OPENROUTER_API_KEY
//   ANTHROPIC_API_KEY  OPENAI_API_KEY
// Order: AI_ORDER (comma list, default below). Put a provider first with AI_PROVIDER.
// Models: <PROVIDER>_MODEL, e.g. GROQ_MODEL. Defaults can be retired by the provider; if one 404s,
// set the variable to a current model name.
import { keysFor } from './keys.mjs';
import { geminiCall, geminiKeys } from './gemini.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEFAULT_ORDER = ['gemini', 'groq', 'cerebras', 'mistral', 'openrouter', 'anthropic', 'openai'];

const COMPAT = {
  groq: { base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', delay: 2500 },
  cerebras: { base: 'https://api.cerebras.ai/v1', model: 'llama-3.3-70b', delay: 2500 },
  mistral: { base: 'https://api.mistral.ai/v1', model: 'mistral-small-latest', delay: 1500 },
  openrouter: { base: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.3-70b-instruct:free', delay: 3500 },
  openai: { base: 'https://api.openai.com/v1', model: 'gpt-4o-mini', delay: 400 },
};

function httpError(status, text) {
  const permanent = [401, 403, 404, 429].includes(status) || /api key|quota|billing|no longer available/i.test(text);
  return Object.assign(new Error(`${status} ${text}`.slice(0, 160)), { permanent });
}

function order() {
  const wanted = (process.env.AI_ORDER ? process.env.AI_ORDER.split(',') : DEFAULT_ORDER).map((s) => s.trim()).filter(Boolean);
  const first = process.env.AI_PROVIDER;
  return [...new Set([...(first ? [first] : []), ...wanted])];
}

function candidates() {
  const out = [];
  for (const name of order()) {
    if (name === 'gemini') {
      if (geminiKeys().length) {
        out.push({
          id: 'gemini', name, delay: 6500,
          call: async (system, prompt) => {
            const { json, model } = await geminiCall({
              systemInstruction: { parts: [{ text: system }] },
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
            });
            return { text: json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '', model };
          },
        });
      }
    } else if (name === 'anthropic') {
      keysFor('anthropic').forEach((key, i) => out.push({
        id: `anthropic${i}`, name, delay: 400,
        call: async (system, prompt) => {
          const model = process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';
          const res = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST', signal: AbortSignal.timeout(60000),
            headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
            body: JSON.stringify({ model, max_tokens: 700, system, messages: [{ role: 'user', content: prompt }] }),
          });
          if (!res.ok) throw httpError(res.status, await res.text());
          const j = await res.json();
          return { text: j.content?.map((b) => b.text ?? '').join('') ?? '', model };
        },
      }));
    } else if (COMPAT[name]) {
      const cfg = COMPAT[name];
      keysFor(name).forEach((key, i) => out.push({
        id: `${name}${i}`, name, delay: cfg.delay,
        call: async (system, prompt) => {
          const model = process.env[`${name.toUpperCase()}_MODEL`] || cfg.model;
          const res = await fetch(`${cfg.base}/chat/completions`, {
            method: 'POST', signal: AbortSignal.timeout(60000),
            headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
            body: JSON.stringify({
              model, temperature: 0.3, max_tokens: 700,
              messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
            }),
          });
          if (!res.ok) throw httpError(res.status, await res.text());
          const j = await res.json();
          return { text: j.choices?.[0]?.message?.content ?? '', model };
        },
      }));
    }
  }
  return out;
}

/** Names of the providers that have a key, in the order they will be tried. */
export const configured = () => [...new Set(candidates().map((c) => c.name))];

const dead = new Set();
const last = new Map();

/** Ask for text. Returns { text, provider, model }. Throws an error with allFailed = true when nothing is left. */
export async function askText(system, prompt) {
  const live = candidates().filter((c) => !dead.has(c.id));
  if (!live.length) throw Object.assign(new Error('no working AI provider left'), { allFailed: true });
  const errors = [];
  for (const c of live) {
    const wait = (last.get(c.id) ?? 0) + c.delay - Date.now();
    if (wait > 0) await sleep(wait);
    last.set(c.id, Date.now());
    try {
      const out = await c.call(system, prompt);
      if (!out.text) throw new Error('empty reply');
      return { text: out.text, provider: c.name, model: out.model };
    } catch (e) {
      if (e.permanent) dead.add(c.id);
      errors.push(`${c.name}: ${e.message}`);
      console.warn(`  ~ ${c.name} failed${e.permanent ? ' (skipping it for this run)' : ''}, trying the next provider`);
    }
  }
  throw Object.assign(new Error(`all providers failed: ${errors.join(' | ')}`.slice(0, 400)), { allFailed: !candidates().some((c) => !dead.has(c.id)) });
}
