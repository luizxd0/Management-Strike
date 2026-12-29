// The game's database: one SQLite file, with accounts, sign-ins, careers and published maps.
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';
import { layout, type ArenaDef } from '../src/engine/maps.ts';
import { bare, mark, same } from '../src/engine/share.ts';

/** Something the player or an admin should read. */
export class Refused extends Error { code: number; constructor(text: string, code = 400) { super(text); this.code = code; } }
/** Text from outside, on one line and not too long. */
export const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, max) : '');

/** Every change to the tables is a new step at the end, so older databases catch up by themselves. */
const STEPS: (string | ((db: DatabaseSync) => void))[] = [`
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
`, (db) => {
  // The nicknames ("nick") and full names ("name") of the players that managers made up. Squads from before this keep theirs.
  db.exec('CREATE TABLE names (kind TEXT NOT NULL, same TEXT NOT NULL, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, PRIMARY KEY (kind, same)) STRICT; CREATE INDEX names_user ON names (user)'); const put = db.prepare('INSERT OR IGNORE INTO names VALUES (?, ?, ?)');
  for (const r of db.prepare('SELECT user, ranked FROM careers WHERE ranked IS NOT NULL').all()) for (const p of JSON.parse(r.ranked as string).players) { put.run('nick', same(p.nick), r.user); put.run('name', same(p.name), r.user); }
}, (db) => {
  // Squads, their money and their players move out of the careers, which are written by browsers. `moved` says that a player came or went.
  db.exec(`CREATE TABLE clubs (id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL UNIQUE REFERENCES users ON DELETE CASCADE, name TEXT NOT NULL, tag TEXT NOT NULL, color TEXT NOT NULL, money INTEGER NOT NULL, rating INTEGER NOT NULL, won INTEGER NOT NULL DEFAULT 0, lost INTEGER NOT NULL DEFAULT 0, diff INTEGER NOT NULL DEFAULT 0, practice TEXT NOT NULL DEFAULT '', know TEXT NOT NULL, rookie_at INTEGER NOT NULL, moved INTEGER NOT NULL DEFAULT 0) STRICT;
    CREATE TABLE players (id INTEGER PRIMARY KEY AUTOINCREMENT, club INTEGER NOT NULL REFERENCES clubs ON DELETE CASCADE, place INTEGER NOT NULL, nick TEXT NOT NULL, nick_same TEXT NOT NULL UNIQUE, name TEXT NOT NULL, name_same TEXT NOT NULL UNIQUE, country TEXT NOT NULL, role TEXT NOT NULL, focus TEXT NOT NULL, stats TEXT NOT NULL, potential REAL NOT NULL, kills INTEGER NOT NULL DEFAULT 0, deaths INTEGER NOT NULL DEFAULT 0, matches INTEGER NOT NULL DEFAULT 0, face INTEGER, price INTEGER) STRICT;
    CREATE INDEX players_club ON players (club); CREATE INDEX players_price ON players (price) WHERE price IS NOT NULL;
    CREATE TABLE matches (id INTEGER PRIMARY KEY AUTOINCREMENT, a INTEGER NOT NULL REFERENCES clubs ON DELETE CASCADE, b INTEGER NOT NULL REFERENCES clubs ON DELETE CASCADE, at INTEGER NOT NULL, map TEXT NOT NULL, score_a INTEGER NOT NULL, score_b INTEGER NOT NULL, change INTEGER NOT NULL, money_a INTEGER NOT NULL, money_b INTEGER NOT NULL, replay BLOB NOT NULL) STRICT;
    CREATE INDEX matches_a ON matches (a, at); CREATE INDEX matches_b ON matches (b, at); INSERT INTO sqlite_sequence VALUES ('players', 1000000)`);
  // Everyone keeps the squad they made. It starts with the same money as a new one, and its sixth player can join at once.
  const club = db.prepare('INSERT INTO clubs (user, name, tag, color, money, rating, practice, know, rookie_at) VALUES (?, ?, ?, ?, 25000, 1000, ?, ?, 0)'), put = db.prepare('INSERT INTO players (club, place, nick, nick_same, name, name_same, country, role, focus, stats, potential, face) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'), has = { nick: db.prepare('SELECT 1 FROM players WHERE nick_same = ?'), name: db.prepare('SELECT 1 FROM players WHERE name_same = ?') };
  const one = (k: 'nick' | 'name', v: string) => { let s = v; for (let i = 2; has[k].get(same(s)); i++) s = `${v} ${i}`; return s; };
  for (const r of db.prepare('SELECT user, data FROM careers ORDER BY at').all()) {
    const c = JSON.parse(gunzipSync(r.data as Uint8Array).toString('utf8')), t = c.teams?.[c.me]; if (c.v !== 2 || !t) continue; const { lastInsertRowid: id } = club.run(r.user, line(t.name, 22), line(t.tag, 4), t.color, line(c.practice, 40), JSON.stringify(t.maps));
    t.ids.slice(0, 8).forEach((i: number, k: number) => { const p = c.players[i], nick = one('nick', line(p.nick, 14)), name = one('name', line(p.name, 30)); put.run(id, k, nick, same(nick), name, same(name), p.country, p.role, p.focus, JSON.stringify(p.stats), p.potential, i); });
  }
  db.exec('DROP TABLE names; ALTER TABLE careers DROP COLUMN ranked');
}, `
  CREATE TABLE altered (map TEXT PRIMARY KEY, data TEXT, mark TEXT, gone INTEGER NOT NULL DEFAULT 0) STRICT;
`, `
  CREATE TABLE map_order (map TEXT PRIMARY KEY, place INTEGER NOT NULL) STRICT;
`, `
  ALTER TABLE clubs ADD COLUMN cleared INTEGER NOT NULL DEFAULT 0;
`, `
  ALTER TABLE users ADD COLUMN lang TEXT NOT NULL DEFAULT 'en';
`, (db) => {
  // Tunnels used to open into low ground that they only pass below. Routes and holding spots the game chose itself may lead through there, so it chooses them again, as it does whenever a map is saved.
  for (const r of db.prepare('SELECT id, now, next FROM maps').all()) for (const k of ['now', 'next'] as const) {
    const d = r[k] ? (JSON.parse(r[k] as string) as ArenaDef) : null; if (!d?.under || d.tuned) continue; const map = bare(layout({ ...d, id: `pub:${r.id}` }));
    db.prepare(`UPDATE maps SET ${k} = ?, ${k}_mark = ? WHERE id = ?`).run(JSON.stringify(map), mark({ ...map, id: '' }), r.id);
  }
}];

export function openDb(dir: string) {
  mkdirSync(dir, { recursive: true }); const db = new DatabaseSync(join(dir, 'game.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000');
  for (let v = Number(db.prepare('PRAGMA user_version').get()!.user_version); v < STEPS.length; v++) { const s = STEPS[v]; db.exec('BEGIN'); if (typeof s === 'string') db.exec(s); else s(db); db.exec(`PRAGMA user_version = ${v + 1}; COMMIT`); }
  return db;
}
/** A copy that is never cleaned up, made before something that cannot be undone. */
export async function copyBefore(db: Db, dir: string, what: string) { const to = join(dir, 'backups'); mkdirSync(to, { recursive: true }); await backup(db, join(to, `before-${what}-${Date.now()}.db`)); }
export type Db = ReturnType<typeof openDb>;

/** Keeps a copy of the database for each of the last seven days it was used. */
export async function copyOfToday(db: Db, dir: string) {
  const to = join(dir, 'backups'), name = `game-${new Date().toISOString().slice(0, 10)}.db`; mkdirSync(to, { recursive: true });
  const kept = () => readdirSync(to).filter((f) => /^game-\d{4}-\d\d-\d\d\.db$/.test(f)).sort(); if (kept().includes(name)) return;
  await backup(db, join(to, name)); for (const f of kept().slice(0, -7)) rmSync(join(to, f));
}
