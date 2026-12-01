import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';

for (const d of ['sites', 'covers', 'tmp']) fs.mkdirSync(path.join(config.dataDir, d), { recursive: true });

export const db = new Database(path.join(config.dataDir, 'htmlab.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  class_name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student','admin')),
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  authors TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','unlisted')),
  blocked INTEGER NOT NULL DEFAULT 0,
  version TEXT NOT NULL,
  entry TEXT NOT NULL,
  auto_cover TEXT,
  custom_cover TEXT,
  files TEXT NOT NULL,
  report TEXT NOT NULL,
  file_count INTEGER NOT NULL,
  total_bytes INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS projects_user ON projects(user_id);
`);
if (!db.pragma('table_info(users)').some((c) => c.name === 'guides')) db.exec("ALTER TABLE users ADD COLUMN guides TEXT NOT NULL DEFAULT ''");

export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
db.function('fold', { deterministic: true }, fold);

export const siteDir = (p) => path.join(config.dataDir, 'sites', String(p.id), p.version);
export const coverPath = (name) => path.join(config.dataDir, 'covers', name);
export function clearTmp() {
  const tmp = path.join(config.dataDir, 'tmp');
  for (const d of fs.readdirSync(tmp)) fs.rmSync(path.join(tmp, d), { recursive: true, force: true });
}
