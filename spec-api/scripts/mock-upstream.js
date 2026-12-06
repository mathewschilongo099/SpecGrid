// A tiny local "upstream" that serves the HTML fixtures, so the API can be run and tested
// end-to-end without touching any real website.   Usage: npm run mock   (port 4010)
import http from 'node:http';
import { readFile } from 'node:fs/promises';

const FIXTURES = new URL('../test/fixtures/', import.meta.url);
const PORT = Number(process.env.MOCK_PORT) || 4010;

const STATIC = {
  '/robots.txt': ['robots.txt', 'text/plain'],
  '/brands.html': ['brands.html', 'text/html'],
  '/brands/aurora-1.html': ['brand-aurora-1.html', 'text/html'],
  '/brands/aurora-1-p2.html': ['brand-aurora-1-p2.html', 'text/html'],
  '/brands/nimbus-2.html': ['brand-nimbus-2.html', 'text/html'],
  '/search.html': ['search.html', 'text/html'],
  '/latest.html': ['latest.html', 'text/html'],
  '/upcoming.html': ['upcoming.html', 'text/html'],
};

const send = (res, status, type, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, ...headers });
  res.end(body);
};

http
  .createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    console.log(`[mock] ${req.method} ${req.url} (${req.headers['user-agent'] ?? 'no user-agent'})`);

    // Test hook: this device always answers 429 so you can see the API's rate-limit handling.
    if (pathname === '/devices/ratelimited-9.html') {
      return send(res, 429, 'text/plain', 'Too Many Requests', { 'Retry-After': '30' });
    }

    let entry = STATIC[pathname];
    const device = pathname.match(/^\/devices\/([a-z0-9_-]+)\.html$/i);
    if (!entry && device) entry = [`device-${device[1]}.html`, 'text/html'];
    if (!entry) return send(res, 404, 'text/plain', 'Not found');

    try {
      send(res, 200, entry[1], await readFile(new URL(entry[0], FIXTURES)));
    } catch {
      send(res, 404, 'text/plain', 'Not found');
    }
  })
  .listen(PORT, () => console.log(`Mock upstream on http://localhost:${PORT}`));
