# specgrid-api

A small REST API that turns structured hardware spec pages (phones, tablets, smartwatches) into standardized JSON.

- **Express** routes, **cheerio** parsing, **node-cache** (24 h), **bottleneck** (one upstream request every 1.5 s)
- Honours the upstream site's `robots.txt` (including `Crawl-delay`) and sends a descriptive `User-Agent`
- Clean JSON errors for missing fields, 404s and 429s
- Deploys to Vercel with the included `vercel.json`

> **Use it responsibly.** The API only reads from the site set in `UPSTREAM_BASE_URL`. The default is a local mock built from the HTML fixtures in `test/fixtures`, so it runs out of the box without contacting anyone. Point it at a real site only if that site's terms allow automated access or you have permission. Many spec sites forbid scraping.

## Setup

Requires Node 18.17 or newer.

```bash
cd spec-api
npm install
cp .env.example .env     # optional, defaults work for local development
npm run mock             # terminal 1: local upstream on :4010 (serves the fixtures)
npm start                # terminal 2: the API on :3000
npm test                 # parser, robots and validation tests, no network needed
```

## Endpoints

| Endpoint | Returns |
| --- | --- |
| `GET /api/brands` | All brands with IDs and device counts |
| `GET /api/brands/:brandId?page=1` | Paginated device summaries for one brand |
| `GET /api/search?q=:query&page=1&status=` | Released, upcoming and announced devices matching the query. Optional `status`: `available`, `upcoming`, `rumored`, `discontinued` |
| `GET /api/device/:deviceId` | Parsed specification sheet for one device |
| `GET /api/latest` | Newly announced devices |
| `GET /api/upcoming` | Upcoming and rumored devices |
| `GET /api/health` | Status, upstream URL and cache stats |

Every response carries `X-Cache: HIT` or `MISS` and `Cache-Control` headers, so Vercel's edge cache can serve repeat requests without running the function.

```bash
curl http://localhost:3000/api/brands
curl "http://localhost:3000/api/brands/aurora-1?page=2"
curl "http://localhost:3000/api/search?q=aurora"
curl "http://localhost:3000/api/search?q=aurora&status=upcoming"
curl http://localhost:3000/api/device/aurora_x1-101
curl http://localhost:3000/api/latest
curl http://localhost:3000/api/upcoming
```

Devices with pages in the local mock: `aurora_x1-101` (full phone), `aurora_watch_2-103` (smartwatch, no camera), `nimbus_x-202` (sparse and rumored), and `ratelimited-9`, which always answers 429. Other IDs return 404.

### Sample: `GET /api/device/aurora_x1-101` (shortened)

```json
{
  "id": "aurora_x1-101",
  "name": "Aurora X1",
  "image": "http://localhost:4010/img/aurora-x1.jpg",
  "status": "Available",
  "releaseDate": {
    "announced": { "raw": "2024, February 20", "iso": "2024-02-20" },
    "released": { "raw": "Available. Released 2024, March 15", "iso": "2024-03-15" },
    "expected": null
  },
  "network": { "technology": "GSM / HSPA / LTE / 5G", "5gBands": "1, 3, 5, 7, 28, 41, 78 SA/NSA" },
  "dimensions": { "dimensions": "157.4 x 75.8 x 8.1 mm", "weight": "187 g", "build": "Glass front, aluminum frame, glass back", "sim": "Nano-SIM + eSIM" },
  "display": { "type": "LTPO AMOLED, 120Hz, 1800 nits (peak)", "size": "6.3 inches, 99.5 cm2", "resolution": "1260 x 2800 pixels", "protection": "Scratch-resistant glass" },
  "platform": { "os": "Android 15, up to 6 major upgrades", "chipset": "Nimbus N3 (4 nm)", "cpu": "Octa-core (1x3.3 GHz & 3x3.0 GHz & 4x2.2 GHz)", "gpu": "Aurora G720" },
  "memory": { "cardSlot": "No", "internal": "128GB 8GB RAM, 256GB 8GB RAM, 512GB 12GB RAM" },
  "cameras": {
    "main": { "triple": "50 MP, f/1.8, wide; 12 MP, f/2.2, ultrawide; 10 MP, f/2.4, telephoto", "features": "LED flash, HDR, panorama", "video": "4K@60fps, 1080p@240fps" },
    "selfie": { "single": "12 MP, f/2.2", "video": "4K@30fps" }
  },
  "audio": { "loudspeaker": "Yes, with stereo speakers", "35mmJack": "No" },
  "connectivity": { "wlan": "Wi-Fi 7, dual-band", "bluetooth": "5.4, A2DP, LE", "positioning": "GPS, GLONASS, GALILEO, BDS", "nfc": "Yes", "usb": "USB Type-C 3.2" },
  "features": { "sensors": "Fingerprint (under display), accelerometer, gyro, compass, barometer" },
  "battery": { "type": "Li-Ion 4800 mAh", "charging": "45W wired, 15W wireless" },
  "colors": ["Graphite", "Silver", "Mint"],
  "models": ["AX1-A", "AX1-B"],
  "extra": { "misc": { "price": "$ 699.00" } },
  "source": { "url": "http://localhost:4010/devices/aurora_x1-101.html" }
}
```

Sections the page does not have come back as `null` (lists as `[]`), so the shape never changes.

### Errors

Every error uses the same shape:

```json
{ "error": { "status": 404, "code": "not_found", "message": "The requested page was not found on the upstream site." } }
```

| Status | Code | When |
| --- | --- | --- |
| 400 | `invalid_id`, `invalid_page`, `invalid_query`, `invalid_status` | Bad request input |
| 403 | `blocked_by_robots` | Upstream `robots.txt` disallows the page |
| 404 | `not_found`, `route_not_found` | Upstream page or API route does not exist |
| 429 | `upstream_rate_limited` | Upstream answered 429. `Retry-After` is passed through |
| 502 | `unparseable`, `upstream_error`, `upstream_blocked`, `upstream_unreachable` | Upstream failed, refused us, or its layout no longer matches the selectors |
| 503 | `busy` | Too many upstream requests are already queued. Retry in a few seconds |
| 504 | `upstream_timeout` | Upstream took too long |

## Project layout

```
api/index.js              Vercel entry (exports the Express app)
src/app.js                Express app, CORS, read-only guard
src/server.js             Local server
src/config.js             Environment settings
src/routes/               brands, search, devices (device, latest, upcoming)
src/services/specParser.js   HTML spec tables to standardized JSON (pure, testable)
src/services/listParser.js   Brand lists, device lists, search and feeds
src/services/catalog.js      Fetch + parse + cache for each endpoint
src/services/http.js         Bottleneck queue, User-Agent, status-code mapping
src/services/robots.js       robots.txt parsing and Crawl-delay
src/services/cache.js        node-cache wrapper (24 h TTL, de-duplicates in-flight requests)
src/adapters/example.js      The one place with site-specific URLs and CSS selectors
scripts/mock-upstream.js     Local fake upstream for development
test/                        Fixtures and tests (node --test)
```

## Pointing it at a different site

1. Copy `src/adapters/example.js`, change `paths`, `ids` and `selectors` to match that site's HTML.
2. Register it in `src/adapters/index.js`.
3. Set `ADAPTER=<id>` and `UPSTREAM_BASE_URL`.
4. Save a few of its pages into `test/fixtures` and extend the tests, so layout changes show up as failing tests rather than bad data.

If a section heading is named differently (for example "Camera" instead of "Main Camera"), add it to `categoryAliases` in the adapter.

## Deploy to Vercel

1. Import the repository and set **Root Directory** to `spec-api`.
2. Add `UPSTREAM_BASE_URL` (and optionally `USER_AGENT`) under Environment Variables.
3. Deploy. `vercel.json` routes every request to `api/index.js`.

On serverless the in-memory cache and request queue live per function instance, so they reset on cold starts and are not shared between instances. The `Cache-Control` headers let Vercel's edge cache cover most repeat traffic. For heavy use, put the cache in Redis or Vercel KV.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `UPSTREAM_BASE_URL` | `http://localhost:4010` | Site to read spec pages from |
| `USER_AGENT` | `SpecGridBot/1.0 (...)` | Sent with every upstream request. Keep it descriptive |
| `MIN_INTERVAL_MS` | `1500` | Minimum gap between upstream requests |
| `CACHE_TTL_SECONDS` | `86400` | Cache lifetime (24 h) |
| `REQUEST_TIMEOUT_MS` | `10000` | Upstream timeout |
| `MAX_QUEUE` | `25` | Queued upstream requests before answering 503 |
| `RESPECT_ROBOTS` | `true` | Check `robots.txt` before each fetch |
| `PORT` | `3000` | Local port |
