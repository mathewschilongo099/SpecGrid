// Usage: node scripts/normalize.mjs [--dry]
// Re-reads text already stored for each live device and corrects numbers that were parsed wrongly:
//   - base storage and RAM from the memory options ("128GB 8GB RAM, ..." or "128 GB, 256 GB RAM: 8 GB12 GB")
//   - screen refresh rate and peak brightness from the panel text (touch sampling and PWM are not refresh rate;
//     values above 185 Hz on phones/tablets or 360 Hz on laptops are rejected)
//   - main camera megapixels from the rear-camera text (the wide/main lens, never just the first "NN MP")
//   - mashed spec strings ("256 GB512 GB", "Android16", "nitów [cd/m²]") get spacing and units fixed
//   - price: only the verified prices in scripts/prices.json are kept; unverified source prices are removed
// Devices with source "sample" or "manual" are never touched.
// No API calls, no credits used.
import { readFile } from 'node:fs/promises';
import { listSlugs, readDevice, writeDevice } from './lib/store.mjs';
import { mainCameraMP, refreshRate, maxRefreshHz, cleanSpecValues } from './lib/parse.mjs';

const dry = process.argv.includes('--dry');
const toGB = (n, unit) => Number(n) * (String(unit).toUpperCase() === 'TB' ? 1024 : 1);

let prices = {};
try {
  prices = JSON.parse(await readFile(new URL('./prices.json', import.meta.url), 'utf8'));
} catch {}

function parseMemory(text) {
  const t = String(text ?? '');
  // Format A: "128GB 8GB RAM, 256GB 8GB RAM" (storage and RAM side by side). Only used when there is no "RAM:" list.
  if (!/RAM\s*:/i.test(t)) {
    const pair = [...t.matchAll(/(\d+)\s*(GB|TB)\s*(\d+)\s*GB\s*RAM/gi)][0];
    if (pair && Number(pair[3]) <= 64) return { storageGB: toGB(pair[1], pair[2]), ramGB: Number(pair[3]) };
  }
  // Format B: "128 GB, 256 GB, 512 GB RAM: 8 GB12 GB" (storage list, then a RAM list). Base = smallest of each.
  const at = t.search(/RAM/i);
  const left = at >= 0 ? t.slice(0, at) : t;
  const right = at >= 0 ? t.slice(at) : '';
  const storage = [...left.matchAll(/(\d+)\s*(GB|TB)/gi)].map((m) => toGB(m[1], m[2])).filter((n) => n >= 16);
  const ram = [...right.matchAll(/(\d+)\s*GB/gi)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= 64);
  return {
    storageGB: storage.length ? Math.min(...storage) : undefined,
    ramGB: ram.length ? Math.min(...ram) : undefined,
  };
}

function parseDisplay(panel, other, category) {
  // The source uses non-breaking spaces ("Touch\u00a0sampling\u00a0rate"), so turn them into normal spaces first.
  const text = String(panel ?? '').replace(/[\u00a0\u2009\u202f]/g, ' ');
  // Touch sampling (240, 480 Hz...) and PWM dimming (1440 Hz...) are stripped, and anything above the
  // category's realistic maximum is ignored. The Panel text wins; "Other" is only a fallback.
  const hz = refreshRate(text, category) ?? refreshRate(String(other ?? '').replace(/[\u00a0\u2009\u202f]/g, ' '), category);
  const nits = [...text.matchAll(/(\d{3,5})\s*nit/gi)].map((m) => Number(m[1]));
  return {
    refreshHz: hz,
    peakNits: nits.length ? Math.max(...nits) : undefined,
  };
}

/** Rear-camera lens text from the stored specs (mobileapi: "Main camera"; phone-specs-api: "Main Camera Triple"...). */
function mainCameraText(d) {
  const cam = d.specs?.Camera ?? {};
  const keys = Object.keys(cam).filter((k) => /^main camera/i.test(k) && !/video|feature/i.test(k));
  return keys.length ? keys.map((k) => cam[k]).join(' ; ') : '';
}

let fixed = 0;
for (const slug of await listSlugs()) {
  const d = await readDevice(slug);
  if (!d || d.source === 'sample' || String(d.source ?? '').startsWith('manual')) continue;
  const metrics = { ...d.metrics };
  const notes = [];

  const memText = d.specs?.Memory?.Configurations;
  if (memText) {
    const { storageGB, ramGB } = parseMemory(memText);
    if (ramGB !== undefined && metrics.ramGB !== ramGB) {
      notes.push(`RAM ${metrics.ramGB ?? '-'} -> ${ramGB}`);
      metrics.ramGB = ramGB;
    } else if (ramGB === undefined && metrics.ramGB > 64) {
      notes.push(`RAM ${metrics.ramGB} removed`);
      delete metrics.ramGB; // an impossible value is better left out than shown
    }
    if (storageGB !== undefined && metrics.storageGB !== storageGB) {
      notes.push(`storage ${metrics.storageGB ?? '-'} -> ${storageGB}`);
      metrics.storageGB = storageGB;
    }
  }

  const panel = d.specs?.Display?.Panel;
  const otherDisplay = d.specs?.Display?.Other;
  if (panel || otherDisplay) {
    const { refreshHz, peakNits } = parseDisplay(panel, otherDisplay, d.category);
    if (refreshHz !== undefined && metrics.refreshHz !== refreshHz) {
      notes.push(`refresh ${metrics.refreshHz ?? '-'} -> ${refreshHz} Hz`);
      metrics.refreshHz = refreshHz;
    } else if (refreshHz === undefined && metrics.refreshHz > maxRefreshHz(d.category)) {
      notes.push(`refresh ${metrics.refreshHz} removed`);
      delete metrics.refreshHz; // a touch sampling rate is better left out than shown as a refresh rate
    }
    if (peakNits !== undefined && metrics.peakNits !== peakNits) {
      notes.push(`brightness ${metrics.peakNits ?? '-'} -> ${peakNits} nits`);
      metrics.peakNits = peakNits;
    }
  }

  // Main camera: prefer the lens labelled wide / main, else the largest sensor. Only phones (or devices that
  // already have the metric) are touched, so tablets and laptops do not gain a camera score.
  if (d.category === 'smartphones' || metrics.mainCameraMP !== undefined) {
    const mp = mainCameraMP(mainCameraText(d));
    if (mp !== undefined && metrics.mainCameraMP !== mp) {
      notes.push(`main camera ${metrics.mainCameraMP ?? '-'} -> ${mp} MP`);
      metrics.mainCameraMP = mp;
    }
  }

  // Spec text: fix run-together words, foreign units and duplicated values (idempotent).
  const cleaned = cleanSpecValues(d.specs);
  let specsFixed = 0;
  for (const [g, rows] of Object.entries(cleaned)) {
    for (const [k, v] of Object.entries(rows)) if (v !== d.specs[g][k]) specsFixed++;
  }
  if (specsFixed) notes.push(`${specsFixed} spec text field(s) cleaned`);

  // Price: verified list only. Anything else shows "Check price" on the site.
  const verified = prices[slug];
  if (verified && typeof verified.usd === 'number') {
    if (metrics.priceUSD !== verified.usd) {
      notes.push(`price ${metrics.priceUSD ?? '-'} -> ${verified.usd}`);
      metrics.priceUSD = verified.usd;
    }
  } else if (metrics.priceUSD !== undefined) {
    notes.push(`unverified price ${metrics.priceUSD} removed`);
    delete metrics.priceUSD;
  }

  if (!notes.length) continue;
  console.log(`  ~ ${slug}: ${notes.join(', ')}`);
  if (!dry) await writeDevice(slug, { ...d, metrics, specs: cleaned });
  fixed++;
}
console.log(`${dry ? '[dry run] ' : ''}Normalized ${fixed} device(s).`);
