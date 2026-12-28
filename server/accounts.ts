// Accounts, sign-ins and careers. The first account is the owner: an admin nobody can demote or block.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { entry, type Entry } from '../src/engine/ranking.ts';
import { line, Refused, type Db } from './db.ts';

export interface User { id: string; name: string; admin: boolean }
export interface Player { id: string; name: string; role: 'player' | 'admin' | 'owner'; blocked: boolean; made: number; seen: number; team: string; maps: number }
const DAY = 86400e3, STAY = 30 * DAY, WEAK = new Set(['password', 'password1', '123456', '1234567', '12345678', '123456789', '1234567890', '012345', '654321', '123123', '121212', '112233', '123321', 'abc123', 'qwerty', 'qwertyui', 'qwerty123', 'iloveyou', 'senha123', 'counterstrike']);
const sha = (s: string) => createHash('sha256').update(s).digest('hex'), random = (n: number) => randomBytes(n).toString('base64url');
/** The same name written another way: "José", "jose" and "JOSE" are one player. */
const same = (name: string) => name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

// Passwords are never kept, only a slow one-way hash with its own salt.
const COST = 15, SIZE = 8, TIMES = 3;
const derive = (word: string, salt: Buffer, [n, r, p]: number[]) => new Promise<Buffer>((ok, no) => scrypt(word.normalize('NFKC'), salt, 32, { N: 2 ** n, r, p, maxmem: 64 * 2 ** 20 }, (e, k) => (e ? no(e) : ok(k))));
async function hashed(word: string) { const salt = randomBytes(16); return ['scrypt', COST, SIZE, TIMES, salt.toString('base64'), (await derive(word, salt, [COST, SIZE, TIMES])).toString('base64')].join('$'); }
async function fits(word: string, kept: string) { const [, n, r, p, salt, key] = kept.split('$'); return timingSafeEqual(await derive(word, Buffer.from(salt, 'base64'), [+n, +r, +p]), Buffer.from(key, 'base64')); }
const NOBODY = await hashed(random(12));

/** What the ranking shows of a career. It comes from someone's browser and goes to everyone, so every value is checked. */
function ranked(c: any): Entry {
  const { team: t, players } = entry(c, c.teams[c.me]), n = (v: number) => { if (!Number.isFinite(v)) throw 0; return Math.max(-1e9, Math.min(1e9, v)); }, code = (v: unknown) => (typeof v === 'string' && /^[A-Z]{3}$/.test(v) ? v : ''); if (!/^#[0-9a-f]{6}$/i.test(t.color) || !players.length || players.length > 8) throw 0;
  return { team: { id: n(t.id), name: line(t.name, 22), tag: line(t.tag, 4), color: t.color, country: code(t.country) || null, tier: n(t.tier), season: n(t.season), won: n(t.won), lost: n(t.lost), diff: n(t.diff), titles: n(t.titles), cups: n(t.cups), strength: n(t.strength), fans: n(t.fans) },
    players: players.map((p) => ({ id: n(p.id), nick: line(p.nick, 14), name: line(p.name, 30), country: code(p.country), age: n(p.age), role: line(p.role, 12), overall: n(p.overall), matches: n(p.matches), kills: n(p.kills), deaths: n(p.deaths) })) };
}

export function accountStore(db: Db) {
  const get = (sql: string, ...v: (string | number)[]) => db.prepare(sql).get(...v) as Record<string, any> | undefined, run = (sql: string, ...v: (string | number | Buffer)[]) => db.prepare(sql).run(...v);
  const user = (r: Record<string, any>): User => ({ id: r.id, name: r.name, admin: r.role !== 'player' });
  const good = (word: unknown, name: string) => {
    if (typeof word !== 'string' || word.length < 6) throw new Refused('Use a password of at least 6 characters.'); if (word.length > 200) throw new Refused('That password is too long.');
    if (WEAK.has(word.toLowerCase()) || /^(.)\1*$/u.test(word) || same(word) === same(name)) throw new Refused('That password is too easy to guess.'); return word;
  };
  const enter = (id: string) => { const token = random(32), now = Date.now(); run('DELETE FROM sessions WHERE until < ?', now); run('INSERT INTO sessions VALUES (?, ?, ?)', sha(token), id, now + STAY); run('UPDATE users SET seen = ? WHERE id = ?', now, id); return token; };
  const byId = (id: unknown) => { const r = typeof id === 'string' ? get('SELECT * FROM users WHERE id = ?', id) : undefined; if (!r) throw new Refused('That player is gone.', 404); return r; };
  return {
    empty: () => !get('SELECT 1 FROM users LIMIT 1'),
    async register(name: unknown, word: unknown) {
      const n = typeof name === 'string' ? name.normalize('NFC').trim() : ''; if (!/^[\p{Script=Latin}\p{M}\d_.-]{3,20}$/u.test(n) || same(n).length < 3) throw new Refused('A player name has 3 to 20 letters, digits, dots, dashes or underscores.');
      const taken = () => { if (get('SELECT 1 FROM users WHERE same = ?', same(n))) throw new Refused('That name is taken.', 409); };
      good(word, n); taken(); const pass = await hashed(word as string); taken(); const id = random(9), now = Date.now();
      run('INSERT INTO users (id, name, same, pass, role, made, seen) VALUES (?, ?, ?, ?, ?, ?, ?)', id, n, same(n), pass, this.empty() ? 'owner' : 'player', now, now); return { user: user(byId(id)), token: enter(id) };
    },
    /** Gives nothing when the name or password is wrong, and does not say which. */
    async login(name: unknown, word: unknown) {
      const r = typeof name === 'string' ? get('SELECT * FROM users WHERE same = ?', same(name.trim())) : undefined, ok = await fits(typeof word === 'string' ? word.slice(0, 200) : '', r?.pass ?? NOBODY);
      if (!r || !ok) return null; if (r.blocked) throw new Refused('This account is blocked.', 403); return { user: user(r), token: enter(r.id) };
    },
    who(token: string): User | null {
      const now = Date.now(), r = token ? get('SELECT u.*, s.until FROM sessions s JOIN users u ON u.id = s.user WHERE s.hash = ? AND s.until > ? AND u.blocked = 0', sha(token), now) : undefined; if (!r) return null;
      if (now - r.seen > DAY / 24) { run('UPDATE users SET seen = ? WHERE id = ?', now, r.id); run('UPDATE sessions SET until = ? WHERE hash = ?', now + STAY, sha(token)); } return user(r);
    },
    logout: (token: string) => void run('DELETE FROM sessions WHERE hash = ?', sha(token)),
    /** Changing a password signs you out everywhere else. */
    async change(id: string, old: unknown, word: unknown, token: string) {
      const r = byId(id); if (!(await fits(typeof old === 'string' ? old.slice(0, 200) : '', r.pass))) return false; const pass = await hashed(good(word, r.name));
      run('UPDATE users SET pass = ? WHERE id = ?', pass, id); run('DELETE FROM sessions WHERE user = ? AND hash <> ?', id, sha(token)); return true;
    },

    career(id: string) { const r = get('SELECT * FROM careers WHERE user = ?', id); return r ? { rev: r.rev as number, mark: r.mark as string, at: r.at as number, career: gunzipSync(r.data).toString('utf8') } : { rev: 0, mark: '', at: 0, career: null }; },
    /** Saves a career that was packed with gzip. `rev` is the version it was made from: when the account has moved on since, nothing is overwritten. `mark` tells who wrote it, so a browser knows its own work again. */
    keep(id: string, rev: number, mark: string, data: Buffer) {
      let c: any, row: Entry;
      try { c = JSON.parse(gunzipSync(data, { maxOutputLength: 8e6 }).toString('utf8')); } catch (e) { throw (e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE' ? new Refused('That career is too big.', 413) : new Refused('That is not a career.'); }
      if (c?.v === 1) throw new Refused('Everyone has started afresh. Reload the page to create your new squad.');
      try { if (c.v !== 2) throw 0; row = ranked(c); } catch { throw new Refused('That is not a career.'); }
      if ((get('SELECT rev FROM careers WHERE user = ?', id)?.rev ?? 0) !== rev) throw new Refused('This career was changed somewhere else.', 409);
      run('INSERT INTO careers (user, rev, mark, team, at, data, ranked) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user) DO UPDATE SET rev = excluded.rev, mark = excluded.mark, team = excluded.team, at = excluded.at, data = excluded.data, ranked = excluded.ranked', id, rev + 1, mark, row.team.name, Date.now(), data, JSON.stringify(row)); return { rev: rev + 1 };
    },

    /** The squads of everyone who plays, for the ranking: up to 500, those who played last first. */
    ranking: (): Entry[] => db.prepare('SELECT u.name, c.ranked FROM careers c JOIN users u ON u.id = c.user WHERE c.ranked IS NOT NULL AND u.blocked = 0 ORDER BY c.at DESC LIMIT 500').all().map((r) => ({ ...JSON.parse(r.ranked as string), by: r.name })),
    players(find: unknown, from: unknown): { players: Player[]; total: number } {
      const q = `%${same(line(find, 30)).replace(/[\\%_]/g, '\\$&')}%`, rows = db.prepare(`SELECT u.id, u.name, u.role, u.blocked, u.made, u.seen, coalesce(c.team, '') team, (SELECT count(*) FROM maps m WHERE m.user = u.id) maps FROM users u LEFT JOIN careers c ON c.user = u.id WHERE u.same LIKE ? ESCAPE '\\' ORDER BY u.made LIMIT 50 OFFSET ?`).all(q, Math.max(0, Math.floor(Number(from)) || 0));
      return { players: rows.map((r) => ({ ...r, blocked: !!r.blocked })) as unknown as Player[], total: Number(get(`SELECT count(*) n FROM users WHERE same LIKE ? ESCAPE '\\'`, q)!.n) };
    },
    /** Makes someone an admin, or blocks them. The first account stays as it is, and nobody changes themselves. */
    set(by: User, id: unknown, q: { admin?: unknown; blocked?: unknown }) {
      const r = byId(id); if (r.role === 'owner') throw new Refused('This account cannot be changed here.', 403); if (r.id === by.id) throw new Refused('Ask another admin to change your own account.', 403);
      if (typeof q.admin === 'boolean') run('UPDATE users SET role = ? WHERE id = ?', q.admin ? 'admin' : 'player', r.id); if (typeof q.blocked === 'boolean') { run('UPDATE users SET blocked = ? WHERE id = ?', +q.blocked, r.id); if (q.blocked) run('DELETE FROM sessions WHERE user = ?', r.id); }
    },
    /** A new password for someone who forgot theirs. It is shown once, and they can change it. */
    async renew(id: unknown, by?: User) {
      const r = byId(id); if (by && (r.role === 'owner' || r.id === by.id)) throw new Refused('Change that password under Settings.', 403); const word = random(9), pass = await hashed(word);
      run('UPDATE users SET pass = ? WHERE id = ?', pass, r.id); run('DELETE FROM sessions WHERE user = ?', r.id); return { name: r.name as string, password: word };
    },
    named: (name: string) => get('SELECT id FROM users WHERE same = ?', same(name))?.id as string | undefined,
  };
}
