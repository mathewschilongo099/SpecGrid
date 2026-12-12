// Run with: node --no-warnings api/test.mjs  (Node 22+). Uses an in-memory SQLite database that behaves like D1.
import worker from './src/index.js';
import { d1 } from './test/d1-shim.mjs';

const users = { 'owner-token': 'mathewschilongo099', 'editor-token': 'Eddie', 'support-token': 'sam-support', 'nobody-token': 'stranger' };
const env = {
  DB: d1(), GITHUB_OWNER: 'mathewschilongo099', GITHUB_REPO: 'SpecGrid',
  ALLOWED_ORIGINS: 'https://site.example,https://admin.example',
  fetchImpl: async (u, o) => {
    const t = String(o.headers.Authorization).replace('Bearer ', '');
    return users[t] ? { ok: true, json: async () => ({ login: users[t] }) } : { ok: false, json: async () => ({}) };
  },
};
const SITE = 'https://site.example', ADMIN = 'https://admin.example';
let ip = 1;
const call = async (method, path, { origin, token, body, ua = 'Mozilla/5.0', raw } = {}) => {
  const headers = { 'User-Agent': ua, 'CF-Connecting-IP': '10.0.0.' + ip };
  if (origin) headers.Origin = origin;
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await worker.fetch(new Request('https://api.example' + path, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) }), env);
  return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
};
let bad = 0, n = 0;
const check = (name, ok) => { n++; if (!ok) { bad++; console.log('FAIL', name); } };
const good = { name: 'Ann', email: 'Ann@Example.com', message: 'The battery size is wrong on this page.', kind: 'error', device: 'tecno-spark-40', page: '/smartphones/tecno-spark-40', t: Date.now() - 10000 };

// health, CORS
let r = await call('GET', '/api/health'); check('health ok', r.status === 200 && r.body.ok);
r = await call('GET', '/api/health', { origin: 'https://evil.example' }); check('unknown origin refused', r.status === 403);
r = await call('OPTIONS', '/api/message', { origin: SITE }); check('preflight ok', r.status === 204 && r.headers.get('Access-Control-Allow-Origin') === SITE);
r = await call('GET', '/api/health', { origin: SITE }); check('cors header only for allowed origin', r.headers.get('Access-Control-Allow-Origin') === SITE && !r.headers.get('Access-Control-Allow-Origin').includes('*'));

// public message
r = await call('POST', '/api/message', { body: good }); check('message needs an origin', r.status === 403);
r = await call('POST', '/api/message', { origin: SITE, body: good }); check('message stored', r.status === 200 && r.body.ok);
const row = env.DB.raw.prepare('SELECT * FROM messages').get(); check('message normalised', row.email === 'ann@example.com' && row.kind === 'error' && row.status === 'new' && row.device === 'tecno-spark-40');
for (const [name, patch] of [['bad email', { email: 'nope' }], ['injection email', { email: 'a"b@x.com' }], ['short message', { message: 'hi' }], ['bad device', { device: 'A B' }], ['bad page', { page: 'javascript:1' }]]) {
  const c = env.DB.raw.prepare('SELECT COUNT(*) n FROM messages').get().n; r = await call('POST', '/api/message', { origin: SITE, body: { ...good, ...patch } });
  check('refused: ' + name, r.status === 400 && env.DB.raw.prepare('SELECT COUNT(*) n FROM messages').get().n === c);
}
let c = env.DB.raw.prepare('SELECT COUNT(*) n FROM messages').get().n;
r = await call('POST', '/api/message', { origin: SITE, body: { ...good, hp: 'http://spam' } }); check('honeypot silently dropped', r.status === 200 && env.DB.raw.prepare('SELECT COUNT(*) n FROM messages').get().n === c);
r = await call('POST', '/api/message', { origin: SITE, body: { ...good, t: Date.now() } }); check('instant submit silently dropped', r.status === 200 && env.DB.raw.prepare('SELECT COUNT(*) n FROM messages').get().n === c);
r = await call('POST', '/api/message', { origin: SITE, raw: 'x'.repeat(9000) }); check('oversized body refused', r.status === 413);
r = await call('POST', '/api/message', { origin: SITE, raw: '{bad' }); check('bad json refused', r.status === 400);
ip = 77; let last; for (let i = 0; i < 7; i++) last = await call('POST', '/api/message', { origin: SITE, body: good }); check('rate limit per visitor', last.status === 429);
ip = 78; r = await call('POST', '/api/message', { origin: SITE, body: good }); check('other visitor still allowed', r.status === 200);
r = await call('POST', '/api/message', { origin: SITE, body: { ...good, message: '<script>alert(1)</script> hello there' } }); check('html stored as text (escaped on display)', r.status === 200);

// tracking
ip = 5;
for (const p of ['/smartphones/tecno-spark-40', '/smartphones/tecno-spark-40/?utm=1', '/']) await call('POST', '/api/track', { origin: SITE, body: { t: 'view', p } });
await call('POST', '/api/track', { origin: SITE, body: { t: 'click', d: 'tecno-spark-40', s: 'Amazon' } });
await call('POST', '/api/track', { origin: SITE, ua: 'Googlebot/2.1', body: { t: 'view', p: '/' } });
r = await call('POST', '/api/track', { origin: SITE, body: { t: 'view', p: '/admin/x' } }); check('admin path not tracked', r.status === 400);
r = await call('POST', '/api/track', { origin: SITE, body: { t: 'view', p: '<script>' } }); check('bad path refused', r.status === 400);
r = await call('POST', '/api/track', { origin: SITE, body: { t: 'click', d: 'x', s: '<b>' } }); check('bad click refused', r.status === 400);
r = await call('POST', '/api/track', { origin: SITE, body: { t: 'nope' } }); check('unknown event refused', r.status === 400);
const views = env.DB.raw.prepare("SELECT key, n FROM stats WHERE kind='view' ORDER BY key").all();
check('views merged, bots skipped', JSON.stringify(views) === JSON.stringify([{ key: '/', n: 1 }, { key: '/smartphones/tecno-spark-40', n: 2 }]));
const cols = env.DB.raw.prepare("PRAGMA table_info(stats)").all().map((x) => x.name).join(); check('no personal data columns in stats', cols === 'day,kind,key,n');
check('ip never stored', !JSON.stringify(env.DB.raw.prepare('SELECT * FROM messages').all()).includes('10.0.0.') && !JSON.stringify(env.DB.raw.prepare('SELECT * FROM limits').all()).includes('10.0.0.'));

// team endpoints: auth
r = await call('GET', '/api/me', { origin: ADMIN }); check('no token = 401', r.status === 401);
r = await call('GET', '/api/me', { origin: ADMIN, token: 'wrong-token' }); check('bad token = 401', r.status === 401);
r = await call('GET', '/api/me', { origin: ADMIN, token: 'nobody-token' }); check('stranger = 403', r.status === 403);
r = await call('GET', '/api/me', { origin: ADMIN, token: 'owner-token' }); check('owner recognised', r.body.role === 'owner' && r.body.can.includes('team'));
r = await call('GET', '/api/messages', { origin: ADMIN, token: 'nobody-token' }); check('stranger cannot read messages', r.status === 403);

// team management
r = await call('PUT', '/api/team/Eddie', { origin: ADMIN, token: 'owner-token', body: { role: 'editor' } }); check('owner adds editor', r.status === 200);
r = await call('PUT', '/api/team/sam-support', { origin: ADMIN, token: 'owner-token', body: { role: 'support' } }); check('owner adds support', r.status === 200);
r = await call('PUT', '/api/team/x', { origin: ADMIN, token: 'owner-token', body: { role: 'owner' } }); check('cannot grant owner role', r.status === 400);
r = await call('PUT', '/api/team/bad%20name', { origin: ADMIN, token: 'owner-token', body: { role: 'editor' } }); check('bad username refused', r.status === 400);
r = await call('PUT', '/api/team/mathewschilongo099', { origin: ADMIN, token: 'owner-token', body: { role: 'support' } }); check('owner cannot be demoted', r.status === 400);
r = await call('PUT', '/api/team/Eve', { origin: ADMIN, token: 'editor-token', body: { role: 'editor' } }); check('editor cannot manage team', r.status === 403);
r = await call('PUT', '/api/team/Eve', { origin: ADMIN, token: 'support-token', body: { role: 'editor' } }); check('support cannot manage team', r.status === 403);
r = await call('GET', '/api/team', { origin: ADMIN, token: 'owner-token' }); check('team list', r.body.members.length === 2 && r.body.owner === 'mathewschilongo099');
r = await call('GET', '/api/me', { origin: ADMIN, token: 'editor-token' }); check('editor role case-insensitive', r.body.role === 'editor');

// messages by role
r = await call('GET', '/api/messages', { origin: ADMIN, token: 'support-token' }); check('support reads messages', r.status === 200 && r.body.messages.length >= 2 && r.body.counts.new >= 2);
const id = r.body.messages[0].id;
r = await call('GET', '/api/messages?status=resolved', { origin: ADMIN, token: 'support-token' }); check('status filter', r.body.messages.length === 0);
r = await call('GET', '/api/messages?q=battery', { origin: ADMIN, token: 'support-token' }); check('search finds text', r.body.messages.length >= 1);
r = await call('GET', '/api/messages?q=%25', { origin: ADMIN, token: 'support-token' }); check('wildcard is literal', r.body.messages.length === 0);
r = await call('PATCH', '/api/messages/' + id, { origin: ADMIN, token: 'support-token', body: { status: 'resolved', note: 'Fixed' } }); check('support resolves', r.status === 200);
r = await call('PATCH', '/api/messages/' + id, { origin: ADMIN, token: 'support-token', body: { status: 'bogus' } }); check('bad status refused', r.status === 400);
r = await call('PATCH', '/api/messages/99999', { origin: ADMIN, token: 'support-token', body: { status: 'read' } }); check('missing message 404', r.status === 404);
r = await call('DELETE', '/api/messages/' + id, { origin: ADMIN, token: 'support-token' }); check('support cannot delete', r.status === 403);
r = await call('GET', '/api/stats', { origin: ADMIN, token: 'support-token' }); check('support cannot see stats', r.status === 403);
r = await call('GET', '/api/stats', { origin: ADMIN, token: 'editor-token' }); check('editor sees stats', r.status === 200 && r.body.totals.view === 3 && r.body.totals.click === 1 && r.body.pages[0].key === '/smartphones/tecno-spark-40' && r.body.clicks[0].key === 'tecno-spark-40|Amazon');
r = await call('DELETE', '/api/messages/' + id, { origin: ADMIN, token: 'editor-token' }); check('editor deletes', r.status === 200);
r = await call('GET', '/api/audit', { origin: ADMIN, token: 'editor-token' }); check('editor cannot read audit', r.status === 403);
r = await call('GET', '/api/audit', { origin: ADMIN, token: 'owner-token' }); check('audit records changes', r.body.entries.some((e) => e.action === 'team.set') && r.body.entries.some((e) => e.action === 'message.delete' && e.actor === 'Eddie'));
r = await call('DELETE', '/api/team/Eddie', { origin: ADMIN, token: 'owner-token' }); check('owner removes member', r.status === 200);
r = await call('GET', '/api/me', { origin: ADMIN, token: 'editor-token' }); check('removed member loses access', r.status === 403);
r = await call('DELETE', '/api/team/Eddie', { origin: ADMIN, token: 'owner-token' }); check('removing twice is 404', r.status === 404);
r = await call('GET', '/api/nothing', { origin: ADMIN, token: 'owner-token' }); check('unknown route 404', r.status === 404);
const noDb = await worker.fetch(new Request('https://api.example/api/me'), { ...env, DB: undefined }); check('no database = clear 503', noDb.status === 503);
console.log(`${n - bad}/${n} backend checks passed`);
process.exit(bad ? 1 : 0);
