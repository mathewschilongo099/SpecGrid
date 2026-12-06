/** Collapse whitespace (including non-breaking spaces) and trim. */
export const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** "Card slot" -> "cardSlot". Returns '' when nothing usable is left. */
export function camelCase(label) {
  const words = clean(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  return words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w)).join('');
}

/** First whole number in a string: "1,284 devices" -> 1284. */
export function toInt(s) {
  const m = clean(s).replace(/,/g, '').match(/\d+/);
  return m ? Number(m[0]) : null;
}

/** Resolve a possibly-relative URL against a base. Returns null if it cannot be parsed. */
export function absUrl(href, base) {
  if (!href) return null;
  try {
    return new URL(href, base).href;
  } catch {
    return null;
  }
}

/** "a, b; c" -> ["a", "b", "c"] */
export const splitList = (s) =>
  clean(s)
    .split(/\s*[,;]\s*/)
    .filter(Boolean);
