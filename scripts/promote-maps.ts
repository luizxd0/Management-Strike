// One-time migration for the three published maps promoted to built-ins.
// Run with node scripts/promote-maps.ts <directory containing game.db>.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { gzipSync } from 'node:zlib';
import { accountStore } from '../server/accounts.ts';
import { parseSave, type Career } from '../src/engine/career.ts';
import { mark } from '../src/engine/share.ts';

const published = [
  { id: 'dust2', version: '57447c641a585bf2' },
  { id: 'inferno', version: '0d53375b629937c5' },
  { id: 'nuke', version: 'b69eee1692396f66' },
];

export function moveReferences(c: Career, from: string, to: string) {
  const move = (table: Record<string, unknown>, key: string, dest: string) => {
    if (!Object.hasOwn(table, key)) return;
    table[dest] ??= table[key];
    delete table[key];
  };
  const preset = (id: string) => id.startsWith(from + ':') ? to + id.slice(from.length) : id;
  for (const t of c.tactics) if (t.map === from) t.map = to;
  for (const team of c.teams) move(team.maps, from, to);
  for (const day of c.days) for (const g of day.games) if (g.map === from) g.map = to;
  if (c.practice === from) c.practice = to;
  move(c.holds, from, to);
  move(c.plan, from, to);
  const plan = c.plan[to];
  if (plan) for (const slot of ['atk', 'def', 'ecoAtk', 'ecoDef'] as const) {
    const id = plan[slot];
    if (id) plan[slot] = preset(id);
  }
  for (const table of [c.form, c.stats, c.trials]) for (const key of Object.keys(table))
    if (key.startsWith(from + ':')) move(table, key, preset(key));
  for (const key of Object.keys(c.notes)) if (key.endsWith(':' + from))
    move(c.notes, key, key.slice(0, -from.length) + to);
}

export function promote(db: DatabaseSync) {
  const people = accountStore(db);
  db.exec('BEGIN IMMEDIATE');
  try {
    const matches = published.map(({ id, version }) => {
      const rows = db.prepare("SELECT id, user, now FROM maps WHERE now_mark=? AND state='accepted' AND next IS NULL AND playing=1").all(version);
      assert.equal(rows.length, 1, 'Expected one active publication for ' + id);
      const row = rows[0];
      assert.equal(mark(JSON.parse(String(row.now))), version);
      return { id, version, pub: Number(row.id), owner: row.user };
    });
    for (const { user } of db.prepare('SELECT user FROM careers').all()) {
      const saved = people.career(String(user));
      const c: Career = JSON.parse(saved.career!);
      for (const { id, version, pub, owner } of matches) {
        // Prefer the current editor copy to older published and local aliases.
        const own = user === owner && c.custom.find(m => m.pub === pub && mark(m) === version);
        if (own) {
          moveReferences(c, own.id, id);
          c.custom = c.custom.filter(m => m !== own);
        }
        moveReferences(c, 'pub:' + pub, id);
        moveReferences(c, 'local:' + id, id);
      }
      moveReferences(c, 'local:mirage', 'mirage');
      const text = JSON.stringify(c);
      if (text === saved.career) continue;
      const checked = parseSave(text);
      assert.equal(checked.tactics.length, c.tactics.length);
      assert.equal(checked.custom.length, c.custom.length);
      people.keep(String(user), saved.rev, randomUUID(), gzipSync(text));
    }
    for (const { pub, version } of matches)
      assert.equal(db.prepare('DELETE FROM maps WHERE id=? AND now_mark=?').run(pub, version).changes, 1);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

if (import.meta.main) {
  const dir = process.argv[2];
  assert(dir, 'Supply the directory containing game.db');
  const db = new DatabaseSync(join(dir, 'game.db'));
  const file = join(dir, 'backups', 'before-mirage-' + Date.now() + '.db');
  mkdirSync(join(dir, 'backups'), { recursive: true });
  await backup(db, file);
  const copy = new DatabaseSync(file, { readOnly: true });
  assert.equal(copy.prepare('PRAGMA quick_check').get()!.quick_check, 'ok');
  copy.close();
  console.log('Verified backup', file);
  promote(db);
  db.close();
}
