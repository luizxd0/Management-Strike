// The game's database: one SQLite file, with accounts, sign-ins, careers and published maps.
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';

/** Something the player or an admin should read. */
export class Refused extends Error { code: number; constructor(text: string, code = 400) { super(text); this.code = code; } }
/** Text from outside, on one line and not too long. */
export const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, max) : '');

/** Every change to the tables is a new step at the end, so older databases catch up by themselves. */
const STEPS = [`
  CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, same TEXT NOT NULL UNIQUE, pass TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('player', 'admin', 'owner')), blocked INTEGER NOT NULL DEFAULT 0, made INTEGER NOT NULL, seen INTEGER NOT NULL) STRICT;
  CREATE TABLE sessions (hash TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, until INTEGER NOT NULL) STRICT;
  CREATE INDEX sessions_user ON sessions (user);
  CREATE TABLE careers (user TEXT PRIMARY KEY REFERENCES users ON DELETE CASCADE, rev INTEGER NOT NULL, mark TEXT NOT NULL, team TEXT NOT NULL, at INTEGER NOT NULL, data BLOB NOT NULL) STRICT;
  CREATE TABLE maps (id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, key TEXT NOT NULL, at INTEGER NOT NULL, state TEXT NOT NULL CHECK (state IN ('waiting', 'accepted', 'rejected')), note TEXT NOT NULL DEFAULT '', playing INTEGER NOT NULL DEFAULT 1, now TEXT, now_mark TEXT, next TEXT, next_mark TEXT, UNIQUE (user, key)) STRICT;
  CREATE INDEX maps_state ON maps (state); CREATE INDEX maps_mark ON maps (now_mark);
  CREATE TABLE switched_off (map TEXT PRIMARY KEY) STRICT;
`, `
  ALTER TABLE maps ADD COLUMN official INTEGER NOT NULL DEFAULT 0;
`, `
  ALTER TABLE careers ADD COLUMN ranked TEXT;
`];

export function openDb(dir: string) {
  mkdirSync(dir, { recursive: true }); const db = new DatabaseSync(join(dir, 'game.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000');
  for (let v = Number(db.prepare('PRAGMA user_version').get()!.user_version); v < STEPS.length; v++) db.exec(`BEGIN; ${STEPS[v]}; PRAGMA user_version = ${v + 1}; COMMIT`);
  return db;
}
export type Db = ReturnType<typeof openDb>;

/** Keeps a copy of the database for each of the last seven days it was used. */
export async function copyOfToday(db: Db, dir: string) {
  const to = join(dir, 'backups'), name = `game-${new Date().toISOString().slice(0, 10)}.db`; mkdirSync(to, { recursive: true });
  const kept = () => readdirSync(to).filter((f) => /^game-\d{4}-\d\d-\d\d\.db$/.test(f)).sort(); if (kept().includes(name)) return;
  await backup(db, join(to, name)); for (const f of kept().slice(0, -7)) rmSync(join(to, f));
}
