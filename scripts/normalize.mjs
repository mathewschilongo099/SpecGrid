// Usage: node scripts/normalize.mjs [--dry]
// Re-reads each live device's stored memory options (e.g. "128GB 8GB RAM, 256GB 8GB RAM" or
// "128 GB, 256 GB RAM: 8 GB12 GB") and sets the base storage and RAM numbers from them.
// Fixes values such as "256 GB RAM" that came from mixed-up text. No API calls, no credits used.
import { listSlugs, readDevice, writeDevice } from './lib/store.mjs';

const dry = process.argv.includes('--dry');
const toGB = (n, unit) => Number(n) * (String(unit).toUpperCase() === 'TB' ? 1024 : 1);

export function parseMemory(text) {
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

if (import.meta.url === new URL(process.argv[1], 'file://').href || process.argv[1]?.endsWith('normalize.mjs')) {
  let fixed = 0;
  for (const slug of await listSlugs()) {
    const d = await readDevice(slug);
    if (!d || d.source === 'sample') continue;
    const text = d.specs?.Memory?.Configurations;
    if (!text) continue;
    const { storageGB, ramGB } = parseMemory(text);
    const metrics = { ...d.metrics };
    let changed = false;
    if (ramGB !== undefined && metrics.ramGB !== ramGB) {
      metrics.ramGB = ramGB;
      changed = true;
    } else if (ramGB === undefined && metrics.ramGB > 64) {
      delete metrics.ramGB; // an impossible value is better left out than shown
      changed = true;
    }
    if (storageGB !== undefined && metrics.storageGB !== storageGB) {
      metrics.storageGB = storageGB;
      changed = true;
    }
    if (!changed) continue;
    console.log(`  ~ ${slug}: RAM ${d.metrics.ramGB ?? '-'} -> ${metrics.ramGB ?? '-'}, storage ${d.metrics.storageGB ?? '-'} -> ${metrics.storageGB ?? '-'}`);
    if (!dry) await writeDevice(slug, { ...d, metrics });
    fixed++;
  }
  console.log(`${dry ? '[dry run] ' : ''}Normalized ${fixed} device(s).`);
}
