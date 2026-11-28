// Reads API keys for a provider from the environment. Several forms work, so you can add keys any time:
//   GEMINI_API_KEY, GEMINI_API_KEYS (comma list), GEMINI_API_KEY_2 ... GEMINI_API_KEY_9
export function keysFor(name) {
  const up = name.toUpperCase();
  const out = [];
  const add = (v) => {
    for (const k of String(v ?? '').split(/[,\s]+/)) if (k && !out.includes(k)) out.push(k);
  };
  add(process.env[`${up}_API_KEY`]);
  add(process.env[`${up}_API_KEYS`]);
  for (let i = 2; i <= 9; i++) add(process.env[`${up}_API_KEY_${i}`]);
  return out;
}
