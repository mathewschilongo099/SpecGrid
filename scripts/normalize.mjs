// Usage: node scripts/normalize.mjs [--dry]
// Re-reads text already stored for each live device and corrects numbers that were parsed wrongly:
//   - base storage and RAM from the memory options ("128GB 8GB RAM, ..." or "128 GB, 256 GB RAM: 8 GB12 GB")
//   - screen refresh rate and peak brightness from the panel text (touch sampling rate is not refresh rate)
//   - price: only the verified prices in scripts/prices.json are kept; unverified source prices are removed
// No API calls, no credits used.
import { readFile } from 'node:fs/promises';
import { listSlugs, readDevice, writeDevice } from './lib/store.mjs';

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

function parseDisplay(panel) {
  // The source uses non-breaking spaces ("Touch\u00a0sampling\u00a0rate"), so turn them into normal spaces first.
  const text = String(panel ?? '').replace(/[\u00a0\u2009\u202f]/g, ' ');
  // "Touch sampling rate 480 Hz" is how often the screen reads touches, not how often it redraws.
  const withoutTouch = text.replace(/touch sampling rate[^,]*?\d+\s*Hz/gi, ' ');
  const hz = [...withoutTouch.matchAll(/(\d{2,3})\s*Hz/gi)].map((m) => Number(m[1])).filter((n) => n >= 30 && n <= 360);
  const nits = [...text.matchAll(/(\d{3,5})\s*nit/gi)].map((m) => Number(m[1]));
  return {
    refreshHz: hz.length ? Math.max(...hz) : undefined,
    peakNits: nits.length ? Math.max(...nits) : undefined,
  };
}

let fixed = 0;
for (const slug of await listSlugs()) {
  const d = await readDevice(slug);
  if (!d || d.source === 'sample') continue;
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
  if (panel) {
    const { refreshHz, peakNits } = parseDisplay(panel);
    if (refreshHz !== undefined && metrics.refreshHz !== refreshHz) {
      notes.push(`refresh ${metrics.refreshHz ?? '-'} -> ${refreshHz} Hz`);
      metrics.refreshHz = refreshHz;
    } else if (refreshHz === undefined && metrics.refreshHz > 240) {
      notes.push(`refresh ${metrics.refreshHz} removed`);
      delete metrics.refreshHz;
    }
    if (peakNits !== undefined && metrics.peakNits !== peakNits) {
      notes.push(`brightness ${metrics.peakNits ?? '-'} -> ${peakNits} nits`);
      metrics.peakNits = peakNits;
    }
  }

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
  if (!dry) await writeDevice(slug, { ...d, metrics });
  fixed++;
}
console.log(`${dry ? '[dry run] ' : ''}Normalized ${fixed} device(s).`);
