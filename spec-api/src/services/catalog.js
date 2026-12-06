import { adapter } from '../adapters/index.js';
import { ApiError } from '../utils/errors.js';
import { cache } from './cache.js';
import { fetchHtml } from './upstream.js';
import { parseDevice } from './specParser.js';
import { parseBrands, parseDeviceList } from './listParser.js';

const page = (path) => fetchHtml(adapter.baseUrl + path);

export const getBrands = () =>
  cache.getOrSet('brands', async () => {
    const brands = parseBrands(await page(adapter.paths.brands()), adapter);
    if (!brands.length) {
      throw new ApiError(502, 'unparseable', 'No brands found on the upstream page. Its layout may have changed.');
    }
    return { count: brands.length, brands };
  });

export const getBrandDevices = (brandId, pageNumber) =>
  cache.getOrSet(`brand:${brandId}:${pageNumber}`, async () => {
    const { items, totalPages, title } = parseDeviceList(await page(adapter.paths.brand(brandId, pageNumber)), adapter);
    return {
      brand: { id: brandId, name: title },
      page: pageNumber,
      totalPages,
      count: items.length,
      devices: items,
    };
  });

/** Searches released, upcoming and announced devices. `status` (optional) filters the cached result. */
export async function search(query, pageNumber, status = null) {
  const { value, hit } = await cache.getOrSet(`search:${query.toLowerCase()}:${pageNumber}`, async () => {
    const { items, totalPages } = parseDeviceList(await page(adapter.paths.search(query, pageNumber)), adapter);
    return { query, page: pageNumber, totalPages, count: items.length, devices: items };
  });
  if (!status) return { value, hit };
  const devices = value.devices.filter((d) => d.status === status);
  return { value: { ...value, status, count: devices.length, devices }, hit };
}

export const getDevice = (deviceId) =>
  cache.getOrSet(`device:${deviceId}`, async () => parseDevice(await page(adapter.paths.device(deviceId)), adapter, deviceId));

const feed = (key, path) =>
  cache.getOrSet(key, async () => {
    const { items } = parseDeviceList(await page(path), adapter);
    return { count: items.length, devices: items };
  });

export const getLatest = () => feed('latest', adapter.paths.latest());
export const getUpcoming = () => feed('upcoming', adapter.paths.upcoming());
