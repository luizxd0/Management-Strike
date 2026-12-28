// Maps that players publish, kept in one file. An admin accepts or rejects each of them, and switches maps on and off.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { ARENAS, isArenaDef, problems, type ArenaDef } from '../src/engine/maps.ts';
import { bare, mark, type Entry, type Sent, type Shared } from '../src/engine/share.ts';

interface Version { mark: string; map: ReturnType<typeof bare> }
/** `key` is only known to the browser that made the map. `now` is the version in matches, `next` the one to decide on. */
interface Row { id: number; key: string; by: string; at: number; state: Sent['state']; note: string; on: boolean; now?: Version; next?: Version }
interface Data { last: number; off: string[]; rows: Row[] }
const MOST = 1000, WAITING = 200, LEAST = 3, HOUR = 3600e3, KEY = /^[0-9a-f-]{36}$/;
/** Something the player or admin should read. */
export class Refused extends Error { code: number; constructor(text: string, code = 400) { super(text); this.code = code; } }
const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, max) : '');

export function mapStore(dir: string) {
  mkdirSync(dir, { recursive: true }); const file = join(dir, 'maps.json'), builtIn = ARENAS.filter((a) => !a.custom).map((a) => a.id);
  const data: Data = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { last: 0, off: [], rows: [] };
  // Written next to the old file and then swapped, so a crash never leaves half a file.
  const save = () => { writeFileSync(`${file}.new`, JSON.stringify(data)); renameSync(`${file}.new`, file); };
  const find = (id: unknown) => { const r = data.rows.find((r) => r.id === id); if (!r) throw new Refused('That map is gone.', 404); return r; };
  const playing = () => builtIn.filter((id) => !data.off.includes(id)).length + data.rows.filter((r) => r.now && r.on).length;
  const sent = (r: Row): Sent => ({ key: r.key, id: r.id, state: r.state, note: r.note, on: r.on, ...(r.now && { mark: r.now.mark }), ...(r.next && { sent: r.next.mark }) });
  return {
    shared: (): Shared => ({ off: data.off, maps: data.rows.filter((r) => r.now && r.on).map((r) => ({ ...r.now!.map, id: `pub:${r.id}`, by: r.by, mark: r.now!.mark })) }),
    mine: (keys: unknown): Sent[] => { const k = new Set(Array.isArray(keys) ? keys.slice(0, 200) : []); return data.rows.filter((r) => k.has(r.key)).map(sent); },
    publish(q: { key?: unknown; by?: unknown; map?: unknown }): Sent {
      const { key } = q, raw = { ...(q.map as ArenaDef), id: 'map:0' }; if (typeof key !== 'string' || !KEY.test(key)) throw new Refused('That map cannot be published.');
      if (!isArenaDef(raw)) throw new Refused('That is not a map.'); const map = bare({ ...raw, name: line(raw.name, 24) || 'New map', about: line(raw.about, 90) }), bad = problems({ ...map, id: 'map:0' })[0]; if (bad) throw new Refused(`The map is not ready: ${bad}`);
      const v: Version = { mark: mark({ ...map, id: '' }), map }, by = line(q.by, 22) || 'Unknown team'; let r = data.rows.find((r) => r.key === key);
      if (data.rows.some((o) => o !== r && o.now?.mark === v.mark)) throw new Refused('That map is already in the game.');
      if (!r) {
        if (data.rows.filter((r) => r.state === 'waiting').length >= WAITING) throw new Refused('Too many maps are waiting for an admin. Try again later.', 429);
        if (data.rows.length >= MOST) { const old = data.rows.findIndex((r) => r.state === 'rejected' && !r.now); if (old < 0) throw new Refused('The list of maps is full.', 429); data.rows.splice(old, 1); }
        data.rows.push((r = { id: ++data.last, key, by, at: 0, state: 'waiting', note: '', on: true }));
      }
      if (r.now?.mark === v.mark) { delete r.next; r.state = 'accepted'; } else { r.next = v; r.state = 'waiting'; }
      r.by = by; r.at = Date.now(); r.note = ''; save(); return sent(r);
    },
    /** The player takes back a version nobody decided on yet. */
    withdraw(key: unknown) { const r = data.rows.find((r) => r.key === key); if (r?.state !== 'waiting') throw new Refused('An admin has already decided about that map.', 409); delete r.next; r.state = 'accepted'; if (!r.now) data.rows.splice(data.rows.indexOf(r), 1); save(); },
    all: (): { off: string[]; rows: Entry[] } => ({ off: data.off, rows: data.rows.map((r) => ({ id: r.id, by: r.by, at: r.at, state: r.state, note: r.note, on: r.on, ...(r.now && { now: { ...r.now.map, id: `pub:${r.id}` } }), ...(r.next && { next: { ...r.next.map, id: `next:${r.id}` } }) })) }),
    decide(id: unknown, accept: unknown, note: unknown) {
      const r = find(id); if (!r.next) throw new Refused('There is nothing to decide about that map any more.', 409);
      if (accept) { r.now = r.next; delete r.next; r.state = 'accepted'; r.note = ''; r.on = true; } else { r.state = 'rejected'; r.note = line(note, 200); }
      save();
    },
    /** Switches a built-in map (by name) or a published one (by number) on or off. */
    turn(id: unknown, on: unknown) {
      const r = typeof id === 'number' ? find(id) : null; if (!r && !builtIn.includes(id as string)) throw new Refused('That map is gone.', 404); if (r && !r.now) throw new Refused('Accept that map first.', 409);
      const was = r ? r.on : !data.off.includes(id as string); if (was === !!on) return; if (!on && playing() <= LEAST) throw new Refused(`At least ${LEAST} maps have to stay on, because each team bans one.`, 409);
      if (r) r.on = !!on; else data.off = on ? data.off.filter((o) => o !== id) : [...data.off, id as string]; save();
    },
  };
}

/** Answers everything under /api/. The admin password is in a file, so it can be read and changed without the game. */
export function mapApi(dir: string) {
  const store = mapStore(dir), secret = join(dir, 'admin-password.txt'), tokens = new Map<string, number>(); let wrong: number[] = [];
  if (!existsSync(secret)) writeFileSync(secret, `${randomBytes(9).toString('base64url')}\n`, { mode: 0o600 });
  const same = (a: string, b: string) => { const x = createHash('sha256').update(a).digest(), y = createHash('sha256').update(b).digest(); return timingSafeEqual(x, y); };
  const login = (password: unknown) => {
    const now = Date.now(); wrong = wrong.filter((t) => now - t < 60e3); if (wrong.length >= 5) throw new Refused('Too many wrong passwords. Wait a minute.', 429);
    const real = readFileSync(secret, 'utf8').trim(); if (typeof password !== 'string' || !real || !same(password.trim(), real)) { wrong.push(now); throw new Refused('That password is wrong.', 401); }
    for (const [t, end] of tokens) if (end < now) tokens.delete(t); const token = randomBytes(24).toString('base64url'); tokens.set(token, now + 12 * HOUR); return { token };
  };
  const body = async (req: IncomingMessage) => {
    // Other websites cannot send JSON here without asking first, and they never get a yes.
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new Refused('Send JSON.', 415);
    const parts: Buffer[] = []; let n = 0; for await (const c of req) { n += c.length; if (n > 400e3) throw new Refused('That map is too big.', 413); parts.push(c); }
    try { const v = JSON.parse(Buffer.concat(parts).toString('utf8')); if (v && typeof v === 'object') return v; } catch { /* told below */ } throw new Refused('Send JSON.');
  };
  const answer = async (req: IncomingMessage, path: string): Promise<unknown> => {
    if (req.method === 'GET' && path === '/api/maps') return store.shared();
    if (req.method !== 'POST') throw new Refused('Not found', 404); const q = await body(req);
    if (path === '/api/maps/mine') return store.mine(q.keys); if (path === '/api/maps/publish') return store.publish(q); if (path === '/api/maps/withdraw') return store.withdraw(q.key);
    if (path === '/api/admin/login') return login(q.password);
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? ''; if (path.startsWith('/api/admin/') && !((tokens.get(token) ?? 0) > Date.now())) throw new Refused('Sign in first.', 401);
    if (path === '/api/admin/logout') return void tokens.delete(token); if (path === '/api/admin/decide') store.decide(q.id, q.accept, q.note); else if (path === '/api/admin/turn') store.turn(q.id, q.on); else if (path !== '/api/admin/maps') throw new Refused('Not found', 404);
    return store.all();
  };
  return async (req: IncomingMessage, res: ServerResponse) => {
    let code = 200, out: unknown; try { out = (await answer(req, new URL(req.url!, 'http://x').pathname)) ?? {}; } catch (e) { code = e instanceof Refused ? e.code : 500; if (code === 500) console.error(e); out = { error: e instanceof Refused ? e.message : 'The game server had a problem.' }; }
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(code === 413 && { connection: 'close' }) }).end(JSON.stringify(out));
  };
}
