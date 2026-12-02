// Copies product photos from scripts/images/ to public/img/devices/ so the site can serve them.
// Runs automatically before `npm run build` and `npm run dev`.
// The photos from the data source are tiny (about 100 px), so small ones are cleaned up and enlarged
// with a smooth resampling filter. That removes the blocky look of browser stretching; it cannot add detail.
// If the image library is missing or fails, photos are copied unchanged and the build still succeeds.
import { mkdir, readdir, readFile, writeFile, copyFile } from 'node:fs/promises';

const SRC = new URL('./images/', import.meta.url);
const DEST = new URL('../public/img/devices/', import.meta.url);
const TARGET = 480; // longest side after enlarging, in pixels

let sharp = null;
try {
  sharp = (await import('sharp')).default;
} catch {
  console.log('Image library not available: copying photos unchanged.');
}

let files = [];
try {
  files = (await readdir(SRC)).filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f));
} catch {}
await mkdir(DEST, { recursive: true });

let enlarged = 0;
for (const f of files) {
  const from = new URL(f, SRC);
  const to = new URL(f, DEST);
  if (sharp && !/^(brand|banner|logo|favicon|page)--/.test(f)) {
    try {
      const input = await readFile(from);
      const meta = await sharp(input).metadata();
      if (meta.width && meta.height && Math.max(meta.width, meta.height) < TARGET - 40) {
        let img = sharp(input)
          .median(3) // softens JPEG blockiness before enlarging
          .resize({ width: TARGET, height: TARGET, fit: 'inside', kernel: 'lanczos3' })
          .sharpen({ sigma: 0.9 });
        img = meta.format === 'jpeg' ? img.jpeg({ quality: 92 }) : img.png({ palette: true, quality: 90, compressionLevel: 9 });
        await writeFile(to, await img.toBuffer());
        enlarged++;
        continue;
      }
    } catch (e) {
      console.log(`  ! could not enlarge ${f}: ${e.message}`);
    }
  }
  await copyFile(from, to);
}
console.log(`Synced ${files.length} device images (${enlarged} enlarged).`);
