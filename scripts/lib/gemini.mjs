// Gemini with Google Search grounding. Used by discover.mjs and the gemini-web source.
// Needs GEMINI_API_KEY. Override the model with GEMINI_MODEL.
const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

/** Ask Gemini a question with Google Search enabled. Returns { text, urls }. */
export async function askGrounded(prompt) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    signal: AbortSignal.timeout(90000),
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0.1 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = await res.json();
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
