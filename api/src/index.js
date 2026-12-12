// SpecGrid backend. One Worker, one D1 database, no other services.
// Public: POST /api/message, POST /api/track, GET /api/health.
// Team (GitHub token in the Authorization header): /api/me, /api/messages, /api/stats, /api/team, /api/audit.
// Nothing here stores IP addresses, tokens or cookies. See docs/backend.md.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, name TEXT, email TEXT NOT NULL, subject TEXT, body TEXT NOT NULL, device TEXT, page TEXT, status TEXT NOT NULL DEFAULT 'new', note TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_status ON messages (status, created_at)`,
  `CREATE TABLE IF NOT EXISTS stats (day TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, kind, key))`,
  `CREATE TABLE IF NOT EXISTS admins (login TEXT PRIMARY KEY COLLATE NOCASE, role TEXT NOT NULL, added_by TEXT, added_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS limits (bucket TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (bucket, day))`,
  `CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT)`,
];

// What each role may do. The owner is the GitHub account that owns the repository.
export const CAN = {
  owner: ['messages', 'messages.delete', 'stats', 'team', 'audit'],
  editor: ['messages', 'messages.delete', 'stats'],
  support: ['messages'],
};
export const ROLES = ['editor', 'support'];
const STATUSES = ['new', 'read', 'resolved', 'spam'];

const MAX_BODY = 8 * 1024;
const LIMITS = { message: 5, track: 600, messageAll: 300, trackAll: 200000 };
const EMAIL = /^[^\s@<>"'()\\,;:]+@[^\s@<>"'()\\,;:]+\.[^\s@<>"'()\\,;:]+$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,100}$/;
const PATH = /^\/[a-z0-9/_.-]{0,120}$/;
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;

const schemaDone = new WeakSet();
async function ensureSchema(db) {
  if (schemaDone.has(db)) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  schemaDone.add(db);
}

const enc = new TextEncoder();
async function sha(text) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const today = () => new Date().toISOString().slice(0, 10);
const now = () => new Date().toISOString();
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);

const origins = (env) => String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);

function headers(env, req, extra = {}) {
  const o = req.headers.get('Origin');
  const h = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
    ...extra,
  };
  if (o && origins(env).includes(o)) {
    h['Access-Control-Allow-Origin'] = o;
    h['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    h['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, PUT, DELETE, OPTIONS';
    h['Access-Control-Max-Age'] = '86400';
  }
  return h;
}
const reply = (env, req, status, body) => new Response(JSON.stringify(body), { status, headers: headers(env, req) });

async function readJson(req) {
  const text = await req.text();
  if (text.length > MAX_BODY) throw httpError(413, 'That request is too large.');
  try {
    const v = JSON.parse(text || '{}');
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw 0;
    return v;
  } catch {
    throw httpError(400, 'The request is not valid JSON.');
  }
}
function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// Counts one use of a bucket today. Returns false once the limit is passed.
async function hit(db, bucket, max) {
  const day = today();
  await db.prepare('INSERT INTO limits (bucket, day, n) VALUES (?, ?, 1) ON CONFLICT (bucket, day) DO UPDATE SET n = n + 1').bind(bucket, day).run();
  const row = await db.prepare('SELECT n FROM limits WHERE bucket = ? AND day = ?').bind(bucket, day).first();
  return (row?.n ?? 0) <= max;
}
async function visitor(env, req) {
  const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
  return (await sha(`${ip}:${today()}:${env.IP_SALT || 'specgrid'}`)).slice(0, 16);
}

// ---- who is calling (team endpoints) ----
const seen = new Map();
async function whoAmI(env, req) {
  const m = /^Bearer\s+(\S{1,300})$/.exec(req.headers.get('Authorization') || '');
  if (!m) throw httpError(401, 'Log in first.');
  const key = await sha(m[1]);
  const hit1 = seen.get(key);
  let login = hit1 && hit1.exp > Date.now() ? hit1.login : '';
  if (!login) {
    const r = await (env.fetchImpl || fetch)('https://api.github.com/user', {
      headers: { Authorization: 'Bearer ' + m[1], Accept: 'application/vnd.github+json', 'User-Agent': 'specgrid-api' },
    });
    if (!r.ok) throw httpError(401, 'GitHub did not accept that token.');
    login = String((await r.json()).login || '');
    if (!LOGIN.test(login)) throw httpError(401, 'GitHub did not accept that token.');
    seen.set(key, { login, exp: Date.now() + 5 * 60 * 1000 });
    if (seen.size > 500) seen.clear();
  }
  let role = '';
  if (login.toLowerCase() === String(env.GITHUB_OWNER || '').toLowerCase()) role = 'owner';
  else {
    const row = await env.DB.prepare('SELECT role FROM admins WHERE login = ?').bind(login).first();
    role = row && CAN[row.role] ? row.role : '';
  }
  if (!role) throw httpError(403, 'This GitHub account is not on the team.');
  return { login, role };
}
const need = (who, perm) => {
  if (!CAN[who.role].includes(perm)) throw httpError(403, 'Your role cannot do that.');
};
async function log(db, actor, action, detail) {
  await db.prepare('INSERT INTO audit (at, actor, action, detail) VALUES (?, ?, ?, ?)').bind(now(), actor, action, clip(detail, 300)).run();
}

// ---- public endpoints ----
async function postMessage(env, req) {
  const b = await readJson(req);
  // Hidden field and a minimum fill time catch most bots. They get a normal answer so they learn nothing.
  const t = Number(b.t);
  if (clip(b.hp, 50) || (Number.isFinite(t) && Date.now() - t < 3000)) return { ok: true };
  const email = clip(b.email, 120).toLowerCase();
  const message = clip(b.message, 2000);
  const kind = b.kind === 'error' ? 'error' : 'contact';
  const device = clip(b.device, 101).toLowerCase();
  const page = clip(b.page, 121).toLowerCase();
  if (!EMAIL.test(email)) throw httpError(400, 'Enter a valid email address.');
  if (message.length < 10) throw httpError(400, 'Write at least a few words.');
  if (device && !SLUG.test(device)) throw httpError(400, 'That device is not valid.');
  if (page && !PATH.test(page)) throw httpError(400, 'That page is not valid.');
  const v = await visitor(env, req);
  if (!(await hit(env.DB, 'msg:' + v, LIMITS.message)) || !(await hit(env.DB, 'msg:all', LIMITS.messageAll)))
    throw httpError(429, 'Too many messages today. Please try again tomorrow.');
  await env.DB.prepare('INSERT INTO messages (kind, name, email, subject, body, device, page, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(kind, clip(b.name, 80), email, clip(b.subject, 120), message, device, page, now(), now()).run();
  return { ok: true };
}

async function postTrack(env, req) {
  const b = await readJson(req);
  const ua = req.headers.get('User-Agent') || '';
  if (/bot|crawl|spider|slurp|headless|preview/i.test(ua)) return { ok: true };
  let kind, key;
  if (b.t === 'view') {
    const p = clip(b.p, 121).toLowerCase().split('?')[0].replace(/\/+$/, '') || '/';
    if (!PATH.test(p) || p.startsWith('/admin')) throw httpError(400, 'Not a valid page.');
    kind = 'view';
    key = p;
  } else if (b.t === 'click') {
    const d = clip(b.d, 101).toLowerCase(), s = clip(b.s, 30);
    if (!SLUG.test(d) || !/^[A-Za-z0-9 .&'-]{1,30}$/.test(s)) throw httpError(400, 'Not a valid click.');
    kind = 'click';
    key = d + '|' + s;
  } else throw httpError(400, 'Unknown event.');
  const v = await visitor(env, req);
  if (!(await hit(env.DB, 'trk:' + v, LIMITS.track)) || !(await hit(env.DB, 'trk:all', LIMITS.trackAll))) return { ok: true };
  await env.DB.prepare('INSERT INTO stats (day, kind, key, n) VALUES (?, ?, ?, 1) ON CONFLICT (day, kind, key) DO UPDATE SET n = n + 1').bind(today(), kind, key).run();
  return { ok: true };
}

// ---- team endpoints ----
async function listMessages(env, who, url) {
  need(who, 'messages');
  const status = url.searchParams.get('status') || '';
  const q = clip(url.searchParams.get('q'), 60).toLowerCase();
  const where = [], args = [];
  if (STATUSES.includes(status)) { where.push('status = ?'); args.push(status); }
  if (q) { where.push("(lower(email) LIKE ? ESCAPE '\\' OR lower(body) LIKE ? ESCAPE '\\' OR lower(coalesce(name,'')) LIKE ? ESCAPE '\\' OR lower(coalesce(device,'')) LIKE ? ESCAPE '\\')"); const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%'; args.push(like, like, like, like); }
  const rows = await env.DB.prepare(`SELECT id, kind, name, email, subject, body, device, page, status, note, created_at FROM messages ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC, id DESC LIMIT 100`).bind(...args).all();
  const counts = await env.DB.prepare('SELECT status, COUNT(*) AS n FROM messages GROUP BY status').all();
  return { messages: rows.results, counts: Object.fromEntries(counts.results.map((r) => [r.status, r.n])) };
}
async function updateMessage(env, who, id, req) {
  need(who, 'messages');
  const b = await readJson(req);
  const sets = [], args = [];
  if (b.status !== undefined) {
    if (!STATUSES.includes(b.status)) throw httpError(400, 'Unknown status.');
    sets.push('status = ?'); args.push(b.status);
  }
  if (b.note !== undefined) { sets.push('note = ?'); args.push(clip(b.note, 500)); }
  if (!sets.length) throw httpError(400, 'Nothing to change.');
  const r = await env.DB.prepare(`UPDATE messages SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).bind(...args, now(), id).run();
  if (!r.meta.changes) throw httpError(404, 'That message no longer exists.');
  await log(env.DB, who.login, 'message.update', `#${id} ${b.status || 'note'}`);
  return { ok: true };
}
async function deleteMessage(env, who, id) {
  need(who, 'messages.delete');
  const r = await env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(id).run();
  if (!r.meta.changes) throw httpError(404, 'That message no longer exists.');
  await log(env.DB, who.login, 'message.delete', `#${id}`);
  return { ok: true };
}
async function stats(env, who, url) {
  need(who, 'stats');
  const days = Math.min(90, Math.max(1, Number(url.searchParams.get('days')) || 30));
  const from = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
  const q = (sql) => env.DB.prepare(sql).bind(from).all().then((r) => r.results);
  const [daily, pages, clicks, totals] = await Promise.all([
    q("SELECT day, SUM(n) AS n FROM stats WHERE kind = 'view' AND day >= ? GROUP BY day ORDER BY day"),
    q("SELECT key, SUM(n) AS n FROM stats WHERE kind = 'view' AND day >= ? GROUP BY key ORDER BY n DESC LIMIT 20"),
    q("SELECT key, SUM(n) AS n FROM stats WHERE kind = 'click' AND day >= ? GROUP BY key ORDER BY n DESC LIMIT 20"),
    q("SELECT kind, SUM(n) AS n FROM stats WHERE day >= ? GROUP BY kind"),
  ]);
  return { days, from, daily, pages, clicks, totals: Object.fromEntries(totals.map((r) => [r.kind, r.n])) };
}
async function team(env, who) {
  need(who, 'team');
  const rows = await env.DB.prepare('SELECT login, role, added_by, added_at FROM admins ORDER BY added_at').all();
  return { owner: env.GITHUB_OWNER, members: rows.results };
}
async function setMember(env, who, login, req) {
  need(who, 'team');
  if (!LOGIN.test(login)) throw httpError(400, 'That is not a GitHub username.');
  if (login.toLowerCase() === String(env.GITHUB_OWNER).toLowerCase()) throw httpError(400, 'The owner always has full access.');
  const b = await readJson(req);
  if (!ROLES.includes(b.role)) throw httpError(400, 'Role must be editor or support.');
  const count = (await env.DB.prepare('SELECT COUNT(*) AS n FROM admins').first()).n;
  const exists = await env.DB.prepare('SELECT 1 AS x FROM admins WHERE login = ?').bind(login).first();
  if (!exists && count >= 20) throw httpError(400, 'The team is limited to 20 people.');
  await env.DB.prepare('INSERT INTO admins (login, role, added_by, added_at) VALUES (?, ?, ?, ?) ON CONFLICT (login) DO UPDATE SET role = excluded.role').bind(login, b.role, who.login, now()).run();
  await log(env.DB, who.login, 'team.set', `${login} = ${b.role}`);
  return { ok: true };
}
async function removeMember(env, who, login) {
  need(who, 'team');
  if (!LOGIN.test(login)) throw httpError(400, 'That is not a GitHub username.');
  const r = await env.DB.prepare('DELETE FROM admins WHERE login = ?').bind(login).run();
  if (!r.meta.changes) throw httpError(404, 'That person is not on the team.');
  await log(env.DB, who.login, 'team.remove', login);
  return { ok: true };
}
async function auditLog(env, who) {
  need(who, 'audit');
  const rows = await env.DB.prepare('SELECT at, actor, action, detail FROM audit ORDER BY id DESC LIMIT 100').all();
  return { entries: rows.results };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    try {
      const o = req.headers.get('Origin');
      if (o && !origins(env).includes(o)) throw httpError(403, 'This website is not allowed to use the API.');
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: headers(env, req) });
      if (path === '/api/health') return reply(env, req, 200, { ok: true });
      if (!env.DB) throw httpError(503, 'The database is not connected yet.');
      await ensureSchema(env.DB);
      const m = req.method;
      if (path === '/api/message' && m === 'POST') {
        if (!o) throw httpError(403, 'Use the form on the website.');
        return reply(env, req, 200, await postMessage(env, req));
      }
      if (path === '/api/track' && m === 'POST') {
        if (!o) throw httpError(403, 'Not allowed.');
        return reply(env, req, 200, await postTrack(env, req));
      }
      if (!path.startsWith('/api/')) throw httpError(404, 'Not found.');
      const who = await whoAmI(env, req);
      if (path === '/api/me' && m === 'GET') return reply(env, req, 200, { login: who.login, role: who.role, can: CAN[who.role] });
      if (path === '/api/messages' && m === 'GET') return reply(env, req, 200, await listMessages(env, who, url));
      const mm = /^\/api\/messages\/(\d{1,12})$/.exec(path);
      if (mm && m === 'PATCH') return reply(env, req, 200, await updateMessage(env, who, Number(mm[1]), req));
      if (mm && m === 'DELETE') return reply(env, req, 200, await deleteMessage(env, who, Number(mm[1])));
      if (path === '/api/stats' && m === 'GET') return reply(env, req, 200, await stats(env, who, url));
      if (path === '/api/team' && m === 'GET') return reply(env, req, 200, await team(env, who));
      const tm = /^\/api\/team\/([^/]{1,40})$/.exec(path);
      if (tm && m === 'PUT') return reply(env, req, 200, await setMember(env, who, decodeURIComponent(tm[1]), req));
      if (tm && m === 'DELETE') return reply(env, req, 200, await removeMember(env, who, decodeURIComponent(tm[1])));
      if (path === '/api/audit' && m === 'GET') return reply(env, req, 200, await auditLog(env, who));
      throw httpError(404, 'Not found.');
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error('api error', e && e.message);
      return reply(env, req, status, { error: status === 500 ? 'Something went wrong. Try again.' : e.message });
    }
  },
};
