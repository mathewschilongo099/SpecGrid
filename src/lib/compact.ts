// Builds the short, readable spec table shown on a device page (GSMArena style: about 8 groups, one short line per row).
// The stored spec text comes from outside sources and is often glued together, repeated or cut off.
// Nothing here changes stored data: it only decides what is shown. Every row is skipped when its value is missing.

type Specs = Record<string, Record<string, unknown>>;
export type Row = [string, string];
export type Group = { group: string; rows: Row[] };

const MAX = 110;

/** Plain text: no odd spaces, no cut-off marker, no repeated list items. */
export function clean(v: unknown): string {
  let s = String(v ?? '')
    .replace(/[   ]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/(\.\.\.|…)\s*$/, '')
    .trim();
  s = dedupe(s);
  return s;
}

/** "nanoSIM, nanoSIM" -> "nanoSIM"; "Supported Supported" -> "Supported". */
function dedupe(s: string): string {
  const parts = s.split(/,\s*/);
  const seen = new Set<string>();
  const kept = parts.filter((p) => {
    const k = p.trim().toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  s = kept.join(', ');
  const w = s.split(' ');
  if (w.length >= 2 && w.length % 2 === 0 && w.slice(0, w.length / 2).join(' ') === w.slice(w.length / 2).join(' ')) s = w.slice(0, w.length / 2).join(' ');
  return s;
}

/** Shortens to one readable line, cutting at a word. */
function short(s: string, max = MAX): string {
  const t = clean(s);
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return cut.replace(/[\s,;:(\-]+\S*$/, '').replace(/[\s,;:(\-]+$/, '') + '…';
}

const get = (specs: Specs, group: string, key: string): string => clean(specs?.[group]?.[key]);
const nums = (s: string, re: RegExp) => [...s.matchAll(re)].map((m) => Number(m[1]));
const fmt = (n: number) => n.toLocaleString('en-US');
const unique = <T,>(a: T[]) => [...new Set(a)];

function firstOf(...vals: (string | undefined)[]) {
  return vals.find((v) => v && v.trim()) ?? '';
}

// ---------- Display ----------
function panelType(text: string): string {
  const t = text.replace(/[ ]/g, ' ');
  const found: string[] = [];
  const add = (re: RegExp, label: string) => re.test(t) && found.push(label);
  add(/LTPO/i, 'LTPO');
  add(/Dynamic AMOLED/i, 'Dynamic AMOLED');
  if (!found.length || !/AMOLED/i.test(found.join())) {
    if (/AMOLED/i.test(t)) found.push('AMOLED');
    else if (/P-?OLED/i.test(t)) found.push('P-OLED');
    else if (/OLED/i.test(t)) found.push('OLED');
  }
  if (!found.some((f) => /OLED/.test(f))) {
    if (/IPS/i.test(t)) found.push('IPS LCD');
    else if (/Mini-?LED/i.test(t)) found.push('Mini-LED');
    else if (/TFT/i.test(t)) found.push('TFT LCD');
    else if (/LCD/i.test(t)) found.push('LCD');
  }
  return found.join(' ');
}

function refreshRate(panel: string, extra: string, metric?: number): number | undefined {
  const noTouch = `${panel} ${extra}`
    .replace(/[ ]/g, ' ')
    .replace(/touch\s*sampling\s*rate[^A-Za-z]*?\d+\s*Hz/gi, ' ')
    .replace(/Maximum:\s*240\s*Hz/gi, ' ');
  const hz = nums(noTouch, /(\d{2,3})\s*Hz/gi).filter((n) => n >= 30 && n <= 240);
  if (hz.length) return Math.max(...hz);
  return metric && metric <= 240 ? metric : undefined;
}

function display(specs: Specs, m: Record<string, number>): Row[] {
  const panel = get(specs, 'Display', 'Panel');
  const extra = get(specs, 'Display', 'Other');
  const all = `${panel} ${extra}`;
  const rows: Row[] = [];
  const type = [panelType(all)];
  const hz = refreshRate(panel, extra, m.refreshHz);
  if (hz) type.push(`${hz} Hz`);
  const nits = m.peakNits ?? Math.max(0, ...nums(all, /(\d{3,5})\s*nit/gi));
  if (nits) type.push(`${fmt(nits)} nits peak`);
  const typeText = type.filter(Boolean).join(', ');
  if (typeText) rows.push(['Type', typeText]);

  const inches = m.displayInches ?? Number((get(specs, 'Display', 'Size').match(/(\d+(?:\.\d+)?)/) ?? [])[1]);
  const res = get(specs, 'Display', 'Resolution').replace(/\s*pixels?/i, ' px').replace(/(\d)\s*x\s*(\d)/g, '$1 x $2');
  const ppi = (all.match(/(\d{3})\s*ppi/i) ?? [])[1];
  const size = [inches ? `${inches}"` : '', res ? (/px/.test(res) ? res : `${res} px`) : ''].filter(Boolean).join(', ');
  if (size) rows.push(['Size', size + (ppi ? ` (~${ppi} ppi)` : '')]);
  const prot = get(specs, 'Display', 'Protection');
  if (prot && !/^(no|none|n\/a)$/i.test(prot)) rows.push(['Protection', short(prot, 60)]);
  return rows;
}

// ---------- Platform ----------
function platform(specs: Specs): Row[] {
  const rows: Row[] = [];
  const os = get(specs, 'Software', 'OS')
    .replace(/(Android|iOS|iPadOS|HarmonyOS)\s*(\d)/gi, '$1 $2')
    .replace(/,?\s*(?:upgradable to [^,]+|up to \d+ major [^,]*?upgrades?)/gi, '')
    .replace(/\s*,\s*,/g, ',');
  if (os) rows.push(['OS', short(os, 80)]);
  const chipRaw = get(specs, 'Performance', 'Chipset');
  const chip = chipRaw.split(/Processor clock|Number of cores|GPU\s*:|CPU\s*:/i)[0].trim();
  if (chip) rows.push(['Chipset', short(chip, 80)]);
  const cpu = get(specs, 'Performance', 'CPU');
  const cores = (`${cpu} ${chipRaw}`.match(/(\d+)\s*cores?/i) ?? (chipRaw.match(/Number of cores:\s*(\d+)/i)) ?? [])[1];
  const clock = (`${cpu} ${chipRaw}`.match(/(\d+(?:\.\d+)?)\s*GHz/i) ?? [])[1];
  const cpuLine = [cores ? `${cores}-core` : '', clock ? `up to ${clock} GHz` : ''].filter(Boolean).join(', ');
  if (cpuLine) rows.push(['CPU', cpuLine]);
  else if (cpu) rows.push(['CPU', short(cpu, 80)]);
  const gpu = get(specs, 'Performance', 'GPU') || (chipRaw.match(/GPU:\s*([^]*)$/i) ?? [])[1] || '';
  if (gpu) rows.push(['GPU', short(gpu, 60)]);
  return rows;
}

// ---------- Memory ----------
const gbText = (n: number) => (n >= 1024 && n % 1024 === 0 ? `${n / 1024} TB` : n >= 1000 && n % 1000 === 0 ? `${n / 1000} TB` : `${n} GB`);
const toGb = (n: string, u: string) => Number(n) * (u.toUpperCase() === 'TB' ? 1024 : 1);

function memory(specs: Specs, m: Record<string, number>): Row[] {
  const rows: Row[] = [];
  const cfg = get(specs, 'Memory', 'Configurations').replace(/Available in \d+ variants?:?\s*/gi, '');
  let storage: number[] = [];
  let ram: number[] = [];
  const at = cfg.search(/RAM\s*:/i);
  if (at >= 0) {
    storage = [...cfg.slice(0, at).matchAll(/(\d+)\s*(GB|TB)/gi)].map((x) => toGb(x[1], x[2]));
    ram = [...cfg.slice(at).matchAll(/(\d+)\s*GB/gi)].map((x) => Number(x[1]));
  } else if (/RAM/i.test(cfg)) {
    const everyRam = cfg.split(/,\s*/).every((x) => /RAM/i.test(x));
    const pairs = everyRam ? [...cfg.matchAll(/(\d+)\s*(GB|TB)\s*(\d+)\s*GB\s*RAM/gi)] : [];
    storage = pairs.map((x) => toGb(x[1], x[2]));
    ram = pairs.map((x) => Number(x[3]));
    if (!pairs.length) {
      for (const seg of cfg.split(/,\s*/)) {
        if (/RAM/i.test(seg)) ram.push(...[...seg.matchAll(/(\d+)\s*GB/gi)].map((x) => Number(x[1])));
        else storage.push(...[...seg.matchAll(/(\d+)\s*(GB|TB)/gi)].map((x) => toGb(x[1], x[2])));
      }
    }
  }
  storage = unique(storage.filter((n) => n >= 16)).sort((a, b) => a - b);
  ram = unique(ram.filter((n) => n >= 1 && n <= 64)).sort((a, b) => a - b);
  const parts = [storage.length ? `${storage.map(gbText).join(' / ')} storage` : '', ram.length ? `${ram.map((n) => `${n} GB`).join(' / ')} RAM` : ''].filter(Boolean);
  if (!parts.length && (m.storageGB || m.ramGB)) parts.push(...[m.storageGB ? `${gbText(m.storageGB)} storage` : '', m.ramGB ? `${m.ramGB} GB RAM` : ''].filter(Boolean));
  if (parts.length) rows.push(['Internal', parts.join(', ')]);
  const card = get(specs, 'Memory', 'Card slot');
  if (card && !/unspecified|unknown|n\/a/i.test(card)) rows.push(['Card slot', /unsupported|^no/i.test(card) ? 'No' : /support|yes|microsd/i.test(card) ? 'Yes' : short(card, 40)]);
  return rows;
}

// ---------- Camera ----------
const LENS = /(Ultra-?\s?wide(?: angle)?|Wide(?: angle)?|Main|Telephoto|Periscope(?: telephoto)?|Macro|Depth|Monochrome)\s*(?:\([^)]*\))?\s*:/gi;

function videoLine(text: string): string {
  const t = text.replace(/[ ]/g, ' ');
  const found: [number, number][] = [];
  for (const mt of t.matchAll(/(8K|4K|2K|1440p|1080p?|720p?)\b[^:@\n]*?(?:video)?\s*[:@]\s*((?:\d{2,3}\s*fps(?:,\s*)?)+)/gi)) {
    const res = mt[1].toUpperCase().startsWith('8') ? 8000 : mt[1].toUpperCase().startsWith('4') ? 4000 : mt[1].startsWith('2') ? 2000 : mt[1].startsWith('14') ? 1440 : mt[1].startsWith('1') ? 1080 : 720;
    const fps = Math.max(...nums(mt[2], /(\d{2,3})\s*fps/gi));
    found.push([res, fps]);
  }
  for (const mt of t.matchAll(/(8K|4K|1080p?|720p?)\s*@\s*(\d{2,3})\s*fps/gi)) {
    const k = mt[1].toUpperCase();
    found.push([k.startsWith('8') ? 8000 : k.startsWith('4') ? 4000 : k.startsWith('1') ? 1080 : 720, Number(mt[2])]);
  }
  if (!found.length) return '';
  const top = Math.max(...found.map((f) => f[0]));
  const fps = Math.max(...found.filter((f) => f[0] === top).map((f) => f[1]));
  const name = top === 8000 ? '8K' : top === 4000 ? '4K' : top === 2000 ? '2K' : top === 1440 ? '1440p' : top === 1080 ? '1080p' : '720p';
  return `${name}@${fps}fps`;
}

function lensLines(text: string): string[] {
  const t = text.replace(/[ ]/g, ' ');
  const parts = t.split(LENS);
  const lines: string[] = [];
  if (parts.length > 2) {
    for (let i = 1; i < parts.length; i += 2) {
      const kind = parts[i].replace(/\s+/g, ' ').toLowerCase().replace(/ angle/, '').replace('ultra- wide', 'ultra-wide').replace('ultrawide', 'ultra-wide');
      const body = parts[i + 1] ?? '';
      const mp = (body.match(/(\d+(?:\.\d+)?)\s*MP/i) ?? [])[1];
      if (!mp) continue;
      const f = (body.match(/f\/\s*(\d+(?:\.\d+)?)/i) ?? [])[1];
      const bits = [f ? `f/${f}` : '', /OIS/i.test(body) ? 'OIS' : ''].filter(Boolean);
      lines.push(`${mp} MP ${kind}${bits.length ? ` (${bits.join(', ')})` : ''}`);
    }
    if (lines.length) return lines;
  }
  // "48 MP, f/1.8, ... + 8 MP, f/2.2" style: one line per lens.
  const chunks = t.split(/(?:\s*\|\s*)|(?<=[A-Za-z)"'˚°µ])(?=\d+(?:\.\d+)?\s?MPx?\b)/g).map((c) => c.trim()).filter(Boolean);
  for (const c of chunks) {
    const mp = (c.match(/^(\d+(?:\.\d+)?)\s?MP/i) ?? [])[1];
    if (!mp) continue;
    const f = (c.match(/f\/\s*(\d+(?:\.\d+)?)/i) ?? [])[1];
    const kindRaw = (c.match(/\b(ultra-?\s?wide|telephoto|periscope|macro|depth|wide|standard|main)\b/i) ?? [])[1];
    const kind = kindRaw ? kindRaw.replace(/ultra-?\s?wide/i, 'ultra-wide').replace(/standard/i, 'main') : '';
    const bits = [f ? `f/${f}` : '', /OIS/i.test(c) ? 'OIS' : ''].filter(Boolean);
    lines.push(`${mp} MP${kind ? ` ${kind.toLowerCase()}` : ''}${bits.length ? ` (${bits.join(', ')})` : ''}`);
  }
  return lines;
}

function camera(specs: Specs, m: Record<string, number>): Row[] {
  const rows: Row[] = [];
  const main = get(specs, 'Camera', 'Main camera');
  const lenses = main ? lensLines(main) : [];
  if (lenses.length) rows.push(['Main camera', lenses.slice(0, 4).join('\n')]);
  else if (main) rows.push(['Main camera', short(main, 100)]);
  else if (m.mainCameraMP) rows.push(['Main camera', `${m.mainCameraMP} MP`]);
  const video = videoLine(get(specs, 'Camera', 'Main camera video'));
  if (video) rows.push(['Video', video]);
  const selfie = get(specs, 'Camera', 'Selfie camera');
  if (selfie) {
    const mp = (selfie.match(/(\d+(?:\.\d+)?)\s*MP/i) ?? [])[1];
    const f = (selfie.match(/f\/\s*(\d+(?:\.\d+)?)/i) ?? [])[1];
    const sv = videoLine(get(specs, 'Camera', 'Selfie camera video'));
    const line = mp ? [`${mp} MP`, f ? `f/${f}` : '', sv].filter(Boolean).join(', ') : short(selfie, 80);
    rows.push(['Selfie camera', line]);
  }
  return rows;
}

// ---------- Battery ----------
function battery(specs: Specs, m: Record<string, number>): Row[] {
  const cap = m.batteryMAh ?? Number((get(specs, 'Battery', 'Type').replace(/,/g, '').match(/(\d{3,5})\s*mAh/i) ?? [])[1]);
  const charging = get(specs, 'Battery', 'Charging');
  const wired = m.chargeW ?? Math.max(0, ...nums(charging, /(\d{2,3})\s*W/g).filter((n) => n <= 300));
  const wireless = (charging.match(/(\d{1,3})\s*W\s*wireless/i) ?? [])[1];
  const type = get(specs, 'Battery', 'Type');
  const li = (type.match(/Li-?(?:Po|Ion)|Si-?C(?:ar)?/i) ?? [])[0];
  const rows: Row[] = [];
  if (cap) rows.push(['Capacity', `${fmt(cap)} mAh${li ? ` (${/^Si/i.test(li) ? 'silicon-carbon' : li})` : ''}`]);
  const charge = [wired ? `${wired}W wired` : '', wireless ? `${wireless}W wireless` : ''].filter(Boolean).join(', ');
  if (charge) rows.push(['Charging', charge]);
  return rows;
}

// ---------- Connectivity ----------
function connectivity(specs: Specs): Row[] {
  const rows: Row[] = [];
  const net = get(specs, 'Connectivity', 'Network');
  if (net) rows.push(['Network', short(net.replace(/\s+,/g, ',').replace(/,\s*(?=\S)/g, ' / ').replace(/\s*\/\s*/g, ' / '), 60)]);
  const wifiRaw = get(specs, 'Connectivity', 'Wi-Fi');
  let wifi = '';
  const gen = [...wifiRaw.matchAll(/Wi-?Fi\s*([4-8]E?)\b/gi)].map((x) => x[1].toUpperCase());
  if (gen.length) wifi = `Wi-Fi ${gen.sort().pop()}`;
  else if (/\/(7|6E?)\b/.test(wifiRaw)) wifi = `Wi-Fi ${(wifiRaw.match(/\/(7|6E?)\b[^/]*$/i) ? wifiRaw.match(/\/(7|6E?)\b/g)!.pop()!.slice(1) : '6')}`;
  else if (/802\.11/.test(wifiRaw)) wifi = short((wifiRaw.match(/802\.11\s*[a-z0-9/]+/i) ?? [''])[0].replace(/\s+/g, ' '), 40);
  else if (/^yes$/i.test(wifiRaw)) wifi = 'Yes';
  if (wifi) rows.push(['Wi-Fi', wifi]);
  const bt = get(specs, 'Connectivity', 'Bluetooth');
  const btv = (bt.match(/(\d+(?:\.\d+)?)/) ?? [])[1] ?? (wifiRaw.match(/Bluetooth\s*(\d+(?:\.\d+)?)/i) ?? [])[1];
  if (btv) rows.push(['Bluetooth', btv]);
  const pos = get(specs, 'Connectivity', 'Positioning');
  if (pos) rows.push(['Positioning', short(pos.replace(/\s*\(.*?\)/g, ''), 70)]);
  const nfc = get(specs, 'Connectivity', 'NFC');
  if (nfc) rows.push(['NFC', /^(no|unsupported|none)/i.test(nfc) ? 'No' : 'Yes']);
  const usb = get(specs, 'Connectivity', 'USB');
  if (usb) rows.push(['USB', short(usb, 50)]);
  const radio = get(specs, 'Connectivity', 'Radio');
  if (radio) rows.push(['FM radio', /^(no|unsupported|none)/i.test(radio) ? 'No' : 'Yes']);
  return rows;
}

// ---------- Body ----------
function body(specs: Specs, m: Record<string, number>): Row[] {
  const rows: Row[] = [];
  const dimRaw = get(specs, 'Design', 'Dimensions');
  const dim = [...dimRaw.matchAll(/(\d+(?:\.\d+)?)/g)].slice(0, 3).map((x) => Number(x[1]));
  if (dim.length === 3) rows.push(['Dimensions', `${dim.join(' x ')} mm`]);
  else if (/mm/i.test(dimRaw)) rows.push(['Thickness', `${(dimRaw.match(/(\d+(?:\.\d+)?)/) ?? [])[1]} mm`]);
  else if (dimRaw) rows.push(['Dimensions', short(dimRaw, 60)]);
  const w = m.weightG ?? Number((get(specs, 'Design', 'Weight').match(/(\d+(?:\.\d+)?)/) ?? [])[1]);
  if (w) rows.push(['Weight', `${Math.round(w * 10) / 10} g`]);
  const build = get(specs, 'Design', 'Build');
  if (build) rows.push(['Build', short(build, 90)]);
  const rawSim = String(specs?.Design?.SIM ?? '').replace(/[\u00a0]/g, ' ');
  if (rawSim.trim()) {
    const nano = (rawSim.match(/nano-?\s?SIM/gi) ?? []).length;
    const esim = /e-?SIM/i.test(rawSim);
    const first = rawSim.split(/·|\n/).map((x) => x.trim()).filter(Boolean)[0] ?? rawSim;
    const nanoFirst = (first.match(/nano-?\s?SIM/gi) ?? []).length;
    const sim = nano >= 2 || nanoFirst >= 2 ? (esim ? 'Dual nano-SIM, eSIM' : 'Dual nano-SIM') : nano === 1 ? (esim ? 'Nano-SIM, eSIM' : 'Nano-SIM') : short(first, 50);
    rows.push(['SIM', sim]);
  }
  const ip = unique([...`${get(specs, 'Design', 'Other')} ${get(specs, 'Design', 'Other features')}`.matchAll(/IP\s?\d{2}/gi)].map((x) => x[0].replace(/\s/g, '').toUpperCase()));
  if (ip.length) rows.push(['Water & dust', ip.join(', ')]);
  const jack = get(specs, 'Design', '3.5mm jack');
  if (jack) rows.push(['3.5mm jack', /^(no|unsupported)/i.test(jack) ? 'No' : 'Yes']);
  const spk = get(specs, 'Design', 'Speakers');
  if (spk) rows.push(['Speakers', short(spk, 50)]);
  const sensors = get(specs, 'Design', 'Sensors');
  if (sensors && !/^(supported|yes|no)$/i.test(sensors)) rows.push(['Sensors', short(sensors, 120)]);
  return rows;
}

// ---------- Generic (laptops and custom categories) ----------
function generic(specs: Specs): Group[] {
  const out: Group[] = [];
  for (const [group, rows] of Object.entries(specs)) {
    if (group === 'Price') continue;
    const list: Row[] = [];
    for (const [k, v] of Object.entries(rows)) {
      const text = short(String(v), 120);
      if (text && !/^(other|extras?)$/i.test(k)) list.push([k, text]);
    }
    if (list.length) out.push({ group, rows: list });
  }
  return out;
}

export function compactSpecs(category: string, specs: Specs, metrics: Record<string, number>): Group[] {
  if (category !== 'smartphones' && category !== 'tablets') return generic(specs);
  const groups: Group[] = [
    { group: 'Display', rows: display(specs, metrics) },
    { group: 'Platform', rows: platform(specs) },
    { group: 'Memory', rows: memory(specs, metrics) },
    { group: 'Camera', rows: camera(specs, metrics) },
    { group: 'Battery', rows: battery(specs, metrics) },
    { group: 'Connectivity', rows: connectivity(specs) },
    { group: 'Body', rows: body(specs, metrics) },
  ];
  return groups.filter((g) => g.rows.length > 0);
}
