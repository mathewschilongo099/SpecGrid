import { config } from '../config.js';

/**
 * Sends a cached-or-fresh catalog result.
 * X-Cache tells you whether upstream was contacted; Cache-Control lets Vercel's edge cache absorb repeat traffic.
 */
export function send(res, { value, hit }) {
  res.set({
    'X-Cache': hit ? 'HIT' : 'MISS',
    'Cache-Control': `public, s-maxage=${config.cacheTtlSeconds}, stale-while-revalidate=3600`,
  });
  res.json(value);
}
