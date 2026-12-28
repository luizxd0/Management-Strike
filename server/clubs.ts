// The squads of all managers: money, players, matches against each other, and the market between them. Nothing here is taken from a browser without checking it.
import { randomBytes } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { gunzipSync, gzipSync } from 'node:zlib';
import * as C from '../src/engine/career.ts';
import { FIRST, ROOKIE_EVERY, SQUAD_MAX, SQUAD_MIN, START, pay, priceRange, swing, type Club, type ClubPlayer, type Listing, type Played, type Rival } from '../src/engine/club.ts';
import { BUILT } from '../src/engine/maps.ts';
import { player as shown, tenth, type Entry } from '../src/engine/ranking.ts';
import { same } from '../src/engine/share.ts';
import { ROLES, STATS, overall, rngFrom, type Player, type Role } from '../src/engine/types.ts';
import type { Shared } from '../src/engine/share.ts';
import { line, Refused, type Db } from './db.ts';
import type { Job, Outcome } from './referee.ts';

const seed = () => randomBytes(4).readInt32LE(), said = (kind: string, v: string) => `${kind === 'nick' ? 'the nickname' : 'the full name'} ${v}`;
/** Plays a match in a thread, and gives up on one that takes far too long. */
const inThread = (job: Job) => new Promise<Outcome>((ok, no) => { const w = new Worker(new URL('./referee.ts', import.meta.url), { workerData: job, resourceLimits: { maxOldGenerationSizeMb: 512 } }), end = setTimeout(() => { void w.terminate(); no(new Error('A match took too long.')); }, 30000); w.once('message', (m) => { clearTimeout(end); ok(m); void w.terminate(); }); w.once('error', (e) => { clearTimeout(end); no(e); }); w.once('exit', () => { clearTimeout(end); no(new Error('A match ended without a result.')); }); });

export function clubStore(db: Db, shared: () => Shared, play: (job: Job) => Promise<Outcome> = inThread, now = Date.now) {
  type Row = Record<string, any>; const get = (sql: string, ...v: any[]) => db.prepare(sql).get(...v) as Row | undefined, all = (sql: string, ...v: any[]) => db.prepare(sql).all(...v) as Row[], run = (sql: string, ...v: any[]) => db.prepare(sql).run(...v);
  const whole = <X>(f: () => X): X => { db.exec('BEGIN IMMEDIATE'); try { const x = f(); db.exec('COMMIT'); return x; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  /** What a map is called now, also after an admin took it out. */
  const mapName = (id: string): string => { const n = /^pub:(\d+)$/.exec(id)?.[1], r = n ? get(`SELECT json_extract(coalesce(now, next), '$.name') name FROM maps WHERE id = ?`, +n) : get(`SELECT json_extract(data, '$.name') name FROM altered WHERE map = ?`, id); return r?.name ?? BUILT.find((a) => a.id === id)?.name ?? 'Deleted map'; };
  const player = (r: Row): ClubPlayer => ({ id: r.id, nick: r.nick, name: r.name, country: r.country, role: r.role, stats: JSON.parse(r.stats), potential: r.potential, focus: r.focus, kills: r.kills, deaths: r.deaths, matches: r.matches, ...(r.face !== null && { face: r.face }), ...(r.price !== null && { price: r.price }) });
  const players = (club: number) => all('SELECT * FROM players WHERE club = ? ORDER BY place, id', club).map(player), mine = (user: string) => { const c = get('SELECT * FROM clubs WHERE user = ?', user); if (!c) throw new Refused('Create your squad first.'); return c; };
  const country = (l: Player[]) => { const n: Record<string, number> = {}; for (const p of l.slice(0, 5)) n[p.country] = (n[p.country] ?? 0) + 1; return Object.keys(n).find((k) => n[k] >= C.NATIONAL) ?? null; }, strength = (l: Player[]) => tenth(l.slice(0, 5).reduce((n, p) => n + overall(p), 0) / 5);
  const fresh = (c: Row) => !c.moved && !c.won && !c.lost && !get('SELECT 1 FROM matches WHERE a = ? OR b = ?', c.id, c.id);
  /** Closes the gaps in the order after someone left. */
  const close = (club: number) => all('SELECT id FROM players WHERE club = ? ORDER BY place, id', club).forEach((p, i) => run('UPDATE players SET place = ? WHERE id = ?', i, p.id));
  /** Clubs with a match being played. Their squads stand still until it is over. */
  const busy = new Set<number>(), still = (...ids: number[]) => { if (ids.some((i) => busy.has(i))) throw new Refused('A match is being played. Try again in a moment.', 409); };
  const names = (l: unknown, n: number, club = -1) => {
    const q = (Array.isArray(l) ? l : []).map((x): C.Rookie => ({ nick: line(x?.nick, 14), name: line(x?.name, 30), country: x?.country })); if (q.length !== n || q.some((x) => !x.nick || !x.name || !C.COUNTRIES.includes(x.country))) throw new Refused(n > 1 ? `Give all ${n} players a nickname, a full name and a country.` : 'Give the player a nickname, a full name and a country.');
    const every = q.flatMap((x) => [['nick', x.nick], ['name', x.name]]), twice = every.find(([k, v], i) => every.some(([o, w], j) => j < i && o === k && same(w) === same(v))); if (twice) throw new Refused(`Two of your players have ${said(twice[0], twice[1])}.`);
    const gone = every.filter(([k, v]) => get(`SELECT 1 FROM players WHERE ${k}_same = ? AND club <> ?`, same(v), club)); if (gone.length) throw new Refused(`Already taken: ${gone.map(([k, v]) => said(k, v)).join(', ')}. Pick something else.`, 409); return q;
  };
  const add = (club: number, place: number, who: C.Rookie, role: Role) => { const p = C.draw(rngFrom({ s: seed() }), C.ROOKIE_LEVEL, role, who, true); run('INSERT INTO players (club, place, nick, nick_same, name, name_same, country, role, focus, stats, potential) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', club, place, p.nick, same(p.nick), p.name, same(p.name), p.country, role, p.focus, JSON.stringify(p.stats), p.potential); };
  const view = (user: string): Club | null => {
    const c = get('SELECT * FROM clubs WHERE user = ?', user); if (!c) return null; const higher = Number(get('SELECT count(*) n FROM clubs c JOIN users u ON u.id = c.user WHERE u.blocked = 0 AND c.rating > ?', c.rating)!.n);
    const matches = all('SELECT m.*, f.name, f.tag, f.color, u.name manager FROM matches m JOIN clubs f ON f.id = CASE WHEN m.a = ? THEN m.b ELSE m.a END JOIN users u ON u.id = f.user WHERE (m.a = ? OR m.b = ?) AND m.id > ? ORDER BY m.id DESC LIMIT 20', c.id, c.id, c.id, c.cleared).map((m): Played => { const home = m.a === c.id; return { id: m.id, at: m.at, home, foe: { name: m.name, tag: m.tag, color: m.color, manager: m.manager }, map: m.map, mapName: mapName(m.map), score: home ? [m.score_a, m.score_b] : [m.score_b, m.score_a], change: home ? m.change : -m.change, money: home ? m.money_a : m.money_b }; });
    return { id: c.id, name: c.name, tag: c.tag, color: c.color, money: c.money, rating: c.rating, won: c.won, lost: c.lost, diff: c.diff, place: higher + 1, of: Number(get('SELECT count(*) n FROM clubs')!.n), practice: c.practice, know: JSON.parse(c.know), rookieAt: c.rookie_at, fresh: fresh(c), players: players(c.id), matches };
  };
  const others = () => all('SELECT c.*, u.name manager FROM clubs c JOIN users u ON u.id = c.user WHERE u.blocked = 0 ORDER BY c.rating DESC, c.id LIMIT 500');
  return {
    view,
    /** Players whose names are still free. */
    ideas: () => C.rookies(seed(), (k, v) => !!get(`SELECT 1 FROM players WHERE ${k}_same = ?`, same(v)), FIRST),
    /** A new squad. Until something has happened to it, a manager may start over. */
    create(user: string, q: any): Club {
      const old = get('SELECT * FROM clubs WHERE user = ?', user); if (old) { still(old.id); if (!fresh(old)) throw new Refused('Your squad has already played or traded, so you cannot start over.', 409); }
      const name = line(q.name, 22), tag = line(q.tag, 4).toUpperCase(); if (!name || !tag || !/^#[0-9a-f]{6}$/i.test(q.color)) throw new Refused('Give your squad a name, a tag and a colour.'); const list = names(q.players, FIRST, old?.id), r = rngFrom({ s: seed() });
      whole(() => {
        if (old) run('DELETE FROM clubs WHERE id = ?', old.id); const know = Object.fromEntries(['dust2', 'inferno', 'nuke', 'train'].map((m) => [m, Math.round(35 + r() * 30)])), { lastInsertRowid: id } = run('INSERT INTO clubs (user, name, tag, color, money, rating, know, rookie_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', user, name, tag, q.color, START.money, START.rating, JSON.stringify(know), now() + ROOKIE_EVERY);
        list.forEach((p, i) => add(Number(id), i, p, ROLES[i % 5]));
      }); return view(user)!;
    },
    orders(user: string, q: any) {
      const c = mine(user), ids = players(c.id).map((p) => p.id), l: any[] = Array.isArray(q.players) ? q.players : []; still(c.id);
      if (l.length !== ids.length || new Set(l.map((p) => p?.id)).size !== ids.length || l.some((p) => !ids.includes(p?.id))) throw new Refused('Your squad has changed. Look again.', 409); if (l.some((p) => !ROLES.includes(p.role) || !STATS.includes(p.focus))) throw new Refused('That is not possible.');
      whole(() => { l.forEach((p, i) => run('UPDATE players SET place = ?, role = ?, focus = ? WHERE id = ?', i, p.role, p.focus, p.id)); run('UPDATE clubs SET practice = ? WHERE id = ?', line(q.practice, 40), c.id); });
    },
    rivals(user: string): Rival[] { const c = mine(user); return others().filter((o) => o.id !== c.id).slice(0, 100).map((o) => { const l = players(o.id); return { id: o.id, name: o.name, tag: o.tag, color: o.color, country: country(l), manager: o.manager, rating: o.rating, strength: strength(l), won: o.won, lost: o.lost }; }); },
    /** Plays a match right away, with the squads and tactics both managers have saved. */
    async challenge(user: string, foe: unknown, ban: unknown): Promise<{ id: number; club: Club }> {
      const a = mine(user), b = others().find((o) => o.id === foe); if (!b) throw new Refused('That squad is gone.', 404); if (a.id === b.id) throw new Refused('You cannot play against yourself.'); still(a.id, b.id); if (busy.size > 5) throw new Refused('Many matches are being played. Try again in a moment.', 503);
      const team = (c: Row) => { const l = players(c.id); if (l.length < SQUAD_MIN) throw new Refused('Both squads need five players.'); return { name: c.name, tag: c.tag, color: c.color, country: country(l), know: JSON.parse(c.know), players: l.slice(0, 5).map(({ price: _, ...p }) => p), career: (get('SELECT data FROM careers WHERE user = ?', c.user)?.data as Uint8Array) ?? null }; };
      busy.add(a.id).add(b.id); let id = 0;
      try {
        const o = await play({ shared: shared(), teams: [team(a), team(b)], ban: line(ban, 40), seed: seed() }), won = o.score[0] > o.score[1], r = rngFrom({ s: seed() });
        whole(() => {
          const move = won ? swing(a.rating, b.rating) : -swing(b.rating, a.rating), diff = o.score[0] - o.score[1], paid = [a, b].map((c, i) => {
            const l = players(c.id), got = pay(c.rating, won === !i) - l.reduce((n, p) => n + C.wage(p), 0), know = JSON.parse(c.know);
            for (const p of l) { const s = o.players.find((x) => x.id === p.id); if (s) { p.kills += s.k; p.deaths += s.d; p.matches++; p.stats.nerve = Math.min(97, p.stats.nerve + 0.15); } C.learnFrom(r, p); run('UPDATE players SET stats = ?, kills = ?, deaths = ?, matches = ? WHERE id = ?', JSON.stringify(p.stats), p.kills, p.deaths, p.matches, p.id); }
            know[o.map] = Math.min(100, (know[o.map] ?? 35) + 2); if (c.practice) know[c.practice] = Math.min(100, (know[c.practice] ?? 35) + 1.5);
            run('UPDATE clubs SET money = money + ?, rating = rating + ?, won = won + ?, lost = lost + ?, diff = diff + ?, know = ? WHERE id = ?', got, i ? -move : move, +(won === !i), +(won === !!i), i ? -diff : diff, JSON.stringify(know), c.id); return got;
          });
          id = Number(run('INSERT INTO matches (a, b, at, map, score_a, score_b, change, money_a, money_b, replay) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', a.id, b.id, now(), o.map, ...o.score, move, ...paid, gzipSync(JSON.stringify(o.replay))).lastInsertRowid);
        });
      } finally { busy.delete(a.id); busy.delete(b.id); } return { id, club: view(user)! };
    },
    /** Refuses while a match is being played. */
    quiet() { still(...busy); },
    /** Empties your list of matches. The other managers keep theirs, and ratings, money and records stay. A match that is in nobody's list any more is deleted. */
    clear(user: string): Club {
      const { id } = mine(user); whole(() => {
        run('UPDATE clubs SET cleared = coalesce((SELECT max(id) FROM matches WHERE a = ? OR b = ?), cleared) WHERE id = ?', id, id, id);
        run('DELETE FROM matches WHERE (a = ? OR b = ?) AND id <= (SELECT cleared FROM clubs WHERE id = a) AND id <= (SELECT cleared FROM clubs WHERE id = b)', id, id);
      }); return view(user)!;
    },
    /** What a browser needs to show a match again. Only the two managers can see it. */
    match(user: string, id: unknown) { const c = mine(user), m = get('SELECT * FROM matches WHERE id = ?', Number(id) || 0); if (!m || (m.a !== c.id && m.b !== c.id)) throw new Refused('That match is gone.', 404); return { home: m.a === c.id, replay: JSON.parse(gunzipSync(m.replay).toString('utf8')) }; },

    /** Players that other managers put up for sale. */
    market(user: string): Listing[] { const c = mine(user); return all('SELECT p.*, c.name c_name, c.tag, c.color, u.name manager FROM players p JOIN clubs c ON c.id = p.club JOIN users u ON u.id = c.user WHERE p.price IS NOT NULL AND p.club <> ? AND u.blocked = 0 ORDER BY p.id DESC LIMIT 500', c.id).map((r) => ({ player: player(r), club: { name: r.c_name, tag: r.tag, color: r.color, manager: r.manager } })); },
    /** Puts a player up for sale, or takes them off again without a price. */
    offer(user: string, id: unknown, price: unknown): Club {
      const c = mine(user), l = players(c.id), p = l.find((x) => x.id === id); if (!p) throw new Refused('That player is not in your squad.', 404); if (price === null) { run('UPDATE players SET price = NULL WHERE id = ?', p.id); return view(user)!; }
      if (l.length <= SQUAD_MIN) throw new Refused('You need a sixth player before you can sell one.'); const [low, high] = priceRange(C.value(p)); if (!Number.isInteger(price) || (price as number) < low || (price as number) > high) throw new Refused(`Ask between ${low.toLocaleString('en')} and ${high.toLocaleString('en')} for ${p.nick}.`); run('UPDATE players SET price = ? WHERE id = ?', price as number, p.id); return view(user)!;
    },
    /** `price` is what the buyer saw, so nobody pays more than they agreed to. */
    buy(user: string, id: unknown, price: unknown): Club {
      const c = mine(user), r = get('SELECT p.*, c.user owner, u.blocked FROM players p JOIN clubs c ON c.id = p.club JOIN users u ON u.id = c.user WHERE p.id = ? AND p.price IS NOT NULL', Number(id) || 0); if (!r || r.blocked) throw new Refused('That player is not for sale any more.', 409); if (r.club === c.id) throw new Refused('That player is already yours.'); still(c.id, r.club);
      if (r.price !== price) throw new Refused('The price has changed. Look again.', 409); const own = players(c.id).length; if (own >= SQUAD_MAX) throw new Refused(`Your squad is full. ${SQUAD_MAX} players is the most.`); if (c.money < r.price) throw new Refused('You cannot afford that.'); if (players(r.club).length <= SQUAD_MIN) throw new Refused('Their squad cannot miss anyone right now.', 409);
      whole(() => { run('UPDATE clubs SET money = money - ?, moved = 1 WHERE id = ?', r.price, c.id); run('UPDATE clubs SET money = money + ?, moved = 1 WHERE id = ?', r.price, r.club); run('UPDATE players SET club = ?, place = ?, price = NULL WHERE id = ?', c.id, own, r.id); close(r.club); if (players(r.club).length <= SQUAD_MIN) run('UPDATE players SET price = NULL WHERE club = ?', r.club); }); return view(user)!;
    },
    /** Lets a player go for nothing. They leave the game, and their names are free again. */
    release(user: string, id: unknown): Club { const c = mine(user), l = players(c.id); still(c.id); if (!l.some((p) => p.id === id)) throw new Refused('That player is not in your squad.', 404); if (l.length <= SQUAD_MIN) throw new Refused('You need at least five players.'); whole(() => { run('DELETE FROM players WHERE id = ?', Number(id)); run('UPDATE clubs SET moved = 1 WHERE id = ?', c.id); close(c.id); if (l.length - 1 <= SQUAD_MIN) run('UPDATE players SET price = NULL WHERE club = ?', c.id); }); return view(user)!; },
    /** Brings in one new player, once in a while. */
    rookie(user: string, q: any): Club {
      const c = mine(user), n = players(c.id).length; still(c.id); if (c.rookie_at > now()) throw new Refused('You brought in a new player not long ago.', 429); if (n >= SQUAD_MAX) throw new Refused(`Your squad is full. ${SQUAD_MAX} players is the most.`); if (!ROLES.includes(q.role)) throw new Refused('Pick a role.');
      const [p] = names([q], 1); whole(() => { add(c.id, n, p, q.role); run('UPDATE clubs SET rookie_at = ? WHERE id = ?', now() + ROOKIE_EVERY, c.id); }); return view(user)!;
    },
    ranking: (): Entry[] => others().map((c) => { const l = players(c.id); return { by: c.manager, team: { id: c.id, name: c.name, tag: c.tag, color: c.color, country: country(l), tier: 0, season: 0, won: c.won, lost: c.lost, diff: c.diff, titles: 0, cups: 0, strength: strength(l), rating: c.rating }, players: l.map(shown) }; }),
  };
}
