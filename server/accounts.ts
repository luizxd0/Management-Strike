// Accounts, sign-ins and careers. The first account is the owner: an admin nobody can demote or block.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { same } from '../src/engine/share.ts';
import { line, Refused, type Db } from './db.ts';

export interface User { id: string; name: string; admin: boolean; lang: Lang }
export type Lang = 'en' | 'pt';
const isLang = (v: unknown): v is Lang => v === 'en' || v === 'pt';
export interface Player { id: string; name: string; role: 'player' | 'admin' | 'owner'; blocked: boolean; made: number; seen: number; team: string; maps: number }
const DAY = 86400e3, STAY = 30 * DAY, WEAK = new Set(['password', 'password1', '123456', '1234567', '12345678', '123456789', '1234567890', '012345', '654321', '123123', '121212', '112233', '123321', 'abc123', 'qwerty', 'qwertyui', 'qwerty123', 'iloveyou', 'senha123', 'counterstrike']);
const sha = (s: string) => createHash('sha256').update(s).digest('hex'), random = (n: number) => randomBytes(n).toString('base64url');
// Passwords are never kept, only a slow one-way hash with its own salt.
const COST = 15, SIZE = 8, TIMES = 3;
const derive = (word: string, salt: Buffer, [n, r, p]: number[]) => new Promise<Buffer>((ok, no) => scrypt(word.normalize('NFKC'), salt, 32, { N: 2 ** n, r, p, maxmem: 64 * 2 ** 20 }, (e, k) => (e ? no(e) : ok(k))));
async function hashed(word: string) { const salt = randomBytes(16); return ['scrypt', COST, SIZE, TIMES, salt.toString('base64'), (await derive(word, salt, [COST, SIZE, TIMES])).toString('base64')].join('$'); }
async function fits(word: string, kept: string) { const [, n, r, p, salt, key] = kept.split('$'); return timingSafeEqual(await derive(word, Buffer.from(salt, 'base64'), [+n, +r, +p]), Buffer.from(key, 'base64')); }
const NOBODY = await hashed(random(12));

export function accountStore(db: Db) {
  const get = (sql: string, ...v: (string | number)[]) => db.prepare(sql).get(...v) as Record<string, any> | undefined, run = (sql: string, ...v: (string | number | Buffer)[]) => db.prepare(sql).run(...v);
  const user = (r: Record<string, any>): User => ({ id: r.id, name: r.name, admin: r.role !== 'player', lang: isLang(r.lang) ? r.lang : 'en' });
  const good = (word: unknown, name: string) => {
    if (typeof word !== 'string' || word.length < 6) throw new Refused('Use a password of at least 6 characters.'); if (word.length > 200) throw new Refused('That password is too long.');
    if (WEAK.has(word.toLowerCase()) || /^(.)\1*$/u.test(word) || same(word) === same(name)) throw new Refused('That password is too easy to guess.'); return word;
  };
  const enter = (id: string) => { const token = random(32), now = Date.now(); run('DELETE FROM sessions WHERE until < ?', now); run('INSERT INTO sessions VALUES (?, ?, ?)', sha(token), id, now + STAY); run('UPDATE users SET seen = ? WHERE id = ?', now, id); return token; };
  const byId = (id: unknown) => { const r = typeof id === 'string' ? get('SELECT * FROM users WHERE id = ?', id) : undefined; if (!r) throw new Refused('That player is gone.', 404); return r; };
  return {
    empty: () => !get('SELECT 1 FROM users LIMIT 1'),
    async register(name: unknown, word: unknown, lang?: unknown) {
      const n = typeof name === 'string' ? name.normalize('NFC').trim() : ''; if (!/^[\p{Script=Latin}\p{M}\d_.-]{3,20}$/u.test(n) || same(n).length < 3) throw new Refused('A player name has 3 to 20 letters, digits, dots, dashes or underscores.');
      const taken = () => { if (get('SELECT 1 FROM users WHERE same = ?', same(n))) throw new Refused('That name is taken.', 409); };
      good(word, n); taken(); const pass = await hashed(word as string); taken(); const id = random(9), now = Date.now();
      run('INSERT INTO users (id, name, same, pass, role, made, seen, lang) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, n, same(n), pass, this.empty() ? 'owner' : 'player', now, now, isLang(lang) ? lang : 'en'); return { user: user(byId(id)), token: enter(id) };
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
    /** The language this player reads the game in, on every device. */
    speak(id: string, lang: unknown) { if (!isLang(lang)) throw new Refused('That is not possible.'); run('UPDATE users SET lang = ? WHERE id = ?', lang, id); },
    logout: (token: string) => void run('DELETE FROM sessions WHERE hash = ?', sha(token)),
    /** Changing a password signs you out everywhere else. */
    async change(id: string, old: unknown, word: unknown, token: string) {
      const r = byId(id); if (!(await fits(typeof old === 'string' ? old.slice(0, 200) : '', r.pass))) return false; const pass = await hashed(good(word, r.name));
      run('UPDATE users SET pass = ? WHERE id = ?', pass, id); run('DELETE FROM sessions WHERE user = ? AND hash <> ?', id, sha(token)); return true;
    },

    career(id: string) { const r = get('SELECT * FROM careers WHERE user = ?', id); return r ? { rev: r.rev as number, mark: r.mark as string, at: r.at as number, career: gunzipSync(r.data).toString('utf8') } : { rev: 0, mark: '', at: 0, career: null }; },
    /** Saves a career that was packed with gzip. `rev` is the version it was made from: when the account has moved on since, nothing is overwritten. `mark` tells who wrote it, so a browser knows its own work again. */
    keep(id: string, rev: number, mark: string, data: Buffer) {
      let c: any;
      try { c = JSON.parse(gunzipSync(data, { maxOutputLength: 8e6 }).toString('utf8')); } catch (e) { throw (e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE' ? new Refused('That career is too big.', 413) : new Refused('That is not a career.'); }
      if (c?.v === 1) throw new Refused('Everyone has started afresh. Reload the page to create your new squad.');
      if (c?.v !== 2 || !Array.isArray(c.teams) || typeof c.teams[c.me]?.name !== 'string') throw new Refused('That is not a career.');
      if ((get('SELECT rev FROM careers WHERE user = ?', id)?.rev ?? 0) !== rev) throw new Refused('This career was changed somewhere else.', 409);
      run('INSERT INTO careers (user, rev, mark, team, at, data) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (user) DO UPDATE SET rev = excluded.rev, mark = excluded.mark, team = excluded.team, at = excluded.at, data = excluded.data', id, rev + 1, mark, line(c.teams[c.me].name, 22), Date.now(), data); return { rev: rev + 1 };
    },

    players(find: unknown, from: unknown): { players: Player[]; total: number } {
      const q = `%${same(line(find, 30)).replace(/[\\%_]/g, '\\$&')}%`, rows = db.prepare(`SELECT u.id, u.name, u.role, u.blocked, u.made, u.seen, coalesce(c.name, '') team, (SELECT count(*) FROM maps m WHERE m.user = u.id) maps FROM users u LEFT JOIN clubs c ON c.user = u.id WHERE u.same LIKE ? ESCAPE '\\' ORDER BY u.made LIMIT 50 OFFSET ?`).all(q, Math.max(0, Math.floor(Number(from)) || 0));
      return { players: rows.map((r) => ({ ...r, blocked: !!r.blocked })) as unknown as Player[], total: Number(get(`SELECT count(*) n FROM users WHERE same LIKE ? ESCAPE '\\'`, q)!.n) };
    },
    /** Whether this is the first account and the password is right, which wiping the game asks for. */
    async owns(id: string, word: unknown) { const r = byId(id); if (r.role !== 'owner') throw new Refused('Only the first account can wipe the game.', 403); return fits(typeof word === 'string' ? word.slice(0, 200) : '', r.pass); },
    /** Part of wiping the game: every other account goes, with its squad, matches and career. The first account stays, without a squad. */
    wipe(owner: string) { run('DELETE FROM users WHERE id <> ?', owner); run('DELETE FROM clubs WHERE user = ?', owner); run('DELETE FROM careers WHERE user = ?', owner); },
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
