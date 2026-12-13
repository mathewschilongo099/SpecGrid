// Source: MobileAPI.dev (https://mobileapi.dev/docs/). Needs a free API key in MOBILEAPI_KEY.
// Covers phones, tablets and laptops. Each request costs about 1 credit.
import { slugify, num, put, cleanSpecs } from '../lib/schema.mjs';
import { mainCameraMP, refreshRate, cleanSpecValues } from '../lib/parse.mjs';

const BASE = 'https://api.mobileapi.dev';
const CATEGORY = { phone: 'smartphones', tablet: 'tablets', laptop: 'laptops' };
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const CORES = { dual: 2, quad: 4, hexa: 6, octa: 8, nona: 9, deca: 10 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path) {
  const key = process.env.MOBILEAPI_KEY;
  if (!key) throw new Error('MOBILEAPI_KEY is not set');
  const res = await fetch(BASE + path, {
    signal: AbortSignal.timeout(20000),
    headers: { accept: 'application/json', Authorization: `Bearer ${key}` },
  });
  if (res.status === 401) throw new Error('401 Unauthorized: check MOBILEAPI_KEY');
  if (res.status === 429) throw new Error('429 Rate limit reached: try again later');
  if (res.status === 400) throw new Error('400 Bad request (this can also mean you are out of credits)');
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${path}`);
  return res.json();
}

const s = (v) => (v === undefined || v === null ? '' : String(v).trim());
const maxOf = (text, re) => {
  const all = [...s(text).matchAll(re)].map((m) => Number(m[1]));
  return all.length ? Math.max(...all) : undefined;
};

function releasedFrom(text) {
  const year = s(text).match(/(\d{4})/)?.[1];
  if (!year) return undefined;
  const mi = MONTHS.findIndex((m) => s(text).toLowerCase().includes(m));
  return mi >= 0 ? `${year}-${String(mi + 1).padStart(2, '0')}` : year;
}

function toDevice(d) {
  const category = CATEGORY[d.device_type];
  if (!category) return null; // wearables etc. are not part of the site
  const brand = s(d.manufacturer_name || d.manufacturer?.name);
  if (!brand || !d.name) return null;
  const name = d.name.toLowerCase().startsWith(brand.toLowerCase()) ? d.name : `${brand} ${d.name}`;

  const display = d.display ?? {};
  const platform = d.platform ?? {};
  const memory = d.memory ?? {};
  const battery = d.battery ?? {};
  const body = d.body ?? {};
  const mc = d.main_camera ?? {};
  const sc = d.selfie_camera ?? {};
  const comms = d.comms ?? {};
  const net = d.network ?? {};
  const feat = d.features ?? {};
  const snd = d.sound ?? {};
  const misc = d.misc ?? {};

  const firstConfig = s(memory.internal).split(',')[0] || s(d.storage).split(',')[0];
  const st = firstConfig.match(/^\s*(\d+)\s*(GB|TB)/i);
  const cpu = s(platform.cpu).match(/(dual|quad|hexa|octa|nona|deca)-?\s*core/i);
  const dims = s(body.dimensions).match(/[\d.]+\s*x\s*[\d.]+\s*x\s*([\d.]+)\s*mm/);

  const metrics = {};
  put(metrics, 'displayInches', num(s(display.size).match(/([\d.]+)\s*(?:inches|")/i)?.[1] ?? s(d.screen_resolution).match(/([\d.]+)\s*"/)?.[1]));
  // Touch sampling and PWM dimming frequencies are not refresh rates (see scripts/lib/parse.mjs).
  put(metrics, 'refreshHz', refreshRate(`${display.type} ${display.other}`, category));
  put(metrics, 'peakNits', maxOf(`${display.type} ${display.other}`, /(\d{3,5})\s*nits/gi));
  put(metrics, 'cpuCores', cpu ? CORES[cpu[1].toLowerCase()] : undefined);
  put(metrics, 'storageGB', st ? Number(st[1]) * (st[2].toUpperCase() === 'TB' ? 1024 : 1) : undefined);
  put(metrics, 'ramGB', num((firstConfig.match(/(\d+)\s*GB\s*RAM/i) ?? s(d.hardware).match(/(\d+)\s*GB\s*RAM/i))?.[1]));
  // Prefers the lens labelled wide / main; otherwise the highest-resolution sensor. Never just the first "NN MP".
  put(metrics, 'mainCameraMP', mainCameraMP(s(mc.modules)) ?? mainCameraMP(s(d.camera)));
  const mah = (s(battery.type).match(/(\d{3,5})\s*mAh/i) ?? s(d.battery_capacity).match(/(\d{3,5})\s*mAh/i))?.[1];
  put(metrics, 'batteryMAh', num(mah));
  put(metrics, 'batteryWh', num((s(battery.type) + ' ' + s(d.battery_capacity)).match(/(\d+(?:\.\d+)?)\s*Wh/i)?.[1]));
  put(metrics, 'chargeW', num(s(battery.charging).match(/(\d+)\s*W\b/)?.[1]));
  put(metrics, 'weightG', num((s(body.weight) || s(d.weight)).match(/(\d+(?:\.\d+)?)\s*g\b/)?.[1]));
  put(metrics, 'thicknessMM', num(dims?.[1] ?? s(d.thickness).match(/([\d.]+)\s*mm/)?.[1]));
  put(metrics, 'priceUSD', num(s(misc.price).match(/\$\s*([\d,.]+)/)?.[1]));

  const specs = cleanSpecValues(cleanSpecs({
    Display: { Panel: display.type, Size: display.size, Resolution: display.resolution, Protection: display.protection, Other: display.other },
    Performance: { Chipset: platform.chipset, CPU: platform.cpu, GPU: platform.gpu },
    Memory: { Configurations: memory.internal || d.storage, 'Card slot': memory.card_slot, Other: memory.other },
    Camera: {
      'Main camera': mc.modules, 'Main camera features': mc.features, 'Main camera video': mc.video,
      'Selfie camera': sc.modules, 'Selfie camera video': sc.video,
    },
    Battery: { Type: battery.type, Charging: battery.charging },
    Connectivity: {
      Network: net.technology, Speed: net.speed, 'Wi-Fi': comms.wlan, Bluetooth: comms.bluetooth,
      Positioning: comms.positioning, NFC: comms.nfc, USB: comms.usb, Radio: comms.radio,
    },
    Software: { OS: platform.os },
    Design: {
      Dimensions: body.dimensions, Weight: body.weight || d.weight, Build: body.build, SIM: body.sim, Other: body.other,
      Speakers: snd.loudspeaker, '3.5mm jack': snd.audio_jack, Sensors: feat.sensors, 'Other features': feat.other,
    },
    Price: { Price: misc.price },
  }));

  const device = {
    name: d.name,
    brand,
    category,
    released: releasedFrom(d.release_date),
    source: 'mobileapi',
    metrics,
    specs,
  };
  return { slug: slugify(name), device };
}

/** Search by name and return up to `limit` normalized devices: [{ slug, device }]. */
export async function fetchPhones(query, limit = 3) {
  const found = await get(`/devices/search/?name=${encodeURIComponent(query)}&limit=${Math.min(limit, 30)}`);
  const list = Array.isArray(found) ? found : found?.results ?? found?.devices ?? [];
  const out = [];
  for (const item of list.slice(0, limit)) {
    try {
      // Search rows may be short; fetch the full record only when the spec groups are missing.
      const full = item.display || item.platform ? item : await get(`/devices/${item.id}/`);
      const mapped = full && toDevice(full);
      if (mapped) out.push(mapped);
    } catch (e) {
      console.warn(`  ! ${item.name ?? item.id}: ${e.message}`);
    }
    await sleep(300);
  }
  return out;
}
