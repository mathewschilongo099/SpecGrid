// Usage: node scripts/images.mjs [--limit 30] [--upgrade] [--dry]
// Downloads one product photo for each MobileAPI device that has none, saves it in scripts/images/,
// and sets "image" on the device. With --upgrade it also replaces small thumbnails with full-size
// photos. Photos are copied to public/img/devices/ at build time (see scripts/sync-images.mjs).
// Costs a few MobileAPI credits per device.
import { mkdir, readFile, writeFile, stat, unlink } from 'node:fs/promises';
import { basename } from 'node:path';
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
const upgrade = args.includes('--upgrade');
const BASE = 'https://api.mobileapi.dev';
const SMALL = 30 * 1024; // anything under 30 KB is a thumbnail
const MAX = 2_500_000; // refuse huge files so pages stay fast
const OUT = new URL('./images/', import.meta.url);
const MISSING_FILE = new URL('./_missing.json', OUT);
const HIRES_FAILED_FILE = new URL('./_hires_failed.json', OUT);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const auth = { accept: 'application/json', Authorization: `Bearer ${key}` };

function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'webp';
  if (buf.subarray(0, 3).toString() === 'GIF') return 'gif';
  return null;
}

const kb = (buf) => `${Math.round(buf.length / 1024)} KB`;

async function download(url) {
  if (!url) return null;
  const abs = /^https?:/i.test(url) ? url : BASE + (url.startsWith('/') ? '' : '/') + url;
  // Only send the API key to MobileAPI itself, never to another host.
  const headers = new URL(abs).host === 'api.mobileapi.dev' ? auth : {};
  const res = await fetch(abs, { signal: AbortSignal.timeout(30000), headers });
  if (!res.ok) {
    console.log(`    download failed: ${res.status}`);
    return null;
  }
  const type = res.headers.get('content-type') || '';
  let buf = Buffer.from(await res.arrayBuffer());
  if (type.includes('json')) {
    // Some endpoints wrap the image as base64 inside JSON.
    try {
      const j = JSON.parse(buf.toString());
      buf = Buffer.from(String(j.image_b64 ?? j.image ?? j.data ?? '').replace(/^data:[^,]*,/, ''), 'base64');
    } catch {
      return null;
    }
  }
  if (!sniff(buf)) {
    console.log(`    not an image (${type || 'unknown type'}, ${buf.length} bytes)`);
    return null;
  }
  if (buf.length > MAX) {
    console.log(`    too large to use (${kb(buf)})`);
    return null;
  }
  return buf;
}

function fromB64(b64) {
  if (!b64) return null;
  const buf = Buffer.from(String(b64).replace(/^data:[^,]*,/, ''), 'base64');
  return buf.length > 300 && sniff(buf) ? buf : null;
}

async function api(path) {
  const res = await fetch(BASE + path, { signal: AbortSignal.timeout(20000), headers: auth });
  if (res.status === 401) throw new Error('401 Unauthorized: check MOBILEAPI_KEY');
  if (res.status === 429) throw new Error('429 Rate limit reached');
  if (res.status === 400) throw new Error('400 Bad request (may mean out of credits)');
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

async function findItem(name) {
  const json = await api(`/devices/search/?name=${encodeURIComponent(name)}&limit=5`);
  const list = Array.isArray(json) ? json : json?.results ?? json?.devices ?? [];
  const want = slugify(name);
  return list.find((it) => {
    const brand = String(it.manufacturer_name ?? '');
    const n = String(it.name ?? '');
    return slugify(n.toLowerCase().startsWith(brand.toLowerCase()) ? n : `${brand} ${n}`) === want;
  });
}

// Try the photo link on the search result, then the device's image list. Returns the biggest found.
async function bestPhoto(item) {
  let buf = await download(item.image_url).catch(() => null);
  if (buf && buf.length > SMALL) return buf;
  if (item.id != null) {
    const list = await api(`/devices/${item.id}/images/?limit=3`).catch((e) => {
      console.log(`    image list: ${e.message}`);
      return null;
    });
    const arr = Array.isArray(list) ? list : list?.results ?? [];
    const pick = arr.find((i) => i.is_official) ?? arr[0];
    const big = pick ? await download(pick.image_url).catch(() => null) : null;
    if (big && big.length > (buf?.length ?? 0)) buf = big;
  }
  return buf;
}

async function readSet(file) {
  try {
    return new Set(JSON.parse(await readFile(file, 'utf8')));
  } catch {
    return new Set();
  }
}
async function sizeOf(imagePath) {
  try {
    return (await stat(new URL(`./${basename(imagePath)}`, OUT))).size;
  } catch {
    return null;
  }
}

const missing = await readSet(MISSING_FILE);
const hiresFailed = await readSet(HIRES_FAILED_FILE);

let done = 0;
for (const slug of await listSlugs()) {
  if (done >= limit) break;
  const d = await readDevice(slug);
  if (!d || d.source !== 'mobileapi') continue;

  let mode = null;
  if (!d.image) {
    if (!missing.has(slug)) mode = 'new';
  } else if (upgrade && !hiresFailed.has(slug)) {
    const size = await sizeOf(d.image);
    if (size !== null && size < SMALL) mode = 'upgrade';
  }
  if (!mode) continue;

  console.log(`${mode === 'new' ? 'Photo' : 'Upgrade'}: ${slug}`);
  let item;
  try {
    item = await findItem(d.name);
  } catch (e) {
    console.error(`  ! ${e.message}`);
    if (/\b(401|429|400)\b/.test(e.message)) break;
    continue;
  }
  let buf = null;
  try {
    buf = item ? await bestPhoto(item) : null;
  } catch (e) {
    console.error(`  ! ${e.message}`);
    if (/\b(401|429|400)\b/.test(e.message)) break;
  }
  if (mode === 'new' && (!buf || buf.length <= SMALL) && item) buf = buf ?? fromB64(item.image_b64);

  if (mode === 'upgrade') {
    if (!buf || buf.length <= SMALL) {
      console.log('  - no larger photo available, keeping the current one');
      hiresFailed.add(slug);
      continue;
    }
  } else if (!buf) {
    console.log('  - no image found');
    missing.add(slug);
    continue;
  }

  const ext = sniff(buf);
  if (!dry) {
    await mkdir(OUT, { recursive: true });
    await writeFile(new URL(`${slug}.${ext}`, OUT), buf);
    const old = d.image && basename(d.image) !== `${slug}.${ext}` ? basename(d.image) : null;
    if (old) await unlink(new URL(`./${old}`, OUT)).catch(() => {});
    await writeDevice(slug, { ...d, image: `/img/devices/${slug}.${ext}` });
  }
  console.log(`  + ${slug}.${ext} (${kb(buf)})`);
  done++;
  await sleep(400);
}
if (!dry) {
  await mkdir(OUT, { recursive: true });
  const save = (file, set) => writeFile(file, JSON.stringify([...set].sort(), null, 2) + '\n');
  if (missing.size) await save(MISSING_FILE, missing);
  if (hiresFailed.size) await save(HIRES_FAILED_FILE, hiresFailed);
}
console.log(`${dry ? '[dry run] ' : ''}Images: ${done} saved.`);
