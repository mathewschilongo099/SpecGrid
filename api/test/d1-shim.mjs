import { DatabaseSync } from 'node:sqlite';

// An in-memory SQLite database with the small part of the D1 interface the Worker uses.
export function d1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    _sql: sql,
  });
  return { prepare: (s) => stmt(s), batch: async (list) => { for (const s of list) db.exec(s._sql); return []; }, raw: db };
}
