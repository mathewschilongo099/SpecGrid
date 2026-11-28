import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const DEVICES_DIR = fileURLToPath(new URL('../../src/content/devices/', import.meta.url));

export async function listSlugs() {
  await mkdir(DEVICES_DIR, { recursive: true });
  return (await readdir(DEVICES_DIR)).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));
}

export async function readDevice(slug) {
  try {
    return JSON.parse(await readFile(join(DEVICES_DIR, `${slug}.json`), 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

export async function writeDevice(slug, device) {
  await mkdir(DEVICES_DIR, { recursive: true });
  await writeFile(join(DEVICES_DIR, `${slug}.json`), JSON.stringify(device, null, 2) + '\n');
}

/**
 * Merge fresh data over an existing record: new values win, untouched fields are kept.
 * Fields the incoming record leaves undefined never overwrite existing values.
 */
export function merge(existing, incoming) {
  const fresh = Object.fromEntries(Object.entries(incoming).filter(([, v]) => v !== undefined));
  const specs = { ...existing.specs };
  for (const [group, rows] of Object.entries(fresh.specs ?? {})) {
    specs[group] = { ...(specs[group] ?? {}), ...rows };
  }
  const sources = new Set(
    [...(existing.source ?? '').split('+'), ...(fresh.source ?? '').split('+')].filter((s) => s && s !== 'sample'),
  );
  return {
    ...existing,
    ...fresh,
    metrics: { ...existing.metrics, ...fresh.metrics },
    specs,
    source: sources.size ? [...sources].join('+') : fresh.source ?? existing.source,
  };
}
