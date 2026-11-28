// Usage: node scripts/images.mjs [--limit 30] [--dry]
// Downloads one product photo for each MobileAPI device that has none, saves it in scripts/images/,
// and sets "image" on the device. Photos are copied to public/img/devices/ at build time
// (see scripts/sync-images.mjs). Costs about 2 MobileAPI credits per new device.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { listSlugs, readDevice, writeDevice } from './lib/store.mjs';
import { slugify } from './lib/schema.mjs';

const key = process.env.MOBILEAPI_KEY;
if (!key) {
  console.log('MOBILEAPI_KEY is not set. Skipping images.');
  process.exit(0);
}

const args = process.argv.slice(2);
const limit = Number(args[args.indexOf('--limit') + 1]) || 30;
const dry = args.includes('--dry');
const BASE = 'https://api.mobileapi.dev';
const OUT = new URL('./images/', import.meta.url);
const MISSING_FILE = new URL('./_missing.json', OUT);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'webp';
  if (buf.subarray(0, 3).toString() === 'GIF') return 'gif';
  return null;
}

async function fromUrl(url) {
  if (!url) return null;
  const abs = /^https?:/i.test(url) ? url : BASE + (url.startsWith('/') ? '' : '/') + url;
  // Only send the API key to MobileAPI itself, never to another host.
  const headers = new URL(abs).host === 'api.mobileapi.dev' ? { Authorization: `Bearer ${key}` } : {};
  const res = await fetch(abs, { signal: AbortSignal.timeout(20000), headers });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  return buf.length > 1500 && buf.length < 2_000_000 && sniff(buf) ? buf : null;
}

function fromB64(b64) {
  if (!b64) return null;
  const buf = Buffer.from(String(b64).replace(/^data:[^,]*,/, ''), 'base64');
  return buf.length > 300 && sniff(buf) ? buf : null;
}

async function findItem(name) {
  const res = await fetch(`${BASE}/devices/search/?name=${encodeURIComponent(name)}&limit=5`, {
    signal: AbortSignal.timeout(20000),
    headers: { accept: 'application/json', Authorization: `Bearer ${key}` },
  });
  if (res.status === 401) throw new Error('401 Unauthorized: check MOBILEAPI_KEY');
  if (res.status === 429) throw new Error('429 Rate limit reached');
  if (res.status === 400) throw new Error('400 Bad request (may mean out of credits)');
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  const json = await res.json();
  const list = Array.isArray(json) ? json : json?.results ?? json?.devices ?? [];
  const want = slugify(name);
  return list.find((it) => {
    const brand = String(it.manufacturer_name ?? '');
    const n = String(it.name ?? '');
    return slugify(n.toLowerCase().startsWith(brand.toLowerCase()) ? n : `${brand} ${n}`) === want;
  });
}

let missing = new Set();
try {
  missing = new Set(JSON.parse(await readFile(MISSING_FILE, 'utf8')));
} catch {}

let done = 0;
for (const slug of await listSlugs()) {
  if (done >= limit) break;
  const d = await readDevice(slug);
  if (!d || d.source !== 'mobileapi' || d.image || missing.has(slug)) continue;
  let item;
  try {
    item = await findItem(d.name);
  } catch (e) {
    console.error(`  ! ${slug}: ${e.message}`);
    if (/\b(401|429|400)\b/.test(e.message)) break;
    continue;
  }
  const buf = item ? (await fromUrl(item.image_url).catch(() => null)) ?? fromB64(item.image_b64) : null;
  if (!buf) {
    console.log(`  - no image found for ${slug}`);
    missing.add(slug);
    continue;
  }
  const ext = sniff(buf);
  if (!dry) {
    await mkdir(OUT, { recursive: true });
    await writeFile(new URL(`${slug}.${ext}`, OUT), buf);
    await writeDevice(slug, { ...d, image: `/img/devices/${slug}.${ext}` });
  }
  console.log(`  + ${slug}.${ext} (${Math.round(buf.length / 1024)} KB)`);
  done++;
  await sleep(400);
}
if (!dry && missing.size) {
  await mkdir(OUT, { recursive: true });
  await writeFile(MISSING_FILE, JSON.stringify([...missing].sort(), null, 2) + '\n');
}
console.log(`${dry ? '[dry run] ' : ''}Images: ${done} saved.`);
