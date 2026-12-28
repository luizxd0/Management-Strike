// Maps that players publish. An admin accepts or rejects each of them, and switches maps on and off.
import { BUILT, isArenaDef, problems, type ArenaDef } from '../src/engine/maps.ts';
import { bare, mark, type Altered, type Entry, type Sent, type Shared } from '../src/engine/share.ts';
import { line, Refused, type Db } from './db.ts';

/** `now` is the version in matches, `next` the one to decide on. `key` tells the maps of one player apart. An `official` map counts as one of the game's own: nobody is named as its maker. */
interface Row { id: number; user: string; by: string; key: string; at: number; state: Sent['state']; note: string; playing: number; official: number; now: string | null; now_mark: string | null; next: string | null; next_mark: string | null }
const MOST = 60, WAITING = 10, LEAST = 3, OLD = 60, KEY = /^[0-9a-f-]{36}$/;

export function mapStore(db: Db) {
  const builtIn = BUILT.map((a) => a.id), all = (rest = '', ...v: (string | number)[]) => db.prepare(`SELECT m.*, u.name AS by FROM maps m JOIN users u ON u.id = m.user ${rest}`).all(...v) as unknown as Row[];
  const run = (sql: string, ...v: (string | number)[]) => db.prepare(sql).run(...v), count = (where: string, ...v: string[]) => Number(db.prepare(`SELECT count(*) n FROM maps WHERE ${where}`).get(...v)!.n), off = () => db.prepare('SELECT map FROM switched_off').all().map((r) => r.map as string);
  const find = (id: unknown) => { const r = typeof id === 'number' ? all('WHERE m.id = ?', id)[0] : undefined; if (!r) throw new Refused('That map is gone.', 404); return r; }, own = (user: string, key: unknown) => (typeof key === 'string' ? all('WHERE m.user = ? AND m.key = ?', user, key)[0] : undefined);
  const altered = () => db.prepare('SELECT * FROM altered').all() as unknown as { map: string; data: string | null; mark: string | null; gone: number }[], gone = () => altered().filter((q) => q.gone).map((q) => q.map);
  const order = () => db.prepare('SELECT map FROM map_order ORDER BY place').all().map((r) => r.map as string);
  const playing = () => builtIn.filter((b) => !off().includes(b) && !gone().includes(b)).length + count('now IS NOT NULL AND playing = 1');
  const few = () => { if (playing() <= LEAST) throw new Refused(`At least ${LEAST} maps have to stay in matches, because each team bans one.`, 409); };
  /** A map from someone's browser, without anything that does not belong in one. */
  const checked = (raw: ArenaDef) => { if (!isArenaDef(raw)) throw new Refused('That is not a map.'); const map = bare({ ...raw, name: line(raw.name, 24) || 'New map', about: line(raw.about, 90) }), bad = problems({ ...map, id: 'map:0' })[0]; if (bad) throw new Refused(`The map is not ready: ${bad}`); return map; };
  const sent = (r: Row): Sent => ({ key: r.key, id: r.id, state: r.state, note: r.note, on: !!r.playing, ...(r.now_mark && { mark: r.now_mark }), ...(r.next_mark && { sent: r.next_mark }) });
  return {
    /** Like a built-in map, an official one can still be trained on while it is switched off. */
    shared(): Shared { const own = altered(), changed = own.filter((q) => q.data && !q.gone), left = own.filter((q) => q.gone), l = all('WHERE m.now IS NOT NULL AND (m.playing = 1 OR m.official = 1) ORDER BY m.id'), places = order(); return { off: [...off(), ...l.filter((r) => !r.playing).map((r) => `pub:${r.id}`)], maps: l.map((r) => ({ ...JSON.parse(r.now!), id: `pub:${r.id}`, ...(r.official ? { official: true } : { by: r.by }), mark: r.now_mark! })), ...(changed.length && { built: changed.map((q) => ({ ...JSON.parse(q.data!), id: q.map, mark: q.mark! })) }), ...(left.length && { gone: left.map((q) => q.map) }), ...(places.length && { order: places }) }; },
    mine: (user: string): Sent[] => all('WHERE m.user = ? ORDER BY m.id', user).map(sent),
    waiting: () => count(`state = 'waiting'`),
    publish(user: string, q: { key?: unknown; map?: unknown }): Sent {
      const { key } = q, raw = { ...(q.map as ArenaDef), id: 'map:0' }; if (typeof key !== 'string' || !KEY.test(key)) throw new Refused('That map cannot be published.');
      const map = checked(raw), m = mark({ ...map, id: '' }), r = own(user, key); if (db.prepare('SELECT 1 FROM maps WHERE now_mark = ? AND id <> ?').get(m, r?.id ?? 0)) throw new Refused('That map is already in the game.');
      if (r?.state !== 'waiting' && r?.now_mark !== m && count(`user = ? AND state = 'waiting'`, user) >= WAITING) throw new Refused(`You have ${WAITING} maps waiting for an admin. Let those be decided first.`, 429);
      if (!r) {
        if (count('user = ?', user) >= MOST && !run(`DELETE FROM maps WHERE id = (SELECT id FROM maps WHERE user = ? AND state = 'rejected' AND now IS NULL ORDER BY at LIMIT 1)`, user).changes) throw new Refused('You have published as many maps as fit.', 429);
        run(`INSERT INTO maps (user, key, at, state, next, next_mark) VALUES (?, ?, ?, 'waiting', ?, ?)`, user, key, Date.now(), JSON.stringify(map), m);
      } else if (r.now_mark === m) run(`UPDATE maps SET next = NULL, next_mark = NULL, state = 'accepted', note = '', at = ? WHERE id = ?`, Date.now(), r.id); else run(`UPDATE maps SET next = ?, next_mark = ?, state = 'waiting', note = '', at = ? WHERE id = ?`, JSON.stringify(map), m, Date.now(), r.id);
      return sent(own(user, key)!);
    },
    /** The player takes back a version nobody decided on yet. */
    withdraw(user: string, key: unknown) { const r = own(user, key); if (r?.state !== 'waiting') throw new Refused('An admin has already decided about that map.', 409); if (r.now) run(`UPDATE maps SET next = NULL, next_mark = NULL, state = 'accepted' WHERE id = ?`, r.id); else run('DELETE FROM maps WHERE id = ?', r.id); },
    all: (): { off: string[]; altered: Altered[]; rows: Entry[] } => ({ off: off(), altered: altered().filter((q) => q.gone !== 2).map((q) => ({ id: q.map, gone: !!q.gone, ...(q.data && { map: { ...JSON.parse(q.data), id: q.map } }) })), rows: all(`WHERE m.now IS NOT NULL OR m.state = 'waiting' OR m.id IN (SELECT id FROM maps WHERE state = 'rejected' ORDER BY at DESC LIMIT ${OLD}) ORDER BY m.id`).map((r) => ({ id: r.id, by: r.by, at: r.at, state: r.state, note: r.note, on: !!r.playing, official: !!r.official, ...(r.now && { now: { ...JSON.parse(r.now), id: `pub:${r.id}` } }), ...(r.next && { next: { ...JSON.parse(r.next), id: `next:${r.id}` }, mark: r.next_mark! }) })) }),
    /** `seen` is the mark of the version the admin looked at, so a newer one is never accepted by accident. `official` accepts it as one of the game's own maps. */
    decide(id: unknown, accept: unknown, note: unknown, seen: unknown, official: unknown = false) {
      const r = find(id); if (!r.next) throw new Refused('There is nothing to decide about that map any more.', 409); if (seen !== r.next_mark) throw new Refused('The player has sent a newer version. Look at that one first.', 409);
      if (accept === true) { if (db.prepare('SELECT 1 FROM maps WHERE now_mark = ? AND id <> ?').get(r.next_mark, r.id)) throw new Refused('That map is already in the game.', 409); run(`UPDATE maps SET now = next, now_mark = next_mark, next = NULL, next_mark = NULL, state = 'accepted', note = '', playing = 1, official = ? WHERE id = ?`, +(official === true), r.id); }
      else run(`UPDATE maps SET state = 'rejected', note = ? WHERE id = ?`, line(note, 200), r.id);
    },
    /** Makes an accepted map official, or names its maker again. */
    official(id: unknown, on: unknown) { const r = find(id); if (!r.now) throw new Refused('Accept that map first.', 409); run('UPDATE maps SET official = ? WHERE id = ?', +(on === true), r.id); },
    /** Puts a new version of a built-in or official map into everyone's matches. `seen` is the mark of the version that was changed, so two admins never overwrite each other. */
    change(id: unknown, map: unknown, seen: unknown): { mark: string } {
      const next = checked({ ...(map as ArenaDef), id: 'map:0' }), m = mark({ ...next, id: '' }), newer = () => { throw new Refused('Another admin has changed this map since you opened it. Go back and open it again.', 409); };
      if (db.prepare('SELECT 1 FROM maps WHERE now_mark = ? AND id <> ?').get(m, typeof id === 'number' ? id : 0)) throw new Refused('That map is already in the game.', 409);
      if (typeof id === 'number') { const r = find(id); if (!r.now || !r.official) throw new Refused('Only official maps can be changed here.', 409); if (seen !== r.now_mark) newer(); run('UPDATE maps SET now = ?, now_mark = ? WHERE id = ?', JSON.stringify(next), m, r.id); return { mark: m }; }
      const base = BUILT.find((a) => a.id === id), was = altered().find((q) => q.map === id); if (!base || was?.gone) throw new Refused('That map is gone.', 404); if (seen !== (was?.mark ?? mark(base))) newer();
      if (m === mark(base)) run('DELETE FROM altered WHERE map = ?', base.id); else run('INSERT INTO altered (map, data, mark) VALUES (?, ?, ?) ON CONFLICT (map) DO UPDATE SET data = excluded.data, mark = excluded.mark', base.id, JSON.stringify(next), m); return { mark: m };
    },
    /** Takes a map away from everyone. Nothing is lost: a built-in one can be brought back, and a published one goes to the rejected maps, from where it can be accepted again. */
    remove(id: unknown) {
      if (typeof id === 'number') { const r = find(id); if (!r.now) throw new Refused('That map is not in the game.', 409); if (r.next) throw new Refused('A newer version is waiting. Decide about that one first.', 409); if (r.playing) few(); run(`UPDATE maps SET next = now, next_mark = now_mark, now = NULL, now_mark = NULL, official = 0, playing = 1, state = 'rejected', note = 'An admin deleted it.', at = ? WHERE id = ?`, Date.now(), r.id); return; }
      if (!builtIn.includes(id as string) || gone().includes(id as string)) throw new Refused('That map is gone.', 404); if (!off().includes(id as string)) few();
      run('INSERT INTO altered (map, gone) VALUES (?, 1) ON CONFLICT (map) DO UPDATE SET gone = 1', id as string); run('DELETE FROM switched_off WHERE map = ?', id as string);
    },
    /** Brings a deleted built-in map back as it was, or with `original` undoes everything admins changed about one. */
    restore(id: unknown, original: unknown) { if (!builtIn.includes(id as string) || altered().some((q) => q.map === id && q.gone === 2)) throw new Refused('That map is gone.', 404); if (original === true) run('UPDATE altered SET data = NULL, mark = NULL WHERE map = ?', id as string); else run('UPDATE altered SET gone = 0 WHERE map = ?', id as string); run('DELETE FROM altered WHERE data IS NULL AND gone = 0'); },
    /** Deletes a map for good that was deleted or rejected before. A built-in one is still part of the game's files, so it is only marked (2) and never shown again. */
    erase(id: unknown) {
      if (typeof id === 'number') { const r = find(id); if (r.state !== 'rejected') throw new Refused('Only deleted and rejected maps can be deleted for good.', 409); if (r.now) run(`UPDATE maps SET next = NULL, next_mark = NULL, state = 'accepted', note = '' WHERE id = ?`, r.id); else run('DELETE FROM maps WHERE id = ?', r.id); return; }
      if (!run('UPDATE altered SET gone = 2, data = NULL, mark = NULL WHERE map = ? AND gone = 1', String(id)).changes) throw new Refused('Only deleted and rejected maps can be deleted for good.', 409);
    },
    /** Part of wiping the game: official maps stay and go to the first account, all other published maps are deleted. */
    wipe(owner: string) {
      run('DELETE FROM maps WHERE official = 0 OR now IS NULL');
      for (const r of all('WHERE m.user <> ?', owner)) run('UPDATE maps SET user = ?, key = ? WHERE id = ?', owner, crypto.randomUUID(), r.id);
      run(`UPDATE maps SET next = NULL, next_mark = NULL, state = 'accepted', note = ''`);
      if (playing() < LEAST) { run('DELETE FROM switched_off'); run('UPDATE maps SET playing = 1'); }
      if (playing() < LEAST) throw new Refused(`Fewer than ${LEAST} maps would be left. Bring back a deleted map or make one official first.`, 409);
    },
    /** Puts maps in a new order, for everyone. Maps that are not in the list, like the ones that are switched off, keep their place. */
    arrange(ids: unknown) {
      if (!Array.isArray(ids)) throw new Refused('That is not an order.');
      const every = [...builtIn, ...all('WHERE m.now IS NOT NULL ORDER BY m.id').map((r) => `pub:${r.id}`)], was = order(), old = [...was.filter((m) => every.includes(m)), ...every.filter((m) => !was.includes(m))];
      const next = [...new Set(ids.map((i) => (typeof i === 'number' ? `pub:${i}` : i)))].filter((m) => old.includes(m)), moved = new Set(next), full = old.map((m) => (moved.has(m) ? next.shift()! : m));
      db.exec('BEGIN'); try { run('DELETE FROM map_order'); full.forEach((m, i) => run('INSERT INTO map_order VALUES (?, ?)', m, i)); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    /** Switches a built-in map (by name) or a published one (by number) on or off. */
    turn(id: unknown, on: unknown) {
      const r = typeof id === 'number' ? find(id) : null; if (!r && (!builtIn.includes(id as string) || gone().includes(id as string))) throw new Refused('That map is gone.', 404); if (r && !r.now) throw new Refused('Accept that map first.', 409);
      const was = r ? !!r.playing : !off().includes(id as string); if (was === !!on) return; if (!on) few();
      if (r) run('UPDATE maps SET playing = ? WHERE id = ?', +!!on, r.id); else run(on ? 'DELETE FROM switched_off WHERE map = ?' : 'INSERT INTO switched_off VALUES (?)', id as string);
    },
  };
}
