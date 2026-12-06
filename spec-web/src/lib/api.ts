import type { Brand, DeviceDetail, DeviceSummary } from './types';

export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

export class ApiClientError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : 'Something went wrong.');

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new ApiClientError(0, 'network', 'Could not reach the specs API. Is it running?');
  }
  if (!res.ok) {
    let code = 'error';
    let message = `The specs API returned an error (${res.status}).`;
    try {
      const body = await res.json();
      code = body?.error?.code ?? code;
      message = body?.error?.message ?? message;
    } catch {
      /* error body was not JSON */
    }
    throw new ApiClientError(res.status, code, message);
  }
  return (await res.json()) as T;
}

// Server-side calls are cached by Next for an hour; the API itself caches for 24 hours.
const REVALIDATE = { next: { revalidate: 3600 } };

type DeviceList = { count: number; devices: DeviceSummary[] };

export const api = {
  brands: () => request<{ count: number; brands: Brand[] }>('/api/brands', REVALIDATE),
  brandDevices: (id: string, page = 1) =>
    request<{
      brand: { id: string; name: string | null };
      page: number;
      totalPages: number;
      count: number;
      devices: DeviceSummary[];
    }>(`/api/brands/${encodeURIComponent(id)}?page=${page}`, REVALIDATE),
  latest: () => request<DeviceList>('/api/latest', REVALIDATE),
  upcoming: () => request<DeviceList>('/api/upcoming', REVALIDATE),
  device: (id: string) => request<DeviceDetail>(`/api/device/${encodeURIComponent(id)}`, REVALIDATE),
  search: (q: string, signal?: AbortSignal) =>
    request<{ devices: DeviceSummary[] }>(`/api/search?q=${encodeURIComponent(q)}`, { signal }),
};

// Browser-side device lookups are shared, so a card, the compare page and the spec page never fetch the same device twice.
const deviceCache = new Map<string, Promise<DeviceDetail>>();

export function fetchDeviceCached(id: string): Promise<DeviceDetail> {
  let pending = deviceCache.get(id);
  if (!pending) {
    pending = request<DeviceDetail>(`/api/device/${encodeURIComponent(id)}`).catch((e) => {
      deviceCache.delete(id);
      throw e;
    });
    deviceCache.set(id, pending);
  }
  return pending;
}
