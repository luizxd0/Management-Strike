import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import * as C from '../src/engine/career.ts';
import { ARENA, ARENAS, TRAINING, pool, type ArenaDef } from '../src/engine/maps.ts';
import { bare, mark } from '../src/engine/share.ts';
import { oneFloor, threeFloors, twoFloors } from '../src/engine/starters.ts';
import { accountStore } from '../server/accounts.ts';
import { gameApi } from '../server/api.ts';
import { copyOfToday, openDb, type Db } from '../server/db.ts';
import { mapStore } from '../server/maps.ts';

const dirs: string[] = [], open: { close(): void }[] = [], dir = () => { const d = mkdtempSync(join(tmpdir(), 'game-')); dirs.push(d); return d; }, base = (d = dir()): Db => { const db = openDb(d); open.push(db); return db; };
after(() => { for (const o of open) try { o.close(); } catch { /* closed already */ } for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, named = (d: ArenaDef, name: string): ArenaDef => ({ ...d, name }), PASS = 'a long password', pack = (v: unknown) => gzipSync(JSON.stringify(v));
/** A database with some players in it. */
const club = async (...names: string[]) => { const d = dir(), db = base(d), people = accountStore(db), ids: string[] = []; for (const n of names) ids.push((await people.register(n, PASS)).user.id); return { d, db, people, ids, maps: mapStore(db) }; };

test('the first account is the admin, and passwords are never kept as they are', async () => {
  const { d, db, people } = await club('Luiz'); assert.ok(people.who((await people.login('Luiz', PASS))!.token)!.admin); const b = await people.register('Jos\u00e9_9', PASS); assert.equal(b.user.admin, false); assert.equal(people.who(b.token)!.name, 'Jos\u00e9_9');
  assert.equal(await people.login('Luiz', 'wrong password'), null); assert.equal(await people.login('Nobody', PASS), null); assert.equal((await people.login(' jose_9 ', PASS))!.user.id, b.user.id); await assert.rejects(people.register('JOSE_9', PASS), /taken/);
  for (const n of ['ab', 'a b c', '<b>x</b>', 'x'.repeat(21), '\u0430dmin', '', null]) await assert.rejects(people.register(n, PASS), /3 to 20/, String(n)); assert.ok((await people.register('SixDigits', '482913')).token); for (const w of ['short', '48291', '123456', '777777', 'Password', 'newplayer', null]) await assert.rejects(people.register('NewPlayer', w), /password/i, String(w));
  const both = await Promise.allSettled([people.register('Twice', PASS), people.register('twice', PASS)]); assert.equal(both.filter((r) => r.status === 'fulfilled').length, 1);
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); const file = readFileSync(join(d, 'game.db')); assert.ok(!file.includes(PASS) && !file.includes(b.token)); people.logout(b.token); assert.equal(people.who(b.token), null);
});
test('changing or renewing a password signs out other devices, and blocking keeps someone out', async () => {
  const { people, ids: [boss, ann, bob] } = await club('Boss', 'Ann', 'Bob'), at = async (n: string, w = PASS) => (await people.login(n, w))!.token, by = people.who(await at('Boss'))!, a1 = await at('Ann'), a2 = await at('Ann');
  assert.equal(await people.change(ann, 'wrong', 'another password', a1), false); await assert.rejects(people.change(ann, PASS, 'short', a1), /at least 6/); assert.ok(await people.change(ann, PASS, 'another password', a1)); assert.ok(people.who(a1)); assert.equal(people.who(a2), null); assert.equal(await people.login('Ann', PASS), null);
  const { password } = await people.renew(ann, by); assert.equal(people.who(a1), null); assert.ok(await at('Ann', password)); const b = await at('Bob'); people.set(by, bob, { blocked: true }); assert.equal(people.who(b), null); await assert.rejects(people.login('Bob', PASS), /blocked/); people.set(by, bob, { blocked: false }); assert.ok(await at('Bob'));
  people.set(by, ann, { admin: true }); const two = (await people.login('Ann', password))!.user; assert.ok(two.admin); assert.throws(() => people.set(two, boss, { admin: false }), /cannot be changed here/); assert.throws(() => people.set(two, boss, { blocked: true }), /cannot be changed here/); assert.throws(() => people.set(two, ann, { admin: false }), /another admin/); await assert.rejects(people.renew(boss, two), /under Settings/);
  const l = people.players('', 0); assert.deepEqual([l.total, l.players.map((p) => p.name), l.players.map((p) => p.role)], [3, ['Boss', 'Ann', 'Bob'], ['owner', 'admin', 'player']]); assert.ok(!JSON.stringify(l).includes('scrypt')); assert.equal(people.players('B\u00d3', 0).total, 2); assert.equal(people.players('%', 0).total, 0);
});
test('a career is kept per account, and never overwritten by an older one', async () => {
  const { d, db, people, ids: [a, b] } = await club('Ann', 'Bob'), c = C.newCareer('Harbour', 'HBR', '#1f5fa8', 5); assert.deepEqual(people.career(a), { rev: 0, mark: '', at: 0, career: null });
  assert.deepEqual(people.keep(a, 0, 'one', pack(c)), { rev: 1 }); c.day = 3; assert.deepEqual(people.keep(a, 1, 'one', pack(c)), { rev: 2 }); assert.throws(() => people.keep(a, 1, 'two', pack(c)), /somewhere else/); assert.equal(people.career(b).career, null);
  const r = people.career(a); assert.deepEqual([r.rev, r.mark, r.career], [2, 'one', JSON.stringify(c)]); assert.equal(C.parseSave(r.career!).day, 3); assert.equal(people.players('ann', 0).players[0].team, 'Harbour');
  for (const bad of [Buffer.from('nonsense'), pack([]), pack({ v: 2 }), pack({ v: 2, teams: [{}], me: 0 }), pack({ ...c, teams: c.teams.map((t) => ({ ...t, color: 'red' })) })]) assert.throws(() => people.keep(b, 0, 'x', bad), /not a career/); assert.throws(() => people.keep(a, 2, 'x', pack({ ...c, v: 1 })), /started afresh/); assert.throws(() => people.keep(b, 0, 'x', gzipSync(Buffer.alloc(9e6))), /too big/);
  await copyOfToday(db, d); await copyOfToday(db, d); const kept = readdirSync(join(d, 'backups')); assert.equal(kept.length, 1); const again = base(d); assert.equal(accountStore(again).career(a).rev, 2, 'still there after a restart');
});
test('the ranking shows the squads of everyone who is not blocked', async () => {
  const { people, db, ids: [a, b, d] } = await club('Ann', 'Bob', 'Dan'), save = (id: string, name: string, five = C.rookies(1)) => people.keep(id, 0, 'x', pack(C.newCareer(name, 'TAG', '#1f5fa8', 5, five))); assert.deepEqual(people.ranking(), []);
  save(a, 'Harbour'); save(b, 'x'.repeat(60), C.rookies(2).map((q) => ({ ...q, nick: 'n'.repeat(40), country: '<b>' }))); const l = people.ranking(); assert.deepEqual(l.map((e) => e.by).sort(), ['Ann', 'Bob']); const ann = l.find((e) => e.by === 'Ann')!, bob = l.find((e) => e.by === 'Bob')!;
  assert.deepEqual([ann.team.name, ann.team.tier, ann.players.length, ann.players[0].nick], ['Harbour', 5, 5, C.rookies(1)[0].nick]); assert.deepEqual([bob.team.name.length, bob.players[0].nick.length, bob.players[0].country], [22, 14, '']); assert.ok(!JSON.stringify(l).includes(a), 'no account numbers');
  people.set(people.who((await people.login('Ann', PASS))!.token)!, b, { blocked: true }); assert.deepEqual(people.ranking().map((e) => e.by), ['Ann']); assert.equal(people.career(d).career, null); db.exec('DELETE FROM careers'); assert.deepEqual(people.ranking(), []); assert.ok(await people.login('Ann', PASS), 'accounts stay');
});
test('your own maps and their plans come along into a new career', () => {
  const old = C.newCareer('Old', 'OLD', '#1f5fa8', 5); old.nextId = 70; C.saveMap(old, named(oneFloor('map:9'), 'Yard')); old.tactics.push({ ...structuredClone(C.tacticsFor(old, 'dust2', 'atk', false)[0]), id: 't:60', map: 'map:9' }, { ...structuredClone(C.tacticsFor(old, 'dust2', 'atk', false)[0]), id: 't:61' });
  const c = C.newCareer('New', 'NEW', '#1f5fa8', 6); C.bringMaps(c, old); assert.deepEqual(c.custom.map((m) => m.name), ['Yard']); assert.deepEqual(c.tactics.map((t) => t.id), ['t:60']); assert.ok(c.nextId >= 70); assert.ok(TRAINING.has('map:9')); assert.equal(C.parseSave(JSON.stringify(c)).custom.length, 1); C.deleteMap(c, 'map:9');
});
test('a published map waits for an admin, and only an accepted one reaches other players', async () => {
  const { d, ids: [ann, bob], maps: s } = await club('Ann', 'Bob'), one = named(oneFloor('map:5'), 'Yard'), no = (id: number, why = '') => s.decide(id, false, why, s.all().rows.find((r) => r.id === id)!.mark), yes = (id: number) => s.decide(id, true, '', s.all().rows.find((r) => r.id === id)!.mark); assert.deepEqual(s.shared(), { off: [], maps: [] });
  const a = s.publish(ann, { key: key(1), map: { ...one, evil: '<b>', custom: true } }); assert.equal(a.state, 'waiting'); assert.equal(a.sent, mark(one)); assert.deepEqual(s.shared().maps, []); assert.equal(s.waiting(), 1); assert.equal(s.all().rows[0].by, 'Ann'); assert.ok(!('evil' in s.all().rows[0].next!));
  yes(a.id); const [m] = s.shared().maps; assert.deepEqual([m.id, m.name, m.by, m.mark], ['pub:1', 'Yard', 'Ann', mark(one)]); assert.throws(() => s.publish(bob, { key: key(2), map: one }), /already in the game/);
  // Knowing the key of someone else's map does not help: it is a map of your own then.
  assert.throws(() => s.withdraw(bob, key(1)), /already decided/); assert.equal(s.publish(bob, { key: key(1), map: twoFloors('map:1') }).id, 2); s.withdraw(bob, key(1)); assert.deepEqual(s.mine(bob), []);
  // A new version waits, while the accepted one stays. Turning it down changes nothing in matches.
  const two = { ...one, about: 'Changed.' }; assert.equal(s.publish(ann, { key: key(1), map: two }).state, 'waiting'); assert.throws(() => s.decide(1, true, '', mark(one)), /newer version/); assert.equal(s.shared().maps[0].mark, mark(one)); no(1, 'Too open.\u0000'); assert.deepEqual(s.mine(ann), [{ key: key(1), id: 1, state: 'rejected', note: 'Too open.', on: true, mark: mark(one), sent: mark(two) }]); assert.equal(s.shared().maps[0].mark, mark(one));
  yes(1); assert.equal(s.shared().maps[0].mark, mark(two)); assert.throws(() => yes(1), /nothing to decide/); assert.throws(() => s.withdraw(ann, key(1)), /already decided/); assert.deepEqual(mapStore(base(d)).shared(), s.shared(), 'it is all still there after a restart');
  for (let i = 0; i < 10; i++) s.publish(bob, { key: key(10 + i), map: { ...one, about: `Number ${i}` } }); assert.throws(() => s.publish(bob, { key: key(30), map: { ...one, about: 'One more' } }), /10 maps waiting/); assert.equal(s.publish(ann, { key: key(31), map: { ...one, about: 'Another player' } }).state, 'waiting');
});
test('maps are switched off and on, but three always stay', async () => {
  const { ids: [ann], maps: s } = await club('Ann');
  const extra = ARENAS.filter(a => !a.custom).slice(3).map(a => a.id);
  for (const id of extra) s.turn(id, false);
  assert.throws(() => s.turn('inferno', false), /At least 3/); const { sent } = s.publish(ann, { key: key(1), map: oneFloor('map:1') }); assert.throws(() => s.turn(1, true), /Accept that map first/); s.decide(1, true, '', sent);
  s.turn('inferno', false); assert.deepEqual(s.shared().off.sort(), ['inferno', ...extra].sort()); assert.throws(() => s.turn(1, false), /At least 3/); s.turn('inferno', true); s.turn(1, false);
  for (const id of extra) s.turn(id, true);
  assert.deepEqual(s.shared(), { off: [], maps: [] }); assert.throws(() => s.turn('nope', false), /gone/);
});
test('an official map names nobody, and stays for training while it is off', async () => {
  const { ids: [ann], maps: s } = await club('Ann'), one = named(oneFloor('map:5'), 'Yard'), a = s.publish(ann, { key: key(1), map: one }); assert.throws(() => s.official(a.id, true), /Accept that map first/);
  s.decide(a.id, true, '', a.sent, true); let [m] = s.shared().maps; assert.deepEqual([m.official, 'by' in m, JSON.stringify(s.shared()).includes('Ann')], [true, false, false]); assert.deepEqual([s.all().rows[0].official, s.all().rows[0].by], [true, 'Ann'], 'admins still see who sent it');
  s.turn(a.id, false); assert.deepEqual([s.shared().off, s.shared().maps.length], [['pub:1'], 1]); s.official(a.id, false); assert.deepEqual(s.shared(), { off: [], maps: [] }); s.turn(a.id, true); [m] = s.shared().maps; assert.deepEqual([m.official, m.by], [undefined, 'Ann']);
  s.official(a.id, true); assert.equal(s.shared().maps[0].official, true); const b = s.publish(ann, { key: key(1), map: { ...one, about: 'New.' } }); s.decide(b.id, true, '', b.sent); assert.equal(s.shared().maps[0].by, 'Ann', 'each version is decided on its own');
});
test('a database from before official maps catches up, and keeps its maps', async () => {
  const { d, db, ids: [ann], maps: s } = await club('Ann'), a = s.publish(ann, { key: key(1), map: oneFloor('map:1') }); s.decide(a.id, true, '', a.sent); const was = s.shared(); db.exec('ALTER TABLE maps DROP COLUMN official; ALTER TABLE careers DROP COLUMN ranked; PRAGMA user_version = 1');
  const now = mapStore(base(d)); assert.deepEqual(now.shared(), was); now.official(a.id, true); assert.equal(now.shared().maps[0].official, true);
});
test('your own map no longer counts as yours once it is official', () => {
  const c = C.newCareer('Test', 'TST', '#1f5fa8', 5), mine = named(oneFloor('map:1'), 'Yard'), map = { ...bare(mine), id: 'pub:2', official: true, mark: mark(mine) }; C.saveMap(c, { ...mine, pub: 2 }); assert.equal(C.official.size, 0);
  C.setShared({ off: [], maps: [map] }); C.syncMaps(c); assert.deepEqual([...C.official], ['map:1']); assert.ok(!TRAINING.has('map:1') && !ARENA.has('pub:2')); C.setShared({ off: ['pub:2'], maps: [map] }); C.syncMaps(c); assert.ok(C.official.has('map:1') && TRAINING.has('map:1'));
  // Changed since, it is a map of your own next to the official one. For everyone else there is only the official one.
  C.setShared({ off: [], maps: [map] }); C.saveMap(c, { ...c.custom[0], about: 'New.' }); assert.deepEqual([...C.official], ['pub:2']); assert.ok(TRAINING.has('map:1') && !TRAINING.has('pub:2')); C.deleteMap(c, 'map:1'); C.setShared({ off: ['pub:2'], maps: [map] }); C.syncMaps(c); assert.ok(ARENA.has('pub:2') && TRAINING.has('pub:2'));
  C.setShared({ off: [], maps: [] }); C.syncMaps(c); assert.equal(C.official.size, 0);
});
test('broken maps are refused', async () => {
  const { ids: [ann], maps: s } = await club('Ann'), d = oneFloor('map:1'), no = (q: object, why: RegExp) => assert.throws(() => s.publish(ann, { key: key(1), map: d, ...q }), why);
  no({ key: 'x' }, /cannot be published/); no({ map: null }, /not a map/); no({ map: { ...d, cells: '1' } }, /not a map/); no({ map: { ...d, cells: '0'.repeat(d.cells.length) } }, /not ready/); assert.equal(s.all().rows.length, 0);
  assert.deepEqual(bare(JSON.parse(JSON.stringify(threeFloors('map:2')))), JSON.parse(JSON.stringify(bare(threeFloors('map:1'))))); assert.notEqual(mark(d), mark({ ...d, atk: { ...d.atk, x: d.atk.x + 1 } }));
});
test('over the network, everyone gets only what is theirs', async () => {
  const api = gameApi(dir(), { signUps: 4 }), srv = createServer(api).listen(0, '127.0.0.1'); open.push(api); await new Promise((ok) => srv.once('listening', ok)); const host = `127.0.0.1:${(srv.address() as { port: number }).port}`, at = `http://${host}/api/`;
  const call = async (path: string, body?: unknown, who = '', more: Record<string, string> = {}) => { const raw = body instanceof Uint8Array || typeof body === 'string', r = await fetch(at + path, { ...(body !== undefined && { method: 'POST', body: (raw ? body : JSON.stringify(body)) as string }), headers: { ...(body !== undefined && { 'content-type': body instanceof Uint8Array ? 'application/gzip' : 'application/json' }), ...(who && { cookie: `other=1; ${who}` }), ...more } }); return { code: r.status, out: (await r.json()) as any, cookie: r.headers.get('set-cookie') ?? '' }; };
  const join = async (name: string) => { const r = await call('account/register', { name, password: PASS }); assert.equal(r.code, 200, r.out.error); assert.match(r.cookie, /HttpOnly; SameSite=Strict/); return r.cookie.split(';')[0]; };
  try {
    assert.deepEqual((await call('me')).out, { user: null, first: true }); for (const p of ['career', 'ranking', 'maps', 'admin/maps', 'admin/players']) assert.equal((await call(p)).code, 401, p);
    const boss = await join('Boss'), ann = await join('Ann'); assert.equal((await call('me', undefined, boss)).out.user.admin, true); assert.deepEqual([(await call('me', undefined, ann)).out.user.name, (await call('me')).out.first], ['Ann', false]);
    const { id } = (await call('me', undefined, ann)).out.user, c = C.newCareer('Harbour', 'HBR', '#1f5fa8', 5); assert.deepEqual((await call('career?rev=0&mark=a', pack(c), ann)).out, { rev: 1 }); assert.equal((await call('career?rev=0&mark=a', pack(c), ann)).code, 409); assert.equal((await call('career', undefined, ann)).out.career, JSON.stringify(c)); assert.equal((await call('career', undefined, boss)).out.career, null); assert.deepEqual((await call('ranking', undefined, boss)).out.map((e: any) => [e.by, e.team.name]), [['Ann', 'Harbour']]);
    const s = (await call('maps/publish', { key: key(1), map: oneFloor('map:1') }, ann)).out; assert.equal(s.state, 'waiting'); assert.equal((await call('maps', undefined, ann)).out.mine.length, 1); assert.ok(!('waiting' in (await call('maps', undefined, ann)).out)); assert.deepEqual([(await call('maps', undefined, boss)).out.waiting, (await call('maps', undefined, boss)).out.mine], [1, []]);
    for (const [p, b] of [['admin/maps'], ['admin/players'], ['admin/decide', { id: 1, accept: true, mark: s.sent }], ['admin/turn', { id: 'inferno', on: false }], ['admin/official', { id: 1, on: true }], ['admin/player', { id, admin: true }], ['admin/password', { id }]] as [string, object?][]) assert.equal((await call(p, b, ann)).code, 403, p);
    assert.equal((await call('admin/decide', { id: 1, accept: true, mark: s.sent }, boss)).out.rows[0].state, 'accepted'); assert.equal((await call('maps', undefined, ann)).out.maps[0].by, 'Ann'); assert.equal((await call('admin/official', { id: 1, on: true }, boss)).out.rows[0].official, true); assert.equal((await call('maps', undefined, ann)).out.maps[0].by, undefined); assert.equal((await call('admin/player', { id, admin: true }, boss)).code, 200); assert.equal((await call('admin/maps', undefined, ann)).code, 200);
    // Another website cannot do anything in your name.
    assert.equal((await call('account/logout', {}, ann, { origin: 'http://evil.example' })).code, 403); assert.equal((await call('account/logout', {}, ann, { origin: 'null' })).code, 403); assert.equal((await call('maps/publish', '{}', ann, { 'content-type': 'text/plain' })).code, 415); assert.equal((await call('maps/withdraw', '{', ann, { origin: `http://${host}` })).code, 400);
    assert.equal((await call('maps/publish', { x: 'x'.repeat(500e3) }, ann).catch(() => ({ code: 413 }))).code, 413); assert.equal((await call('nothing', undefined, ann)).code, 404); assert.match((await call('account/login', { name: 'Ann', password: PASS }, '', { 'x-forwarded-proto': 'https' })).cookie, /; Secure/);
    assert.equal((await call('account/logout', {}, ann)).code, 200); assert.equal((await call('career', undefined, ann)).code, 401);
    // Guessing is slowed down, also when many guesses come at once.
    const tries = await Promise.all(Array.from({ length: 14 }, () => call('account/login', { name: 'Ann', password: 'guess guess' }))); assert.deepEqual([400, 429].map((n) => tries.filter((t) => t.code === n).length), [10, 4]); assert.equal((await call('account/login', { name: 'Ann', password: PASS })).code, 429); assert.equal((await call('account/login', { name: 'Ann', password: PASS }, '', { 'x-forwarded-for': '9.9.9.9' })).code, 200);
    await join('Third'); await join('Fourth'); assert.equal((await call('account/register', { name: 'Fifth', password: PASS })).code, 429);
  } finally { srv.closeAllConnections(); srv.close(); }
});
test('matches use accepted maps. Your own are for training, unless yours is the accepted one', () => {
  const c = C.newCareer('Test', 'TST', '#1f5fa8', 5), mine = named(oneFloor('map:1'), 'Yard'), builtins = ARENAS.filter(a => !a.custom).map(a => a.id), ids = () => pool().filter(a => a.custom).map(a => a.id), share = (d: ArenaDef, n: number) => ({ ...bare(d), id: `pub:${n}`, by: 'Else', mark: mark(d) });
  C.saveMap(c, mine); assert.deepEqual(ids(), []); assert.ok(ARENA.has('map:1') && TRAINING.has('map:1'));
  C.setShared({ off: ['inferno'], maps: [share(twoFloors('x'), 1)] }); C.syncMaps(c); assert.deepEqual(pool().map((a) => a.id).sort(), [...builtins.filter(id => id !== 'inferno'), 'pub:1'].sort()); assert.ok(ARENA.has('inferno'), 'still there to train on');
  c.practice = 'inferno'; C.syncMaps(c); assert.notEqual(c.practice, 'inferno'); const drawn = new Set<string>(); for (let i = 0; i < 40; i++) drawn.add(C.draftMap(c, 'dust2').map); assert.ok(!drawn.has('inferno') && !drawn.has('map:1') && drawn.size > 0, [...drawn].join());
  const m = C.buildMatch(c, 'pub:1'); m.skip(true); assert.ok(m.over);
  // Accepted just as it is, your own map is the one in matches, with the tactics you drew for it. Once you change it, the accepted version plays on.
  c.custom[0].pub = 2; C.setShared({ off: [], maps: [share(mine, 2)] }); C.syncMaps(c); assert.deepEqual(ids(), ['map:1']); assert.ok(!ARENA.has('pub:2')); C.saveMap(c, { ...c.custom[0], about: 'New.' }); assert.deepEqual(ids(), ['pub:2']); assert.ok(TRAINING.has('map:1')); assert.equal(C.parseSave(JSON.stringify(c)).custom[0].pub, 2);
  C.setShared({ off: builtins.slice(2), maps: [] }); C.syncMaps(c); assert.equal(pool().length, builtins.length, 'never fewer than three'); C.setShared({ off: [], maps: [{ ...share(mine, 3), cells: '1' }] }); C.syncMaps(c); assert.equal(pool().length, builtins.length, 'a broken one is ignored');
  C.setShared({ off: [], maps: [] }); C.deleteMap(c, 'map:1'); assert.equal(ARENAS.length, builtins.length);
});
