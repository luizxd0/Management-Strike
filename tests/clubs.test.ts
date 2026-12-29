import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { accountStore } from '../server/accounts.ts';
import { clubStore } from '../server/clubs.ts';
import { openDb, type Db } from '../server/db.ts';
import { mapStore } from '../server/maps.ts';
import { rev } from '../server/rev.ts';
import { referee, tidy, type Entrant, type Job, type Outcome } from '../server/referee.ts';
import { AUTO } from '../src/engine/auto.ts';
import * as C from '../src/engine/career.ts';
import { FIRST, ROOKIE_EVERY, START, chance, pay, priceRange, swing } from '../src/engine/club.ts';
import * as X from '../src/engine/exact.ts';
import { BUILT } from '../src/engine/maps.ts';
import { oneFloor } from '../src/engine/starters.ts';
import { bare, mark } from '../src/engine/share.ts';
import { ROLES, overall, rngFrom } from '../src/engine/types.ts';
import { again, digest, flip } from '../src/engine/versus.ts';

const dirs: string[] = [], open: Db[] = [], PASS = 'a long password', none = { off: [], maps: [] }, pack = (v: unknown) => gzipSync(JSON.stringify(v)); after(() => { for (const d of open) try { d.close(); } catch { /* closed */ } for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const dir = () => { const d = mkdtempSync(join(tmpdir(), 'clubs-')); dirs.push(d); return d; };
/** Some managers with squads. Matches end 13-7 for whoever `wins` says, and time only moves when told to. */
async function town(...names: string[]) {
  const db = openDb(dir()); open.push(db); const people = accountStore(db), ids: string[] = [], t = { now: 1e12, wins: 0 as 0 | 1, jobs: [] as Job[] }; for (const n of names) ids.push((await people.register(n, PASS)).user.id);
  const clubs = clubStore(db, () => none, async (j): Promise<Outcome> => { t.jobs.push(j); await null; return { map: 'dust2', score: t.wins ? [7, 13] : [13, 7], players: j.teams.flatMap((x) => x.players.map((p) => ({ id: p.id, k: 10, d: 5 }))), replay: { digest: 'x' } as Outcome['replay'] }; }, () => t.now);
  const make = (id: string, name = 'Squad') => clubs.create(id, { name, tag: 'abc', color: '#1f5fa8', players: clubs.ideas() }); return { db, people, clubs, ids, t, make };
}
const entrant = (n: number, c: C.Career | null = null, level = 45): Entrant => { const r = rngFrom({ s: n * 77 }); return { name: `Team ${n}`, tag: 'T', color: '#1f5fa8', country: null, know: {}, players: C.rookies(n).map((q, i) => ({ id: n * 10 + i, ...C.draw(r, level, ROLES[i], q, true) })), career: c && pack(c) }; };

test('a new squad has six players, equal chances, and names nobody else has', async () => {
  const { clubs, db, ids: [a, b], make } = await town('Ann', 'Bob'); assert.equal(clubs.view(a), null); assert.throws(() => clubs.rivals(a), /Create your squad/);
  const six = clubs.ideas().map((p, i) => (i ? p : { nick: 'Z\u00e9', name: 'Jos\u00e9 Silva', country: 'BRA' })), k = clubs.create(a, { name: ' Harbour ', tag: 'hbr', color: '#1f5fa8', players: six }); assert.deepEqual([k.name, k.tag, k.money, k.rating, k.players.length, FIRST, k.fresh, k.place], ['Harbour', 'HBR', START.money, START.rating, 6, 6, true, 1]);
  assert.deepEqual(k.players.map(({ nick, name, country }) => ({ nick, name, country })), six); assert.ok(k.players.every((p) => p.id > 1e6 && p.potential > overall(p) + 5 && Math.abs(overall(p) - C.ROOKIE_LEVEL) < 10));
  const taken = (q: object) => () => clubs.create(b, { name: 'B', tag: 'B', color: '#1f5fa8', players: clubs.ideas().map((p, i) => (i ? p : { ...p, ...q })) }); assert.throws(taken({ nick: 'ZE' }), /Already taken: the nickname ZE\. Pick/); assert.throws(taken({ name: 'jose  silva' }), /the full name jose silva/); for (const q of [{ nick: '' }, { name: 7 }, { country: 'XXX' }]) assert.throws(taken(q), /Give all 6/);
  const l = clubs.ideas(); assert.throws(() => clubs.create(b, { name: 'B', tag: 'B', color: '#1f5fa8', players: [...l.slice(0, 5), { ...l[5], nick: l[0].nick.toUpperCase() }] }), /Two of your players/); assert.throws(() => clubs.create(b, { name: 'B', tag: 'B', color: '#1f5fa8', players: l.slice(0, 5) }), /Give all 6/); assert.throws(() => clubs.create(b, { name: 'B', tag: 'B', color: 'red', players: l }), /colour/); assert.equal(clubs.view(b), null);
  // Until something happened, starting over is fine, and lets go of the old names.
  make(a); clubs.create(b, { name: 'B', tag: 'B', color: '#1f5fa8', players: six }); assert.equal(db.prepare('SELECT count(*) n FROM players').get()!.n, 12);
});
test('a match between managers moves ratings, money and skills, for both and only once', async () => {
  const { clubs, ids: [a, b, d], t, make, db } = await town('Ann', 'Bob', 'Dan'); const A = make(a, 'Harbour'), B = make(b, 'Yard'); make(d); const bid = clubs.rivals(a).find((r) => r.name === 'Yard')!.id, was = A.players[0];
  const { id, club } = await clubs.challenge(a, bid, 'nuke'), wages = A.players.reduce((n, p) => n + C.wage(p), 0), foe = clubs.view(b)!; assert.deepEqual([club.rating, foe.rating, club.won, foe.lost, club.diff, foe.diff], [1016, 984, 1, 1, 6, -6]); assert.equal(club.money, START.money + pay(1000, true) - wages); assert.ok(foe.money < club.money && foe.money > START.money);
  assert.deepEqual([club.players[0].kills, club.players[0].deaths, club.players[0].matches, club.players[5].matches], [10, 5, 1, 0]); assert.ok(club.players[0].stats.aim > was.stats.aim && club.players[0].stats.nerve > was.stats.nerve && club.players[5].stats.aim > A.players[5].stats.aim); assert.ok(club.know.dust2 > A.know.dust2); assert.equal(club.fresh, false); assert.throws(() => make(a), /cannot start over/);
  assert.deepEqual([club.matches[0].score, foe.matches[0].score, foe.matches[0].home, foe.matches[0].change, foe.matches[0].foe.manager], [[13, 7], [7, 13], false, -16, 'Ann']); assert.equal(clubs.match(a, id).home, true); assert.equal(clubs.match(b, id).home, false); assert.throws(() => clubs.match(d, id), /gone/); assert.equal(t.jobs[0].ban, 'nuke'); assert.equal(t.jobs[0].teams[0].players.length, 5);
  assert.deepEqual(clubs.ranking().map((e) => [e.by, e.team.rating]), [['Ann', 1016], ['Dan', 1000], ['Bob', 984]]); assert.ok(!JSON.stringify([clubs.ranking(), clubs.rivals(a), clubs.market(a)]).includes(a), 'no account numbers'); await assert.rejects(clubs.challenge(a, A.id, ''), /yourself|gone/); await assert.rejects(clubs.challenge(a, 999, ''), /gone/);
  // Two at once: the squads stand still while a match is played.
  t.now += 9e7; const two = await Promise.allSettled([clubs.challenge(a, bid, ''), clubs.challenge(b, club.id, ''), (async () => clubs.release(a, club.players[5].id))()]); assert.deepEqual(two.map((x) => x.status), ['fulfilled', 'rejected', 'rejected']); assert.equal(db.prepare('SELECT count(*) n FROM matches').get()!.n, 2); assert.equal(B.rating, 1000);
});
test('past matches say which map was played, also when it was renamed or deleted', async () => {
  const db = openDb(dir()); open.push(db); const people = accountStore(db), [a, b] = [(await people.register('Ann', PASS)).user.id, (await people.register('Bob', PASS)).user.id], s = mapStore(db); let on = 'dust2';
  const clubs = clubStore(db, s.shared, async (j) => ({ map: on, score: [13, 7], players: j.teams.flatMap((t) => t.players.map((p) => ({ id: p.id, k: 1, d: 1 }))), replay: {} as any })); for (const u of [a, b]) clubs.create(u, { name: 'Squad', tag: 'abc', color: '#1f5fa8', players: clubs.ideas() });
  const { mark: _m, ...def } = { ...structuredClone(BUILT[1]), name: 'Yard', mark: '' }, sent = s.publish(a, { key: '00000000-0000-4000-8000-000000000001', map: def }); s.decide(sent.id, true, '', sent.sent, true);
  const foe = clubs.view(b)!.id, names = () => clubs.view(a)!.matches.map((m) => m.mapName); await clubs.challenge(a, foe, ''); on = `pub:${sent.id}`; await clubs.challenge(a, foe, ''); on = 'pub:99'; await clubs.challenge(a, foe, ''); assert.deepEqual(names(), ['Deleted map', 'Yard', 'Dust2']);
  s.remove(sent.id); const { open: _o, ...dust } = structuredClone(BUILT[0]); s.change('dust2', { ...dust, name: 'Dust2 Night' }, mark(BUILT[0])); assert.deepEqual(names(), ['Deleted map', 'Yard', 'Dust2 Night']); s.remove('dust2'); assert.equal(names()[2], 'Dust2 Night');
});
test('clearing your match history leaves the other manager theirs, and changes nothing else', async () => {
  const { db, clubs, ids: [a, b, z], make } = await town('Ann', 'Bob', 'Cid'); for (const i of [a, b, z]) make(i); const of = (u: string) => clubs.view(u)!, left = () => Number(db.prepare('SELECT count(*) n FROM matches').get()!.n), sum = (u: string) => { const { matches: _, ...k } = of(u); return k; };
  const { id } = await clubs.challenge(a, of(b).id, ''); await clubs.challenge(z, of(a).id, ''); await clubs.challenge(b, of(z).id, ''); const was = sum(a);
  assert.deepEqual(clubs.clear(a).matches, []); assert.deepEqual(sum(a), was); assert.deepEqual([of(b).matches.length, of(z).matches.length, left()], [2, 2, 3]); assert.ok(clubs.match(b, id));
  await clubs.challenge(b, of(a).id, ''); assert.equal(of(a).matches.length, 1, 'new matches show up again'); clubs.clear(b); assert.deepEqual([of(a).matches.length, of(b).matches.length, of(z).matches.length, left()], [1, 0, 2, 3], 'what nobody lists any more is deleted'); assert.throws(() => clubs.clear('nobody'));
});
test('a copy of the match code has the same version, until something in it changes', () => {
  const d = dir(); cpSync(join(import.meta.dirname, '../src/engine'), d, { recursive: true }); assert.equal(rev(d), rev()); writeFileSync(join(d, 'gear.ts'), readFileSync(join(d, 'gear.ts'), 'utf8') + ' '); assert.notEqual(rev(d), rev());
});
test('there is no limit on matches in a day', async () => {
  const { clubs, ids: [a, b], make } = await town('Ann', 'Bob'); make(a); const B = make(b); for (let i = 0; i < 14; i++) await clubs.challenge(a, B.id, ''); assert.equal(clubs.view(a)!.won, 14); assert.equal(clubs.view(b)!.lost, 14);
});
test('players are sold between managers, at a fair price, and nobody ends up short', async () => {
  const { clubs, people, ids: [a, b, d], make } = await town('Ann', 'Bob', 'Dan'), A = make(a), B = make(b); make(d); const p = A.players[2], v = C.value(p), [low, high] = priceRange(v);
  for (const bad of [low - 1, high + 1, 1.5, '900', NaN]) assert.throws(() => clubs.offer(a, p.id, bad), /Ask between/); assert.throws(() => clubs.offer(b, p.id, v), /not in your squad/); assert.throws(() => clubs.buy(b, p.id, v), /not for sale/); clubs.offer(a, p.id, v); clubs.offer(a, A.players[3].id, v); assert.equal(clubs.market(a).length, 0); assert.deepEqual(clubs.market(b).map((l) => l.club.manager), ['Ann', 'Ann']);
  assert.throws(() => clubs.buy(b, p.id, v - 1), /price has changed/); assert.throws(() => clubs.buy(a, p.id, v), /already yours/); const now = clubs.buy(b, p.id, v), sold = clubs.view(a)!; assert.deepEqual([now.money, sold.money], [START.money - v, START.money + v]); assert.equal(now.players.at(-1)!.id, p.id); assert.equal(now.players.at(-1)!.price, undefined); assert.equal(now.players.length, 7); assert.deepEqual(sold.players.map((x) => x.id), A.players.filter((x) => x.id !== p.id).map((x) => x.id)); assert.equal(sold.fresh, false);
  assert.equal(clubs.market(b).length, 0, 'with five left, nobody else goes'); assert.throws(() => clubs.offer(a, sold.players[0].id, v), /sixth player/); assert.throws(() => clubs.release(a, sold.players[0].id), /at least five/); assert.throws(() => clubs.release(a, B.players[0].id), /not in your squad/);
  clubs.offer(b, now.players[0].id, C.value(now.players[0])); assert.equal(clubs.market(d).length, 1); people.set(people.who((await people.login('Ann', PASS))!.token)!, b, { blocked: true }); assert.equal(clubs.market(d).length, 0); assert.equal(clubs.rivals(d).length, 1); assert.throws(() => clubs.buy(d, now.players[0].id, C.value(now.players[0])), /not for sale/);
});
test('line-ups are checked, and a new player can join once a week', async () => {
  const { clubs, ids: [a, b], t, make } = await town('Ann', 'Bob'), A = make(a), B = make(b), l = A.players.map((p) => ({ id: p.id, role: p.role, focus: p.focus })); clubs.orders(a, { players: [...l].reverse().map((p) => ({ ...p, focus: 'nerve', role: 'AWP' })), practice: 'nuke' }); const now = clubs.view(a)!; assert.deepEqual(now.players.map((p) => p.id), l.map((p) => p.id).reverse()); assert.ok(now.practice === 'nuke' && now.players.every((p) => p.focus === 'nerve' && p.role === 'AWP')); assert.deepEqual(now.players[5].stats, A.players[0].stats);
  for (const bad of [l.slice(1), [...l.slice(1), l[1]], [...l.slice(1), { ...l[0], id: B.players[0].id }]]) assert.throws(() => clubs.orders(a, { players: bad, practice: '' }), /has changed/); assert.throws(() => clubs.orders(a, { players: l.map((p) => ({ ...p, role: 'King' })), practice: '' }), /not possible/); assert.throws(() => clubs.orders(a, {}), /has changed/);
  const q = { nick: 'Fresh', name: 'Fresh Face', country: 'BRA', role: 'AWP' }; assert.throws(() => clubs.rookie(a, q), /not long ago/); t.now += ROOKIE_EVERY; assert.throws(() => clubs.rookie(a, { ...q, nick: B.players[0].nick }), /Already taken/); assert.equal(clubs.rookie(a, q).players[6].nick, 'Fresh'); assert.throws(() => clubs.rookie(a, { ...q, nick: 'More', name: 'More Face' }), /not long ago/); t.now += ROOKIE_EVERY; clubs.rookie(a, { ...q, nick: 'More', name: 'More Face' }); t.now += ROOKIE_EVERY; assert.throws(() => clubs.rookie(a, { ...q, nick: 'Last', name: 'Last Face' }), /full/);
  clubs.release(a, clubs.view(a)!.players[6].id); assert.equal(clubs.rookie(a, q).players.length, 8, 'a released player frees their names');
});
test('a replay is the same match, for both managers, and shows only the tactics that were used', () => {
  for (const s of [1, 2, 3]) {
    const c = C.newCareer('T', 'T', '#1f5fa8', s); for (const m of ['dust2', 'inferno', 'nuke', 'train', 'nuke2']) for (const side of ['atk', 'def'] as const) C.setPlan(c, m, side, 'auto'); const o = referee({ shared: none, teams: [entrant(s, c), entrant(s + 50)], ban: 'nuke', seed: s * 99 }); assert.notEqual(o.map, 'nuke');
    const q = JSON.parse(JSON.stringify(o.replay)), m = again(q); while (!m.over) m.step(); assert.equal(digest(m), o.replay.digest, 'also when it is watched'); assert.deepEqual(m.score, o.score); assert.ok(q.plans.length <= m.log.length * 2 && q.plans.every((_: unknown, i: number) => q.script.flat().includes(i)));
    const won = m.log.filter((x) => x.winner === 1).length, first = m.f.find((f) => f.team === 1)!; flip(m); assert.deepEqual(m.score, [...o.score].reverse()); assert.equal(m.log.filter((x) => x.winner === 0).length, won); assert.equal(first.team, 0); assert.ok(Number.isFinite(m.rating(first)));
  }
});
test('a replay does not depend on what was played before it, or on how a browser rounds', () => {
  const jobs = [1, 2, 3, 4, 5, 6].map((s) => ({ shared: none, teams: [entrant(s), entrant(s + 30)] as [Entrant, Entrant], ban: s % 2 ? 'nuke' : 'dust2', seed: s * 1234 })), one = jobs.map((j) => referee(j).replay); assert.ok(new Set(one.map((q) => q.map)).size > 2, 'equal squads see different maps'); for (const q of [...one].reverse()) { const m = again(q); m.skip(true); assert.equal(digest(m), q.digest); }
  for (const f of ['match', 'maps', 'props', 'gear', 'types']) assert.doesNotMatch(readFileSync(new URL(`../src/engine/${f}.ts`, import.meta.url), 'utf8').replace(/\/\*\*/g, ''), /Math\.(sin|cos|tan|a?sinh?|a?cosh?|a?tanh?|atan2|exp|expm1|log\w*|pow|hypot|cbrt)\b|\*\*/, f);
  for (let i = -400; i <= 400; i++) { const x = i / 23, y = Math.sin(i * 7) * 9; for (const [a, b] of [[X.sin(x), Math.sin(x)], [X.cos(x), Math.cos(x)], [X.atan2(x, y), Math.atan2(x, y)], [X.atan2(y, x), Math.atan2(y, x)], [X.hypot(x, y), Math.hypot(x, y)], [X.exp(-Math.abs(x) / 4), Math.exp(-Math.abs(x) / 4)]]) assert.ok(Math.abs(a - b) < 1e-11, `${x} ${a} ${b}`); }
  assert.deepEqual([X.atan2(0, 0), X.atan2(0, -1), X.atan2(1, 0), X.atan2(-1, 0), X.sin(0), X.cos(0)], [0, Math.PI, Math.PI / 2, -Math.PI / 2, 0, 1]);
});
test('your own tactics are played, and broken or hostile ones are left out', () => {
  const c = C.newCareer('T', 'T', '#1f5fa8', 5), base = C.tacticsFor(c, 'dust2', 'atk')[0], own = { ...structuredClone(base), id: 'own:1', name: 'My plan', own: true }; assert.ok(tidy(own)); own.after = [{ x: 60.5, y: 12.5 }, null, null, null, { x: 58.5, y: 11.5 }]; assert.deepEqual(tidy(own)!.after, own.after); assert.ok(!('after' in tidy({ ...own, after: Array(5).fill(null) })!)); const late = { slot: 0, kind: 'molotov', at: { x: 60.5, y: 12.5 }, when: 'defuse' }; assert.deepEqual(tidy({ ...own, nades: [late], keep: [true, 1, 0, null, false] })!.keep, [true, false, false, false, false]); assert.deepEqual(tidy({ ...own, nades: [late] })!.nades, [late]); assert.deepEqual(tidy({ ...own, nades: [{ ...late, by: 3 }] })!.nades, [{ ...late, by: 3 }]); assert.deepEqual(tidy({ ...own, nades: [{ ...late, by: 9 }, { ...late, by: 2, when: 'go' }] })!.nades, [late, { ...late, when: 'go' }]); assert.equal(tidy({ ...own, nades: [{ ...late, when: 'later' }] }), null); assert.equal(tidy({ ...own, side: 'def', paths: Array(5).fill([{ x: 9, y: 9 }]), nades: [late] }), null);
  const bad: any[] = [null, 5, {}, { ...own, paths: [] }, { ...own, paths: [[{ x: NaN, y: 2 }], [], [], [], []] }, { ...own, paths: Array(5).fill([{ x: 1e9, y: 1 }]) }, { ...own, tempo: 'x' }, { ...own, site: 'C' }, { ...own, nades: [{ slot: 9, kind: 'he', at: { x: 1, y: 1 }, when: 'go' }] }, { ...own, nades: [{ slot: 1, kind: '__proto__', at: { x: 1, y: 1 }, when: 'go' }] }, { ...own, paths: Array(5).fill(Array(5000).fill({ x: 9, y: 9 })) }, { ...own, side: 'def', paths: [[], [], [], [], []] }]; bad.push({ ...own, after: 'x' }, { ...own, after: [null] }, { ...own, after: [null, null, null, null, { x: 1e9, y: 0 }] }, { ...own, after: [null, null, undefined, null, null] }); for (const t of bad) assert.equal(tidy(t), null, JSON.stringify(t)?.slice(0, 80));
  for (const m of ['dust2', 'inferno', 'nuke', 'train', 'nuke2']) { c.tactics.push({ ...own, id: `own:${m}`, map: m }); C.setPlan(c, m, 'atk', `own:${m}`); } const o = referee({ shared: none, teams: [entrant(1, c), entrant(2)], ban: '', seed: 4 }); assert.ok(o.replay.plans.some((t) => t.id === `own:${o.map}`)); assert.ok(o.replay.plans.find((t) => t.id === `own:${o.map}`)!.after, 'the spots for after the plant come along'); { const m = again(JSON.parse(JSON.stringify(o.replay))); m.skip(true); assert.equal(digest(m), o.replay.digest); } assert.ok(!o.replay.plans.some((t) => t.id.startsWith('own:') && t.map !== o.map));
  for (const junk of [{ ...c, tactics: bad, plan: 5 }, { ...c, tactics: 'x', holds: { dust2: { A: 'x' } }, form: { a: null } }, { v: 2 }, { v: 1 }]) assert.ok(referee({ shared: none, teams: [{ ...entrant(1), career: pack(junk) }, { ...entrant(2), career: new Uint8Array([1, 2, 3]) }], ban: '', seed: 5 }).score);
  // Plans you deleted are not played, not even when Auto picks.
  { const k = C.newCareer('T', 'T', '#1f5fa8', 5); for (const m of ['dust2', 'inferno', 'nuke', 'train', 'nuke2']) { C.setPlan(k, m, 'atk', AUTO); for (const t of C.tacticsFor(k, m, 'atk').slice(1)) assert.ok(C.deletePlan(k, t.id)); } const o = referee({ shared: none, teams: [entrant(1, k), entrant(2)], ban: '', seed: 4 }); assert.ok(o.score); assert.ok(o.replay.plans.length); const kept = C.tacticsFor(k, o.map, 'atk').map((t) => t.id); assert.equal(kept.length, 1); assert.ok(o.replay.plans.some((t) => t.id === kept[0])); }
  // The maker of an accepted map drew their tactics on a copy of their own.
  const mine = oneFloor('map:7'), pub = { ...bare(mine), id: 'pub:3', official: true, mark: mark(mine) }, k = C.newCareer('T', 'T', '#1f5fa8', 6); C.saveMap(k, { ...mine, pub: 3 }); k.tactics.push({ ...structuredClone(C.tacticsFor(k, 'map:7', 'atk')[0]), id: 'own:9', own: true }); C.setPlan(k, 'map:7', 'atk', 'own:9');
  const shared = { off: ['dust2', 'inferno'], maps: [pub] }; let seen = 0; for (let s = 1; s < 9 && !seen; s++) { const x = referee({ shared, teams: [entrant(1, k), entrant(2)], ban: 'nuke', seed: s * 7 }); if (x.map === 'pub:3') { seen++; assert.ok(x.replay.plans.some((t) => t.id === 'own:9')); } } assert.ok(seen); C.setShared(none); C.syncMaps(C.newCareer('', '', '#000000', 1));
});
test('a real match is played in a thread of its own', async () => {
  const db = openDb(dir()); open.push(db); const people = accountStore(db), ids = [(await people.register('Ann', PASS)).user.id, (await people.register('Bob', PASS)).user.id], clubs = clubStore(db, () => none); for (const i of ids) clubs.create(i, { name: 'S', tag: 'S', color: '#1f5fa8', players: clubs.ideas() });
  people.keep(ids[0], 0, 'x', pack(C.newCareer('S', 'S', '#1f5fa8', 3))); const { id, club } = await clubs.challenge(ids[0], clubs.view(ids[1])!.id, 'dust2'), { replay } = clubs.match(ids[1], id), m = again(replay); m.skip(true); assert.equal(digest(m), replay.digest); assert.deepEqual([...m.score], club.matches[0].score);
});
test('ratings and pay make sense', () => {
  assert.equal(chance(1000, 1000), 0.5); assert.equal(swing(1000, 1000), 16); assert.ok(swing(1000, 1400) > 25 && swing(1400, 1000) < 6 && swing(3000, 100) === 1); assert.ok(pay(1000, true) === 3000 && pay(1000, false) === 1500 && pay(1460, false) === 3000);
});
test('squads from before the game server kept them move over with their players', async () => {
  const d = dir(), db = openDb(d), people = accountStore(db), { user } = await people.register('Ann', PASS), other = (await people.register('Bob', PASS)).user, c = C.newCareer('Harbour', 'HBR', '#1f5fa8', 5), five = C.squad(c, C.mine(c)), old = JSON.parse(JSON.stringify(c)); old.free = []; old.teams[old.me].money = 99; people.keep(user.id, 0, 'x', pack(old)); people.keep(other.id, 0, 'x', pack({ ...old, teams: old.teams.map((t: any) => ({ ...t, name: 'Copy' })) }));
  // Back to how the tables were.
  db.exec('DROP TABLE map_order; DROP TABLE altered; DROP TABLE matches; DROP TABLE players; DROP TABLE clubs; ALTER TABLE careers ADD COLUMN ranked TEXT; CREATE TABLE names (kind TEXT, same TEXT, user TEXT); ALTER TABLE users DROP COLUMN lang; PRAGMA user_version = 4'); db.close();
  const now = openDb(d); open.push(now); const clubs = clubStore(now, () => none), k = clubs.view(user.id)!; assert.deepEqual([k.name, k.tag, k.money, k.players.length, k.fresh], ['Harbour', 'HBR', START.money, 5, true]); assert.deepEqual(k.players.map(({ nick, name, stats, potential, face }) => ({ nick, name, stats, potential, face })), five.map((p) => ({ nick: p.nick, name: p.name, stats: p.stats, potential: p.potential, face: p.id }))); assert.ok(clubs.view(other.id)!.players[0].nick.endsWith(' 2'), 'names stay unique');
  assert.equal(clubs.rookie(user.id, { nick: 'Sixth', name: 'Sixth Man', country: 'BRA', role: 'Entry' }).players.length, 6, 'the sixth can join at once'); assert.ok(accountStore(now).career(user.id).career);
});
