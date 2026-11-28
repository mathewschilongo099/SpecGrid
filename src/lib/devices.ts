import { getCollection, type CollectionEntry } from 'astro:content';
import { releaseTs } from './format';

export type Device = CollectionEntry<'devices'>;

/** Data-collection ids may or may not include the extension depending on Astro version. */
export const slugOf = (d: Device): string => d.id.replace(/\.json$/, '');

export const urlFor = (d: Device): string => `/${d.data.category}/${slugOf(d)}`;

/** All devices, newest first. */
export async function allDevices(): Promise<Device[]> {
  const list = await getCollection('devices');
  return list.sort(
    (a, b) =>
      releaseTs(b.data.released) - releaseTs(a.data.released) ||
      a.data.name.localeCompare(b.data.name),
  );
}
