// Local test server for the browser tests: the real Worker code on an in-memory database, with a fake GitHub.
import http from 'node:http';
import worker from '../src/index.js';
import { d1 } from './d1-shim.mjs';

const users = { x: 'mathewschilongo099', 'editor-token': 'Eddie', 'support-token': 'sam-support', 'nobody-token': 'stranger' };
const env = {
  DB: d1(), GITHUB_OWNER: 'mathewschilongo099', GITHUB_REPO: 'SpecGrid',
  ALLOWED_ORIGINS: 'http://localhost:8765,http://localhost:8766',
  fetchImpl: async (_u, o) => {
    const t = String(o.headers.Authorization).replace('Bearer ', '');
    return users[t] ? { ok: true, json: async () => ({ login: users[t] }) } : { ok: false, json: async () => ({}) };
  },
};
http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  headers.set('CF-Connecting-IP', '10.1.1.' + (1 + (Number(req.headers['x-test-ip']) || 0)));
  const r = await worker.fetch(new Request('http://api.test' + req.url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) || !body.length ? undefined : body }), env);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(Number(process.argv[2] || 8790));
