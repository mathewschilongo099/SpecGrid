import type { DateInfo, DeviceDetail, Section } from './types';
import { inferCategory } from './category';

const DASH = '—';

/** "cardSlot" -> "Card slot", "35mmJack" -> "35mm Jack" */
export function humanize(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function formatDate(info: DateInfo | null | undefined): string | null {
  if (!info) return null;
  const iso = info.iso;
  if (!iso) return info.raw;
  const [y, m, d] = iso.split('-').map(Number);
  if (!m) return String(y);
  const date = new Date(Date.UTC(y, m - 1, d || 1));
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    ...(d ? { day: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

const firstValue = (s?: Section | null): string | undefined => (s ? Object.values(s)[0] : undefined);

export interface Highlight {
  label: string;
  value: string;
  sub?: string;
}

/** The four "Key Highlights": Display, Processor, Camera / Audio / Sensors, Battery. */
export function highlights(d: DeviceDetail): Highlight[] {
  const inches = d.display?.size?.match(/(\d+(?:\.\d+)?)\s*(?:inches|inch|in\b|")/i)?.[1];
  const display: Highlight = {
    label: 'Display',
    value: inches ? `${inches}″` : d.display?.type ?? DASH,
    sub: inches ? d.display?.resolution ?? d.display?.type : d.display?.resolution,
  };

  const processor: Highlight = {
    label: 'Processor',
    value: d.platform?.chipset ?? d.platform?.cpu ?? DASH,
    sub: d.platform?.os,
  };

  let third: Highlight;
  const mainCamera = firstValue(d.cameras?.main);
  if (mainCamera) {
    const mp = mainCamera.match(/(\d+(?:\.\d+)?)\s*MP/i)?.[1];
    const selfie = firstValue(d.cameras?.selfie);
    third = {
      label: 'Camera',
      value: mp ? `${mp} MP` : mainCamera,
      sub: selfie ? `Selfie: ${selfie}` : d.cameras?.main?.video,
    };
  } else if (d.audio && Object.keys(d.audio).length > 0) {
    third = { label: 'Audio', value: d.audio.loudspeaker ?? firstValue(d.audio) ?? DASH, sub: d.audio['35mmJack'] ? `3.5mm jack: ${d.audio['35mmJack']}` : undefined };
  } else if (d.features?.sensors) {
    const sensors = d.features.sensors.split(',').map((s) => s.trim());
    third = { label: 'Sensors', value: sensors[0] ?? DASH, sub: sensors.slice(1, 4).join(', ') || undefined };
  } else {
    third = { label: inferCategory(d.name) === 'headphones' ? 'Audio' : 'Camera', value: DASH };
  }

  const mah = d.battery?.type?.match(/([\d,]+)\s*mAh/i)?.[1];
  const battery: Highlight = {
    label: 'Battery',
    value: mah ? `${mah} mAh` : d.battery?.type ?? DASH,
    sub: d.battery?.charging,
  };

  return [display, processor, third, battery];
}

/** Three short specs for cards: display, camera/audio, battery (processor fills in if one is missing). */
export function quickSpecs(d: DeviceDetail): { label: string; value: string }[] {
  const [display, processor, third, battery] = highlights(d);
  return [display, third, battery, processor]
    .filter((h) => h.value !== DASH)
    .slice(0, 3)
    .map((h) => ({ label: h.label, value: h.value }));
}

export interface SpecSection {
  title: string;
  rows: [string, string][];
}

const rowsOf = (s?: Section | null): [string, string][] =>
  Object.entries(s ?? {}).map(([k, v]) => [humanize(k), v] as [string, string]);

/** Spec tables in display order. Sections the page does not have are left out. */
export function buildSections(d: DeviceDetail): SpecSection[] {
  const misc: [string, string][] = [];
  if (d.colors.length) misc.push(['Colors', d.colors.join(', ')]);
  if (d.models.length) misc.push(['Models', d.models.join(', ')]);

  const sections: SpecSection[] = [
    { title: 'Network', rows: rowsOf(d.network) },
    { title: 'Body', rows: rowsOf(d.dimensions) },
    { title: 'Display', rows: rowsOf(d.display) },
    { title: 'Platform', rows: rowsOf(d.platform) },
    { title: 'Memory', rows: rowsOf(d.memory) },
    { title: 'Main camera', rows: rowsOf(d.cameras?.main) },
    { title: 'Selfie camera', rows: rowsOf(d.cameras?.selfie) },
    { title: 'Audio', rows: rowsOf(d.audio) },
    { title: 'Battery', rows: rowsOf(d.battery) },
    { title: 'Connectivity', rows: rowsOf(d.connectivity) },
    { title: 'Features', rows: rowsOf(d.features) },
  ];

  const extras = Object.entries(d.extra ?? {});
  const miscExtra = extras.find(([name]) => name === 'misc');
  sections.push({ title: 'Misc', rows: [...misc, ...rowsOf(miscExtra?.[1])] });
  for (const [name, section] of extras) {
    if (name !== 'misc') sections.push({ title: name, rows: rowsOf(section) });
  }

  return sections.filter((s) => s.rows.length > 0);
}
