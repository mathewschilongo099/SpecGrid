-- Tables used by the backend. The Worker also creates them on first use, so running this file is optional.
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  name TEXT,
  email TEXT NOT NULL,
  subject TEXT,
  body TEXT NOT NULL,
  device TEXT,
  page TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_status ON messages (status, created_at);
CREATE TABLE IF NOT EXISTS stats (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind, key)
);
CREATE TABLE IF NOT EXISTS admins (
  login TEXT PRIMARY KEY COLLATE NOCASE,
  role TEXT NOT NULL,
  added_by TEXT,
  added_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS limits (
  bucket TEXT NOT NULL,
  day TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, day)
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT
);
