// Maps that players publish. An admin accepts or rejects each of them, and switches maps on and off.
import { ARENAS, isArenaDef, problems, type ArenaDef } from '../src/engine/maps.ts';
import { bare, mark, type Entry, type Sent, type Shared } from '../src/engine/share.ts';
import { line, Refused, type Db } from './db.ts';

/** `now` is the version in matches, `next` the one to decide on. `key` tells the maps of one player apart. An `official` map counts as one of the game's own: nobody is named as its maker. */
interface Row { id: number; user: string; by: string; key: string; at: number; state: Sent['state']; note: string; playing: number; official: number; now: string | null; now_mark: string | null; next: string | null; next_mark: string | null }
const MOST = 60, WAITING = 10, LEAST = 3, OLD = 60, KEY = /^[0-9a-f-]{36}$/;

export function mapStore(db: Db) {
  const builtIn = ARENAS.filter((a) => !a.custom).map((a) => a.id), all = (rest = '', ...v: (string | number)[]) => db.prepare(`SELECT m.*, u.name AS by FROM maps m JOIN users u ON u.id = m.user ${rest}`).all(...v) as unknown as Row[];
  const run = (sql: string, ...v: (string | number)[]) => db.prepare(sql).run(...v), count = (where: string, ...v: string[]) => Number(db.prepare(`SELECT count(*) n FROM maps WHERE ${where}`).get(...v)!.n), off = () => db.prepare('SELECT map FROM switched_off').all().map((r) => r.map as string);
  const find = (id: unknown) => { const r = typeof id === 'number' ? all('WHERE m.id = ?', id)[0] : undefined; if (!r) throw new Refused('That map is gone.', 404); return r; }, own = (user: string, key: unknown) => (typeof key === 'string' ? all('WHERE m.user = ? AND m.key = ?', user, key)[0] : undefined);
  const playing = () => builtIn.length - off().filter((o) => builtIn.includes(o)).length + count('now IS NOT NULL AND playing = 1');
  const sent = (r: Row): Sent => ({ key: r.key, id: r.id, state: r.state, note: r.note, on: !!r.playing, ...(r.now_mark && { mark: r.now_mark }), ...(r.next_mark && { sent: r.next_mark }) });
  return {
    /** Like a built-in map, an official one can still be trained on while it is switched off. */
    shared(): Shared { const l = all('WHERE m.now IS NOT NULL AND (m.playing = 1 OR m.official = 1) ORDER BY m.id'); return { off: [...off(), ...l.filter((r) => !r.playing).map((r) => `pub:${r.id}`)], maps: l.map((r) => ({ ...JSON.parse(r.now!), id: `pub:${r.id}`, ...(r.official ? { official: true } : { by: r.by }), mark: r.now_mark! })) }; },
    mine: (user: string): Sent[] => all('WHERE m.user = ? ORDER BY m.id', user).map(sent),
    waiting: () => count(`state = 'waiting'`),
    publish(user: string, q: { key?: unknown; map?: unknown }): Sent {
      const { key } = q, raw = { ...(q.map as ArenaDef), id: 'map:0' }; if (typeof key !== 'string' || !KEY.test(key)) throw new Refused('That map cannot be published.');
      if (!isArenaDef(raw)) throw new Refused('That is not a map.'); const map = bare({ ...raw, name: line(raw.name, 24) || 'New map', about: line(raw.about, 90) }), bad = problems({ ...map, id: 'map:0' })[0]; if (bad) throw new Refused(`The map is not ready: ${bad}`);
      const m = mark({ ...map, id: '' }), r = own(user, key); if (db.prepare('SELECT 1 FROM maps WHERE now_mark = ? AND id <> ?').get(m, r?.id ?? 0)) throw new Refused('That map is already in the game.');
      if (r?.state !== 'waiting' && r?.now_mark !== m && count(`user = ? AND state = 'waiting'`, user) >= WAITING) throw new Refused(`You have ${WAITING} maps waiting for an admin. Let those be decided first.`, 429);
      if (!r) {
        if (count('user = ?', user) >= MOST && !run(`DELETE FROM maps WHERE id = (SELECT id FROM maps WHERE user = ? AND state = 'rejected' AND now IS NULL ORDER BY at LIMIT 1)`, user).changes) throw new Refused('You have published as many maps as fit.', 429);
        run(`INSERT INTO maps (user, key, at, state, next, next_mark) VALUES (?, ?, ?, 'waiting', ?, ?)`, user, key, Date.now(), JSON.stringify(map), m);
      } else if (r.now_mark === m) run(`UPDATE maps SET next = NULL, next_mark = NULL, state = 'accepted', note = '', at = ? WHERE id = ?`, Date.now(), r.id); else run(`UPDATE maps SET next = ?, next_mark = ?, state = 'waiting', note = '', at = ? WHERE id = ?`, JSON.stringify(map), m, Date.now(), r.id);
      return sent(own(user, key)!);
    },
    /** The player takes back a version nobody decided on yet. */
    withdraw(user: string, key: unknown) { const r = own(user, key); if (r?.state !== 'waiting') throw new Refused('An admin has already decided about that map.', 409); if (r.now) run(`UPDATE maps SET next = NULL, next_mark = NULL, state = 'accepted' WHERE id = ?`, r.id); else run('DELETE FROM maps WHERE id = ?', r.id); },
    all: (): { off: string[]; rows: Entry[] } => ({ off: off(), rows: all(`WHERE m.now IS NOT NULL OR m.state = 'waiting' OR m.id IN (SELECT id FROM maps WHERE state = 'rejected' ORDER BY at DESC LIMIT ${OLD}) ORDER BY m.id`).map((r) => ({ id: r.id, by: r.by, at: r.at, state: r.state, note: r.note, on: !!r.playing, official: !!r.official, ...(r.now && { now: { ...JSON.parse(r.now), id: `pub:${r.id}` } }), ...(r.next && { next: { ...JSON.parse(r.next), id: `next:${r.id}` }, mark: r.next_mark! }) })) }),
    /** `seen` is the mark of the version the admin looked at, so a newer one is never accepted by accident. `official` accepts it as one of the game's own maps. */
    decide(id: unknown, accept: unknown, note: unknown, seen: unknown, official: unknown = false) {
      const r = find(id); if (!r.next) throw new Refused('There is nothing to decide about that map any more.', 409); if (seen !== r.next_mark) throw new Refused('The player has sent a newer version. Look at that one first.', 409);
      if (accept === true) { if (db.prepare('SELECT 1 FROM maps WHERE now_mark = ? AND id <> ?').get(r.next_mark, r.id)) throw new Refused('That map is already in the game.', 409); run(`UPDATE maps SET now = next, now_mark = next_mark, next = NULL, next_mark = NULL, state = 'accepted', note = '', playing = 1, official = ? WHERE id = ?`, +(official === true), r.id); }
      else run(`UPDATE maps SET state = 'rejected', note = ? WHERE id = ?`, line(note, 200), r.id);
    },
    /** Makes an accepted map official, or names its maker again. */
    official(id: unknown, on: unknown) { const r = find(id); if (!r.now) throw new Refused('Accept that map first.', 409); run('UPDATE maps SET official = ? WHERE id = ?', +(on === true), r.id); },
    /** Switches a built-in map (by name) or a published one (by number) on or off. */
    turn(id: unknown, on: unknown) {
      const r = typeof id === 'number' ? find(id) : null; if (!r && !builtIn.includes(id as string)) throw new Refused('That map is gone.', 404); if (r && !r.now) throw new Refused('Accept that map first.', 409);
      const was = r ? !!r.playing : !off().includes(id as string); if (was === !!on) return; if (!on && playing() <= LEAST) throw new Refused(`At least ${LEAST} maps have to stay on, because each team bans one.`, 409);
      if (r) run('UPDATE maps SET playing = ? WHERE id = ?', +!!on, r.id); else run(on ? 'DELETE FROM switched_off WHERE map = ?' : 'INSERT INTO switched_off VALUES (?)', id as string);
    },
  };
}
