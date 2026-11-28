// Copies product photos from scripts/images/ to public/img/devices/ so the site can serve them.
// Runs automatically before `npm run build` and `npm run dev`.
import { mkdir, readdir, copyFile } from 'node:fs/promises';

const SRC = new URL('./images/', import.meta.url);
const DEST = new URL('../public/img/devices/', import.meta.url);

let files = [];
try {
  files = (await readdir(SRC)).filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f));
} catch {}
await mkdir(DEST, { recursive: true });
for (const f of files) await copyFile(new URL(f, SRC), new URL(f, DEST));
console.log(`Synced ${files.length} device images.`);
