import NodeCache from 'node-cache';
import { config } from '../config.js';

const store = new NodeCache({ stdTTL: config.cacheTtlSeconds, checkperiod: 600, useClones: false });
const inflight = new Map();

export const cache = {
  /**
   * Returns { value, hit }. On a miss the loader runs once, even when several identical
   * requests arrive together, and failures are never cached.
   */
  async getOrSet(key, loader) {
    const cached = store.get(key);
    if (cached !== undefined) return { value: cached, hit: true };

    if (inflight.has(key)) return { value: await inflight.get(key), hit: false };

    const promise = (async () => {
      try {
        const value = await loader();
        store.set(key, value);
        return value;
      } finally {
        inflight.delete(key);
      }
    })();
    inflight.set(key, promise);
    return { value: await promise, hit: false };
  },
  stats: () => store.getStats(),
  flush: () => store.flushAll(),
};
