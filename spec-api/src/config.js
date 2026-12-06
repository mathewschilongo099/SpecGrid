const int = (value, fallback) => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const config = {
  port: int(process.env.PORT, 3000),
  // Base URL of the site whose spec pages are parsed. Default is the local mock (npm run mock).
  upstreamBaseUrl: (process.env.UPSTREAM_BASE_URL || 'http://localhost:4010').replace(/\/+$/, ''),
  userAgent:
    process.env.USER_AGENT ||
    'SpecGridBot/1.0 (+https://github.com/mathewschilongo099/SpecGrid; polite spec parser, honours robots.txt)',
  // One upstream request at a time, at most one per interval.
  minIntervalMs: int(process.env.MIN_INTERVAL_MS, 1500),
  cacheTtlSeconds: int(process.env.CACHE_TTL_SECONDS, 24 * 60 * 60),
  requestTimeoutMs: int(process.env.REQUEST_TIMEOUT_MS, 10000),
  // Upstream requests waiting beyond this are rejected with 503 instead of piling up.
  maxQueue: int(process.env.MAX_QUEUE, 25),
  respectRobots: process.env.RESPECT_ROBOTS !== 'false',
  adapter: process.env.ADAPTER || 'example',
};

/** Product token used to match robots.txt groups, e.g. "SpecGridBot". */
export const uaToken = config.userAgent.split(/[/\s]/)[0];
