// Gemini calls with key and model fallback. Used by ai.mjs, discover.mjs and the gemini-web source.
// Keys: GEMINI_API_KEY, GEMINI_API_KEYS (comma list) or GEMINI_API_KEY_2..9. Model: GEMINI_MODEL overrides the default.
// When a key or model hits a quota or auth error it is skipped for the rest of the run.
import { keysFor } from './keys.mjs';

const MODELS = [...new Set([process.env.GEMINI_MODEL, 'gemini-3.8-flash'].filter(Boolean))];
const dead = new Set();

export const geminiKeys = () => keysFor('gemini');

/** POST a generateContent body, trying every key and model until one works. Returns { json, model }. */
export async function geminiCall(body) {
  const keys = geminiKeys();
  if (!keys.length) throw Object.assign(new Error('GEMINI_API_KEY is not set'), { permanent: true });
  const errors = [];
  for (const model of MODELS) {
    for (let i = 0; i < keys.length; i++) {
      const id = `${model}|${i}`;
      if (dead.has(id)) continue;
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          signal: AbortSignal.timeout(90000),
          headers: { 'content-type': 'application/json', 'x-goog-api-key': keys[i] },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const text = (await res.text()).slice(0, 200);
          const permanent = [401, 403, 404, 429].includes(res.status) || (res.status === 400 && /api key|expired/i.test(text));
          if (permanent) dead.add(id);
          errors.push(`${model} key ${i + 1}: ${res.status}`);
          continue;
        }
        return { json: await res.json(), model };
      } catch (e) {
        errors.push(`${model} key ${i + 1}: ${e.message}`);
      }
    }
  }
  const live = MODELS.some((m) => keys.some((_, i) => !dead.has(`${m}|${i}`)));
  throw Object.assign(new Error(`Gemini unavailable (${errors.join('; ')})`), { permanent: !live });
}

/** Ask Gemini a question with Google Search enabled. Returns { text, urls }. */
export async function askGrounded(prompt) {
  const { json } = await geminiCall({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    tools: [{ google_search: {} }],
    generationConfig: { temperature: 0.1 },
  });
  const cand = json.candidates?.[0];
  const text = cand?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  const urls = (cand?.groundingMetadata?.groundingChunks ?? []).map((c) => c.web?.uri).filter(Boolean);
  return { text, urls };
}

/** Pull the first JSON object out of a model reply (tolerates code fences and chatter). */
export function parseJson(text) {
  const clean = text.replace(/```json|```/g, '').trim();
  const a = clean.indexOf('{');
  const b = clean.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('no JSON in model reply');
  return JSON.parse(clean.slice(a, b + 1));
}
