import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import adapter from '../src/adapters/example.js';
import { parseDevice, rowsToObject } from '../src/services/specParser.js';
import { parseBrands, parseDeviceList } from '../src/services/listParser.js';
import { classifyStatus, parseLooseDate } from '../src/utils/dates.js';
import { camelCase } from '../src/utils/text.js';
import { ApiError } from '../src/utils/errors.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

test('parseDevice: full phone page', () => {
  const d = parseDevice(fixture('device-aurora_x1-101.html'), adapter, 'aurora_x1-101');

  assert.equal(d.id, 'aurora_x1-101');
  assert.equal(d.name, 'Aurora X1');
  assert.equal(d.image, `${adapter.baseUrl}/img/aurora-x1.jpg`);
  assert.equal(d.status, 'Available');
  assert.equal(d.releaseDate.announced.iso, '2024-02-20');
  assert.equal(d.releaseDate.released.iso, '2024-03-15');
  assert.equal(d.releaseDate.expected, null);

  assert.match(d.network.technology, /5G/);
  assert.equal(d.dimensions.weight, '187 g');
  assert.match(d.display.size, /6\.3 inches/);
  assert.equal(d.platform.os, 'Android 15, up to 6 major upgrades');
  assert.equal(d.platform.chipset, 'Nimbus N3 (4 nm)');
  assert.ok(d.platform.cpu && d.platform.gpu);
  assert.equal(d.memory.cardSlot, 'No');

  // Continuation rows (empty label) are merged into the previous row.
  assert.match(d.cameras.main.triple, /50 MP.*12 MP.*10 MP/);
  assert.equal(d.cameras.selfie.single, '12 MP, f/2.2');

  assert.equal(d.audio.loudspeaker, 'Yes, with stereo speakers');
  assert.equal(d.connectivity.nfc, 'Yes');
  assert.equal(d.battery.type, 'Li-Ion 4800 mAh');
  assert.deepEqual(d.colors, ['Graphite', 'Silver', 'Mint']);
  assert.deepEqual(d.models, ['AX1-A', 'AX1-B']);
  assert.equal(d.extra.misc.price, '$ 699.00'); // leftover misc rows are kept
  assert.equal(d.source.url, `${adapter.baseUrl}/devices/aurora_x1-101.html`);
});

test('parseDevice: smartwatch page leaves missing sections as null', () => {
  const d = parseDevice(fixture('device-aurora_watch_2-103.html'), adapter, 'aurora_watch_2-103');
  assert.equal(d.name, 'Aurora Watch 2');
  assert.equal(d.cameras, null);
  assert.equal(d.network, null);
  assert.equal(d.audio, null);
  assert.equal(d.battery.type, 'Li-Ion 410 mAh');
  assert.equal(d.connectivity.bluetooth, '5.3');
});

test('parseDevice: sparse rumored page does not throw', () => {
  const d = parseDevice(fixture('device-nimbus_x-202.html'), adapter, 'nimbus_x-202');
  assert.equal(d.status, 'Rumored');
  assert.equal(d.image, null);
  assert.equal(d.releaseDate.announced, null);
  assert.equal(d.releaseDate.released, null);
  assert.equal(d.releaseDate.expected.iso, '2027');
  assert.deepEqual(d.display, { size: '6.7 inches (rumored)' }); // empty value row skipped
  assert.equal(d.platform, null);
  assert.deepEqual(d.colors, []);
  assert.deepEqual(d.extra, { Vibes: { mood: 'Unknown section name' } });
});

test('parseDevice: unrecognisable page raises a clean 502', () => {
  assert.throws(
    () => parseDevice('<html><body><p>Maintenance</p></body></html>', adapter, 'x'),
    (err) => err instanceof ApiError && err.status === 502 && err.code === 'unparseable',
  );
});

test('rowsToObject: joins continuation rows and duplicate labels', () => {
  assert.deepEqual(rowsToObject([['Triple', 'A'], ['', 'B'], ['Video', 'C'], ['Video', 'D']]), {
    triple: 'A; B',
    video: 'C; D',
  });
});

test('parseBrands', () => {
  const brands = parseBrands(fixture('brands.html'), adapter);
  assert.deepEqual(
    brands.map((b) => [b.id, b.name, b.deviceCount]),
    [
      ['aurora-1', 'Aurora', 4],
      ['nimbus-2', 'Nimbus', 2],
    ],
  );
  assert.equal(brands[0].url, '/api/brands/aurora-1');
});

test('parseDeviceList: brand page with pagination', () => {
  const { items, totalPages, title } = parseDeviceList(fixture('brand-aurora-1.html'), adapter);
  assert.equal(items.length, 3);
  assert.equal(totalPages, 2);
  assert.equal(title, 'Aurora phones & wearables');
  assert.equal(items[0].id, 'aurora_x1-101');
  assert.equal(items[0].status, 'Available');
  assert.equal(items[0].url, '/api/device/aurora_x1-101');
  assert.equal(items[0].image, `${adapter.baseUrl}/img/aurora-x1.jpg`);
});

test('parseDeviceList: upcoming feed keeps statuses and tolerates missing fields', () => {
  const { items } = parseDeviceList(fixture('upcoming.html'), adapter);
  assert.deepEqual(items.map((i) => i.status), ['Coming soon', 'Rumored']);
  assert.equal(items[1].image, null);
  assert.equal(items[1].announced, null);
});

test('classifyStatus', () => {
  assert.equal(classifyStatus('Available. Released 2024, March 15'), 'Available');
  assert.equal(classifyStatus('Coming soon. Exp. release 2026, October'), 'Coming soon');
  assert.equal(classifyStatus('Rumored'), 'Rumored');
  assert.equal(classifyStatus('Discontinued'), 'Discontinued');
  assert.equal(classifyStatus(''), null);
});

test('parseLooseDate', () => {
  assert.equal(parseLooseDate('2024, February 20').iso, '2024-02-20');
  assert.equal(parseLooseDate('2024, October').iso, '2024-10');
  assert.equal(parseLooseDate('Q3 2025').iso, '2025');
  assert.equal(parseLooseDate('someday').iso, null);
  assert.equal(parseLooseDate(''), null);
});

test('camelCase', () => {
  assert.equal(camelCase('Card slot'), 'cardSlot');
  assert.equal(camelCase('OS'), 'os');
  assert.equal(camelCase('  '), '');
});
