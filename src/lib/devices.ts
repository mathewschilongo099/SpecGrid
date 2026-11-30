import admin from '../data/admin.json';
import { getCollection, type CollectionEntry } from 'astro:content';
import { releaseTs } from './format';

export type Device = CollectionEntry<'devices'>;

/** Data-collection ids may or may not include the extension depending on Astro version. */
export const slugOf = (d: Device): string => d.id.replace(/\.json$/, '');

export const urlFor = (d: Device): string => `/${d.data.category}/${slugOf(d)}`;

/** Devices hidden or deleted in the admin dashboard (src/data/admin.json). */
const hidden = new Set<string>((admin as { hidden?: string[] }).hidden ?? []);

/** All visible devices, newest first. */
export async function allDevices(): Promise<Device[]> {
  const list = (await getCollection('devices')).filter((d) => !d.data.draft && !hidden.has(slugOf(d)));
  return list.sort(
    (a, b) =>
      releaseTs(b.data.released) - releaseTs(a.data.released) ||
      a.data.name.localeCompare(b.data.name),
  );
}
