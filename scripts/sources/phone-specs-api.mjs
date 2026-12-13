// Free source: community Phone Specs API (https://github.com/azharimm/phone-specs-api).
// It is community-hosted and may move. Override with PHONE_SPECS_API_URL if it does.
import { slugify, num, put, cleanSpecs } from '../lib/schema.mjs';
import { mainCameraMP, refreshRate } from '../lib/parse.mjs';

const BASE = (process.env.PHONE_SPECS_API_URL || 'https://phone-specs-api.vercel.app').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path) {
  const res = await fetch(BASE + path, { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${path}`);
  const json = await res.json();
  if (json.status === false) throw new Error(`API reported an error for ${path}`);
  return json.data;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const CORES = { dual: 2, quad: 4, hexa: 6, octa: 8, nona: 9, deca: 10 };

function releasedFrom(text = '') {
  const year = text.match(/(\d{4})/)?.[1];
  if (!year) return undefined;
  const mi = MONTHS.findIndex((m) => text.toLowerCase().includes(m));
  return mi >= 0 ? `${year}-${String(mi + 1).padStart(2, '0')}` : year;
}

function sectionGroup(title, key) {
  if (title === 'Platform') return key === 'OS' ? 'Software' : 'Performance';
  return { Display: 'Display', Memory: 'Memory', 'Main Camera': 'Camera', 'Selfie camera': 'Camera', Battery: 'Battery', Network: 'Connectivity', Comms: 'Connectivity', Body: 'Design', Sound: 'Design', Features: 'Design', Misc: 'Price' }[title];
}

function toDevice(d) {
  const flat = {};
  const specs = {};
  for (const sec of d.specifications ?? []) {
    for (const s of sec.specs ?? []) {
      const value = Array.isArray(s.val) ? s.val.join(' ').trim() : String(s.val ?? '').trim();
      flat[`${sec.title}|${s.key}`] = value;
      const group = sectionGroup(sec.title, s.key);
      if (!group) continue;
      const label = sec.title.includes('camera') || sec.title.includes('Camera') ? `${sec.title} ${s.key}` : s.key;
      (specs[group] ??= {})[label] = value;
    }
  }
  const pick = (title, re) => Object.entries(flat).filter(([k]) => k.startsWith(title + '|')).map(([, v]) => v).join(' ').match(re);
  const metrics = {};
  put(metrics, 'displayInches', num(flat['Display|Size']));
  put(metrics, 'refreshHz', refreshRate(flat['Display|Type'], 'smartphones')); // ignores touch sampling / PWM
  const nits = [...(flat['Display|Type'] ?? '').matchAll(/(\d{3,5})\s*nits/gi)].map((m) => Number(m[1]));
  put(metrics, 'peakNits', nits.length ? Math.max(...nits) : undefined);
  const core = (flat['Platform|CPU'] ?? '').match(/(dual|quad|hexa|octa|nona|deca)-core/i);
  put(metrics, 'cpuCores', core ? CORES[core[1].toLowerCase()] : undefined);
  const first = (flat['Memory|Internal'] ?? '').split(',')[0] ?? '';
  const st = first.match(/^\s*(\d+)\s*(GB|TB)/i);
  put(metrics, 'storageGB', st ? Number(st[1]) * (st[2].toUpperCase() === 'TB' ? 1024 : 1) : undefined);
  put(metrics, 'ramGB', num(first.match(/(\d+)\s*GB\s*RAM/i)?.[1]));
  // Lens list only (not the Features / Video rows). Prefers the lens labelled wide / main, else the largest sensor.
  const lensText = Object.entries(flat)
    .filter(([k]) => k.startsWith('Main Camera|') && !/video|features/i.test(k))
    .map(([, v]) => v)
    .join(' ; ');
  put(metrics, 'mainCameraMP', mainCameraMP(lensText));
  put(metrics, 'batteryMAh', num(pick('Battery', /(\d{3,5})\s*mAh/i)?.[1]));
  put(metrics, 'chargeW', num((flat['Battery|Charging'] ?? '').match(/(\d+)\s*W/)?.[1]));
  put(metrics, 'weightG', num((flat['Body|Weight'] ?? '').match(/(\d+(?:\.\d+)?)\s*g\b/)?.[1]));
  put(metrics, 'thicknessMM', num((flat['Body|Dimensions'] ?? '').match(/[\d.]+\s*x\s*[\d.]+\s*x\s*([\d.]+)\s*mm/)?.[1]));
  put(metrics, 'priceUSD', num((flat['Misc|Price'] ?? '').match(/\$\s*([\d,.]+)/)?.[1]));

  const brand = d.brand || d.phone_name?.split(' ')[0];
  const name = d.phone_name?.toLowerCase().startsWith(brand.toLowerCase()) ? d.phone_name : `${brand} ${d.phone_name}`;
  return {
    slug: slugify(name),
    device: {
      name: d.phone_name,
      brand,
      category: 'smartphones',
      released: releasedFrom(d.release_date || flat['Launch|Status'] || ''),
      source: 'phone-specs-api',
      metrics,
      specs: cleanSpecs(specs),
    },
  };
}

/** Search by name and return up to `limit` normalized devices: [{ slug, device }]. */
export async function fetchPhones(query, limit = 3) {
  const found = await get(`/search?query=${encodeURIComponent(query)}`);
  const list = (found.phones ?? found ?? []).slice(0, limit);
  const out = [];
  for (const p of list) {
    try {
      out.push(toDevice(await get(`/${p.slug}`)));
    } catch (e) {
      console.warn(`  ! ${p.phone_name ?? p.slug}: ${e.message}`);
    }
    await sleep(300);
  }
  return out;
}
