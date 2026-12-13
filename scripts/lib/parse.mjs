// Shared parsing and text-cleaning helpers. Used by scripts/sources/*.mjs and scripts/normalize.mjs
// so ingestion and the daily normalize step always agree.

// ---------------------------------------------------------------------------
// Main camera megapixels
// ---------------------------------------------------------------------------

const MP = /(\d+(?:\.\d+)?)\s*MP\b/gi;
// Label written before the number: "Wide angle: 200MP", "Main: 50 MP". "Ultra-wide" is not the main lens.
const LABEL_BEFORE = /(?<!ultra[\s-]*)\b(?:wide(?:[\s-]*angle)?|main)(?:\s+(?:camera|lens|sensor))?\s*[:=–-]?\s*$/i;
// Label written after the number, GSMArena style: "50 MP, f/1.8, 24mm (wide), 1/1.56"".
const LABEL_AFTER = /\(\s*(?:wide(?:[\s-]*angle)?|main)\s*\)/i;

/**
 * Megapixels of the main sensor from a rear-camera text.
 * 1. Lenses explicitly labelled "wide" / "wide angle" / "main" win (ultra-wide never counts).
 * 2. Otherwise the highest-resolution sensor listed.
 */
export function mainCameraMP(text) {
  const t = String(text ?? '');
  const found = [...t.matchAll(MP)];
  if (!found.length) return undefined;
  const lenses = found.map((m, i) => {
    const end = m.index + m[0].length;
    const prevEnd = i ? found[i - 1].index + found[i - 1][0].length : 0;
    const nextStart = i + 1 < found.length ? found[i + 1].index : t.length;
    const main =
      LABEL_BEFORE.test(t.slice(prevEnd, m.index)) || LABEL_AFTER.test(t.slice(end, Math.min(nextStart, end + 120)));
    return { mp: Number(m[1]), main };
  });
  const labelled = lenses.filter((l) => l.main);
  return Math.max(...(labelled.length ? labelled : lenses).map((l) => l.mp));
}

// ---------------------------------------------------------------------------
// Screen refresh rate
// ---------------------------------------------------------------------------

// "Touch sampling rate 240 Hz", "PWM dimming 1440Hz"  (label first)
const NON_REFRESH_LABEL_FIRST = /\b(?:touch[\s-]*(?:sampling|response|report)|sampling|pwm)[^,;\n]{0,40}?\d{2,4}\s*Hz/gi;
// "480Hz touch sampling", "2160Hz PWM"  (number first)
const NON_REFRESH_NUMBER_FIRST = /\d{2,4}\s*Hz\s+(?:(?:high[\s-]frequency|instant)\s+)?(?:touch[\s-]*sampling|pwm)/gi;

/** Remove Hz values that describe touch sampling or PWM dimming, not how often the picture redraws. */
export function stripNonRefreshHz(text) {
  return String(text ?? '').replace(/[\u00a0\u2009\u202f]/g, ' ').replace(NON_REFRESH_LABEL_FIRST, ' ').replace(NON_REFRESH_NUMBER_FIRST, ' ');
}

/** Highest realistic screen refresh rate allowed per category. Touch sampling rates (240, 300, 480...) sit above it. */
export const maxRefreshHz = (category) => (category === 'laptops' ? 360 : 185);

/** Highest visual refresh rate in a text, or undefined. Ignores touch sampling, PWM and out-of-range values. */
export function refreshRate(text, category) {
  const cap = maxRefreshHz(category);
  const all = [...stripNonRefreshHz(text).matchAll(/(?<!\d)(\d{2,4})\s*Hz/gi)]
    .map((m) => Number(m[1]))
    .filter((n) => n >= 30 && n <= cap);
  return all.length ? Math.max(...all) : undefined;
}

// ---------------------------------------------------------------------------
// Spec text clean-up (mashed strings from source APIs)
// ---------------------------------------------------------------------------

const OS_NAMES = 'Android|iOS|iPadOS|HarmonyOS|ColorOS|OriginOS|HyperOS|MIUI|OxygenOS|FuntouchOS|Windows|macOS|ChromeOS';
const OS_GLUE = new RegExp(`\\b(${OS_NAMES})(\\d)`, 'g');

/** Idempotent: running it on already-clean text changes nothing. */
export function cleanSpecText(value) {
  if (typeof value !== 'string') return value;
  let t = value.replace(/[\u00a0\u2009\u202f]/g, ' '); // non-breaking spaces from the source
  // Drop the "Buy memory card" link text some sources glue onto the storage list.
  t = t.replace(/\s*Buy memory card\s*/gi, ' ');
  // Colour depth: "AMOLED1,07G colors" -> "AMOLED, 1.07B colors"; "P-OLED16,7M colors" -> "P-OLED, 16.7M colors"
  const colours = (_, pre, whole, frac, unit, word) =>
    `${pre ? `${pre}, ` : ''}${whole}.${frac}${/^g$/i.test(unit) ? 'B' : /^m$/i.test(unit) ? 'M' : ` ${unit}`} ${word}`;
  t = t.replace(/([A-Za-z)])\s*(\d+)[,.](\d+)\s*(G|M|billions?)\s*(colou?rs)/gi, colours);
  t = t.replace(/()(\d+)[,.](\d+)\s*(G|M)\s*(colou?rs)/gi, colours);
  // Polish units: "1800 nitów [cd/m²]" -> "1800 nits" (with a comma when the next field is glued on)
  t = t.replace(/\bnit(?:s|ów|ow|y)?\s*\[cd\/m[²2]\](?=[A-Za-z])/gi, 'nits, ');
  t = t.replace(/\bnit(?:s|ów|ow|y)?\s*\[cd\/m[²2]\]/gi, 'nits');
  // Run-together chipset fields (fixed GSMArena labels): "8450Processor clock:", "GHzNumber of cores:", "8GPU:"
  t = t.replace(/(\S)(Processor clock\s*:)/g, '$1 | $2');
  t = t.replace(/(\S)(Number of cores\s*:)/g, '$1 | $2');
  t = t.replace(/(\S)(GPU\s*:)/g, '$1 | $2');
  // Run-together values: "460 ppimax.", "240 Hz1216 x 2640", "DCI-P3∼89.4%"
  t = t.replace(/\b(ppi)(?=max\b)/gi, '$1, ');
  t = t.replace(/(\d\s*Hz)(?=\d)/g, '$1, ');
  t = t.replace(/([A-Za-z0-9%])∼(?=\d)/g, '$1, ~').replace(/∼/g, '~');
  // Storage / RAM lists: "256 GB512 GB" -> "256 GB / 512 GB"
  t = t.replace(/(\d+\s*(?:GB|TB))(?=\d)/gi, '$1 / ');
  // "Android16" -> "Android 16"
  t = t.replace(OS_GLUE, '$1 $2');
  // Whole value repeated: "Supported Supported" -> "Supported"
  t = t.replace(/^(.{2,}?)(?:\s+\1)+$/i, '$1');
  return t.replace(/[ \t]{2,}/g, ' ').trim();
}

/** Apply cleanSpecText to every value of a { Group: { Label: value } } specs object. */
export function cleanSpecValues(specs) {
  const out = {};
  for (const [group, rows] of Object.entries(specs ?? {})) {
    out[group] = Object.fromEntries(Object.entries(rows ?? {}).map(([k, v]) => [k, cleanSpecText(v)]));
  }
  return out;
}
