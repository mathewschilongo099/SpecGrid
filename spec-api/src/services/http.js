import Bottleneck from 'bottleneck';
import { config } from '../config.js';
import { ApiError } from '../utils/errors.js';

/**
 * Every upstream request goes through this single queue: one at a time, at least
 * `minIntervalMs` apart. When too many requests are waiting, new ones are dropped (503)
 * rather than piling up.
 */
export const limiter = new Bottleneck({
  maxConcurrent: 1,
  minTime: config.minIntervalMs,
  highWater: config.maxQueue,
  strategy: Bottleneck.strategy.OVERFLOW,
});

function retryAfterSeconds(header) {
  if (!header) return 60;
  const secs = Number(header);
  if (Number.isFinite(secs)) return Math.max(1, Math.ceil(secs));
  const date = Date.parse(header);
  return Number.isFinite(date) ? Math.max(1, Math.ceil((date - Date.now()) / 1000)) : 60;
}

/** Performs the request and returns { status, text }. Only network problems throw. */
async function rawFetch(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en',
      },
      signal: controller.signal,
      redirect: 'follow',
    });
    return { status: res.status, retryAfter: res.headers.get('retry-after'), text: await res.text() };
  } catch (err) {
    if (err.name === 'AbortError') throw new ApiError(504, 'upstream_timeout', 'The upstream site took too long to respond.');
    throw new ApiError(502, 'upstream_unreachable', 'Could not reach the upstream site.');
  } finally {
    clearTimeout(timer);
  }
}

function schedule(fn) {
  return limiter.schedule(fn).catch((err) => {
    if (err instanceof ApiError) throw err;
    if (/dropped/i.test(String(err?.message))) {
      throw new ApiError(503, 'busy', 'Too many requests are queued for the upstream site. Retry shortly.', { retryAfter: 5 });
    }
    throw err;
  });
}

/** Queued fetch that returns the raw { status, text } without judging the status code (used for robots.txt). */
export const rawGet = (url) => schedule(() => rawFetch(url));

/** Queued fetch that returns page HTML, translating upstream failures into clean API errors. */
export async function get(url) {
  const res = await schedule(() => rawFetch(url));
  if (res.status === 404 || res.status === 410) {
    throw new ApiError(404, 'not_found', 'The requested page was not found on the upstream site.');
  }
  if (res.status === 429) {
    throw new ApiError(429, 'upstream_rate_limited', 'The upstream site is rate limiting us. Try again later.', {
      retryAfter: retryAfterSeconds(res.retryAfter),
    });
  }
  if (res.status === 401 || res.status === 403) {
    throw new ApiError(502, 'upstream_blocked', `The upstream site refused the request (HTTP ${res.status}).`);
  }
  if (res.status < 200 || res.status >= 300) {
    throw new ApiError(502, 'upstream_error', `The upstream site responded with HTTP ${res.status}.`);
  }
  return res.text;
}
