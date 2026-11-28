// Source: Gemini + Google Search. A FALLBACK for devices the spec APIs don't know.
// Needs GEMINI_API_KEY. Values come from web pages found by search, so every number is
// range-checked, the device name must match the search term, and records are labelled "gemini-web".
import { slugify, put, cleanSpecs, GROUPS } from '../lib/schema.mjs';
import { askGrounded, parseJson } from '../lib/gemini.mjs';

export const fallback = true; // only runs when the other sources found nothing for a term
export const delayMs = 6500; // keeps under the Gemini free-tier request rate

const RANGES = {
  displayInches: [3, 20], refreshHz: [24, 540], peakNits: [100, 10000], cpuCores: [2, 64],
  ramGB: [1, 256], storageGB: [8, 8192], mainCameraMP: [2, 300], batteryMAh: [500, 30000],
  batteryWh: [10, 200], chargeW: [3, 500], weightG: [50, 5000], thicknessMM: [2, 60], priceUSD: [20, 10000],
};
const CATEGORIES = ['smartphones', 'laptops', 'tablets'];

const promptFor = (query) => `Today is ${new Date().toISOString().slice(0, 10)}.
Use Google Search to find the official specifications of the consumer device "${query}". Prefer the manufacturer's own page, then reputable spec sites.
Reply with ONE JSON object and nothing else. If you cannot find this exact device, reply {"device": null}.
Use null for anything you could not confirm. Never guess or estimate.
{"device": {
  "name": "full marketing name including the brand",
  "brand": "brand",
  "category": "smartphones" | "laptops" | "tablets",
  "released": "YYYY-MM",
  "metrics": {
    "displayInches": number, "refreshHz": number, "peakNits": number, "cpuCores": number,
    "ramGB": number (base configuration), "storageGB": number (base configuration),
    "mainCameraMP": number (phones only), "batteryMAh": number (phones and tablets), "batteryWh": number (laptops),
    "chargeW": number, "weightG": number, "thicknessMM": number, "priceUSD": number (launch price in USD)
  },
  "specs": {
    "Display": {"Panel": string, "Resolution": string},
    "Performance": {"Chipset": string},
    "Memory": {"Configurations": string},
    "Camera": {"Rear cameras": string},
    "Connectivity": {"Wireless & ports": string},
    "Software": {"OS": string},
    "Design": {"Build": string}
  }
}}`;

const tokens = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

function toDevice(raw, query) {
  if (!raw || typeof raw !== 'object') return null;
  const brand = String(raw.brand ?? '').trim();
  let name = String(raw.name ?? '').trim();
  if (!brand || !name || !CATEGORIES.includes(raw.category)) return null;
  if (!name.toLowerCase().startsWith(brand.toLowerCase())) name = `${brand} ${name}`;
  if (!/^\d{4}(-\d{2})?$/.test(String(raw.released ?? ''))) return null;

  // The model must have found the device that was asked for, not a neighbour.
  const have = new Set(tokens(name));
  const want = tokens(query);
  if (!want.length || want.filter((t) => have.has(t)).length / want.length < 0.6) return null;

  const metrics = {};
  for (const [key, [lo, hi]] of Object.entries(RANGES)) {
    const v = raw.metrics?.[key];
    if (typeof v === 'number' && v >= lo && v <= hi) put(metrics, key, v);
  }
  const specs = {};
  for (const group of GROUPS) {
    const rows = raw.specs?.[group];
    if (rows && typeof rows === 'object') specs[group] = rows;
  }
  return {
    slug: slugify(name),
    device: { name, brand, category: raw.category, released: String(raw.released), source: 'gemini-web', metrics, specs: cleanSpecs(specs) },
  };
}

/** Look up one device by name. Returns [{ slug, device }] (0 or 1 items). */
export async function fetchPhones(query) {
  const { text, urls } = await askGrounded(promptFor(query));
  const mapped = toDevice(parseJson(text).device, query);
  if (!mapped) return [];
  if (urls.length) {
    const hosts = [...new Set(urls.map((u) => { try { return new URL(u).hostname; } catch { return ''; } }).filter(Boolean))];
    console.log(`    web sources: ${hosts.slice(0, 3).join(', ')}`);
  }
  return [mapped];
}
