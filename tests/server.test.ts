import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import * as C from '../src/engine/career.ts';
import { ARENA, ARENAS, BUILT, TRAINING, pool, type ArenaDef } from '../src/engine/maps.ts';
import { bare, mark } from '../src/engine/share.ts';
import { oneFloor, threeFloors, twoFloors } from '../src/engine/starters.ts';
import { accountStore } from '../server/accounts.ts';
import { gameApi } from '../server/api.ts';
import { copyOfToday, openDb, type Db } from '../server/db.ts';
import { mapStore } from '../server/maps.ts';
import { rev } from '../server/rev.ts';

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
  const r = people.career(a); assert.deepEqual([r.rev, r.mark, r.career], [2, 'one', JSON.stringify(c)]); assert.equal(C.parseSave(r.career!).day, 3); assert.equal(people.players('ann', 0).players[0].team, '', 'a squad shows up once the server has it');
  for (const bad of [Buffer.from('nonsense'), pack([]), pack({ v: 2 }), pack({ v: 2, teams: [{}], me: 0 })]) assert.throws(() => people.keep(b, 0, 'x', bad), /not a career/); assert.throws(() => people.keep(a, 2, 'x', pack({ ...c, v: 1 })), /started afresh/); assert.throws(() => people.keep(b, 0, 'x', gzipSync(Buffer.alloc(9e6))), /too big/);
  await copyOfToday(db, d); await copyOfToday(db, d); const kept = readdirSync(join(d, 'backups')); assert.equal(kept.length, 1); const again = base(d); assert.equal(accountStore(again).career(a).rev, 2, 'still there after a restart');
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
test('an admin changes, deletes and brings back the maps of the game', async () => {
  const { ids: [ann], maps: s } = await club('Ann'), dust = BUILT[0], { open: _, ...def } = structuredClone(dust), next = { ...def, about: 'Changed.', tuned: true }, first = mark(dust); assert.equal(dust.id, 'dust2');
  assert.throws(() => s.change('dust2', next, 'old'), /Another admin/); assert.throws(() => s.change('dust2', { ...next, cells: 'x' }, first), /not a map/); assert.throws(() => s.change('dust2', { ...next, atk: { x: 0.5, y: 0.5 } }, first), /not ready/); assert.throws(() => s.change('nope', next, first), /gone/);
  const { mark: m } = s.change('dust2', next, first); assert.deepEqual(s.shared().built!.map((q) => [q.id, q.about, q.mark]), [['dust2', 'Changed.', m]]); assert.throws(() => s.change('dust2', next, first), /Another admin/);
  const c = C.newCareer('Test', 'TST', '#1f5fa8', 5); C.setShared(s.shared()); C.syncMaps(c); assert.equal(ARENA.get('dust2')!.about, 'Changed.'); assert.ok(!ARENA.get('dust2')!.custom && pool().length === BUILT.length); const game = C.buildMatch(c, 'dust2'); game.skip(false); assert.equal(game.arena.id, 'dust2');
  const own = { ...structuredClone(C.tacticsFor(c, 'dust2', 'atk')[0]), id: 'own:1', own: true }; c.tactics.push(own); s.remove('dust2'); C.setShared(s.shared()); C.syncMaps(c); assert.ok(!ARENA.has('dust2') && pool().length === BUILT.length - 1 && c.practice !== 'dust2' && c.tactics.length === 1); C.newCareer('New', 'NEW', '#1f5fa8', 6);
  const extra = BUILT.slice(4);
  for (const map of extra) s.turn(map.id, false);
  for (const f of [() => s.remove('inferno'), () => s.turn('inferno', false)]) assert.throws(f, /At least 3/); for (const f of [() => s.remove('dust2'), () => s.turn('dust2', true), () => s.change('dust2', next, m)]) assert.throws(f, /gone/);
  for (const map of extra) s.turn(map.id, true);
  s.restore('dust2', false); C.setShared(s.shared()); C.syncMaps(c); assert.equal(ARENA.get('dust2')!.about, 'Changed.', 'it comes back as it was'); s.restore('dust2', true); assert.deepEqual([s.shared(), s.all().altered], [{ off: [], maps: [] }, []]); C.setShared(s.shared()); C.syncMaps(c); assert.equal(ARENA.get('dust2')!.about, dust.about);
  // A map somebody published.
  const a = s.publish(ann, { key: key(1), map: named(oneFloor('map:5'), 'Yard') }); s.decide(a.id, true, '', a.sent); const by = s.shared().maps[0]; assert.throws(() => s.change(a.id, by, by.mark), /Only official/); s.official(a.id, true); s.change(a.id, { ...by, about: 'Better.' }, by.mark); assert.equal(s.shared().maps[0].about, 'Better.');
  s.remove(a.id); assert.equal(s.shared().maps.length, 0); const [r] = s.all().rows; assert.deepEqual([r.state, r.next!.about, s.mine(ann)[0].note], ['rejected', 'Better.', 'An admin deleted it.']); s.decide(a.id, true, '', r.mark, true); assert.deepEqual([s.shared().maps[0].about, s.shared().maps[0].official], ['Better.', true]);
});
test('deleted and rejected maps can be deleted for good, and no others', async () => {
  const { ids: [ann], maps: s } = await club('Ann'), a = s.publish(ann, { key: key(1), map: named(oneFloor('map:5'), 'Yard') }), b = s.publish(ann, { key: key(2), map: named(twoFloors('map:6'), 'Attic') });
  for (const id of ['dust2', a.id, 'nope', null]) assert.throws(() => s.erase(id), /Only deleted|gone/); s.remove('dust2'); s.erase('dust2'); assert.deepEqual([s.all().altered, s.shared().gone], [[], ['dust2']]); for (const f of [() => s.restore('dust2', false), () => s.restore('dust2', true), () => s.erase('dust2')]) assert.throws(f, /gone|Only deleted/);
  s.decide(a.id, false, 'No.', a.sent); s.erase(a.id); assert.deepEqual(s.mine(ann).map((q) => q.key), [key(2)]);
  // Rejecting a new version and deleting that one leaves the accepted version in the game.
  s.decide(b.id, true, '', b.sent); const again = s.publish(ann, { key: key(2), map: named(threeFloors('map:6'), 'Attic 2') }); s.decide(again.id, false, '', again.sent); s.erase(b.id); assert.deepEqual([s.shared().maps[0].name, s.mine(ann)[0].state], ['Attic', 'accepted']);
});
test('an account keeps the language its player chose, on every device', async () => {
  const api = gameApi(dir()), srv = createServer(api).listen(0, '127.0.0.1'); open.push(api); await new Promise((ok) => srv.once('listening', ok)); const at = `http://127.0.0.1:${(srv.address() as { port: number }).port}/api/`;
  const call = async (path: string, body?: unknown, who = '') => { const r = await fetch(at + path, { ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }), headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(who && { cookie: who }) } }); return { code: r.status, out: (await r.json()) as any, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] }; };
  const speaks = async (who: string) => (await call('me', undefined, who)).out.user.lang;
  try {
    const plain = await call('account/register', { name: 'Ann', password: PASS }), br = await call('account/register', { name: 'Bia', password: PASS, lang: 'pt' }), odd = await call('account/register', { name: 'Odd', password: PASS, lang: 'xx' }); assert.deepEqual([plain, br, odd].map((r) => r.out.user.lang), ['en', 'pt', 'en']); assert.equal(await speaks(br.cookie), 'pt');
    assert.equal((await call('account/language', { lang: 'pt' }, plain.cookie)).code, 200); assert.equal(await speaks(plain.cookie), 'pt'); assert.equal((await call('account/language', { lang: 'xx' }, plain.cookie)).code, 400); assert.equal((await call('account/language', { lang: 'en' })).code, 401);
    // Signing in elsewhere keeps it, unless they picked one on that page.
    assert.equal((await call('account/login', { name: 'Ann', password: PASS })).out.user.lang, 'pt'); assert.equal((await call('account/login', { name: 'Ann', password: PASS, lang: 'en' })).out.user.lang, 'en'); assert.equal(await speaks(plain.cookie), 'en'); assert.equal(await speaks(br.cookie), 'pt');
  } finally { srv.close(); }
});
test('only the first account can wipe the game, with its password, and it keeps itself and the official maps', async () => {
  const d = dir(), api = gameApi(d), srv = createServer(api).listen(0, '127.0.0.1'); open.push(api); await new Promise((ok) => srv.once('listening', ok)); const at = `http://127.0.0.1:${(srv.address() as { port: number }).port}/api/`;
  const call = async (path: string, body?: unknown, who = '') => { const r = await fetch(at + path, { ...(body !== undefined && { method: 'POST', body: (body instanceof Uint8Array ? body : JSON.stringify(body)) as string }), headers: { ...(body !== undefined && { 'content-type': body instanceof Uint8Array ? 'application/gzip' : 'application/json' }), ...(who && { cookie: who }) } }); return { code: r.status, out: (await r.json()) as any, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] }; };
  try {
    const [boss, ann, bob] = await Promise.all([0]).then(async () => { const l: string[] = []; for (const name of ['Boss', 'Ann', 'Bob']) l.push((await call('account/register', { name, password: PASS })).cookie); return l; }); const ids = (await call('admin/players?find=&from=0', undefined, boss)).out.players.map((p: any) => p.id);
    for (const [i, who] of [boss, ann, bob].entries()) { const six = (await call('club/ideas', undefined, who)).out; assert.equal((await call('club', { name: `Squad ${i}`, tag: `SQ${i}`, color: '#1f5fa8', players: six }, who)).code, 200); assert.equal((await call('career?rev=0&mark=a', pack(C.newCareer(`Squad ${i}`, 'SQ', '#1f5fa8', i)), who)).code, 200); }
    const rivals = (await call('club/rivals', undefined, ann)).out; assert.equal((await call('club/challenge', { id: rivals[0].id, ban: '', rev: rev() }, ann)).code, 200);
    const yard = (await call('maps/publish', { key: key(1), map: named(oneFloor('map:5'), 'Yard') }, ann)).out, attic = (await call('maps/publish', { key: key(1), map: named(twoFloors('map:6'), 'Attic') }, bob)).out; await call('admin/decide', { id: yard.id, mark: yard.sent, accept: true, official: true }, boss); await call('admin/decide', { id: attic.id, mark: attic.sent, accept: true, official: false }, boss);
    await call('admin/player', { id: ids[1], admin: true }, boss); assert.equal((await call('admin/wipe', { password: PASS }, bob)).code, 403); assert.equal((await call('admin/wipe', { password: PASS }, ann)).code, 403); assert.equal((await call('admin/wipe', { password: 'wrong one' }, boss)).code, 400); assert.equal((await call('admin/players?find=&from=0', undefined, boss)).out.total, 3);
    assert.equal((await call('admin/wipe', { password: PASS }, boss)).code, 200);
    const left = (await call('admin/players?find=&from=0', undefined, boss)).out; assert.deepEqual(left.players.map((p: any) => [p.name, p.role]), [['Boss', 'owner']]); assert.equal((await call('me', undefined, ann)).out.user, null); assert.deepEqual([(await call('club', undefined, boss)).out, (await call('career', undefined, boss)).out.career], [{ club: null }, null]);
    assert.deepEqual((await call('maps', undefined, boss)).out.maps.map((m: any) => [m.name, m.official]), [['Yard', true]]); const file = readdirSync(join(d, 'backups')).find((f) => f.startsWith('before-wipe-'))!, old = new DatabaseSync(join(d, 'backups', file)), now = new DatabaseSync(join(d, 'game.db')), n = (q: DatabaseSync, t: string) => Number(q.prepare(`SELECT count(*) n FROM ${t}`).get()!.n);
    try { assert.deepEqual(['users', 'clubs', 'players', 'matches', 'maps'].map((t) => [n(old, t), n(now, t)]), [[3, 1], [3, 0], [18, 0], [1, 0], [2, 1]]); } finally { old.close(); now.close(); }
    // Whoever comes next is an ordinary player, and old names are free again.
    const ann2 = (await call('account/register', { name: 'Ann', password: PASS })).cookie; assert.equal((await call('me', undefined, ann2)).out.user.admin, false); assert.equal((await call('club', { name: 'Squad 0', tag: 'SQ0', color: '#1f5fa8', players: (await call('club/ideas', undefined, ann2)).out }, ann2)).code, 200);
  } finally { srv.close(); }
});
test('an admin puts the maps in another order, for everyone', async () => {
  const { ids: [ann], maps: s } = await club('Ann'), c = C.newCareer('Test', 'TST', '#1f5fa8', 5), seen = () => { C.setShared(s.shared()); C.syncMaps(c); return pool().map((a) => a.id); }; assert.deepEqual(seen(), ['dust2', 'inferno', 'nuke', 'train', 'nuke2']);
  const def = named(oneFloor('map:5'), 'Yard'), a = s.publish(ann, { key: key(1), map: def }); s.decide(a.id, true, '', a.sent, true); s.arrange(['train', a.id, 'dust2', 'inferno', 'nuke', 'nuke2']); assert.deepEqual(seen(), ['train', `pub:${a.id}`, 'dust2', 'inferno', 'nuke', 'nuke2']);
  // The maker plays it under another id, in the same place.
  c.custom.push({ ...def, id: 'map:5', custom: true, key: key(1), pub: a.id }); assert.deepEqual(seen(), ['train', 'map:5', 'dust2', 'inferno', 'nuke', 'nuke2']); c.custom.length = 0;
  // What is not in the list keeps its place, and what makes no sense is ignored.
  s.turn('dust2', false); s.arrange(['nuke', 'inferno', 'nuke', 'nope', 99, null, a.id, 'train']); s.turn('dust2', true); assert.deepEqual(seen(), ['nuke', 'inferno', 'dust2', `pub:${a.id}`, 'train', 'nuke2']); assert.throws(() => s.arrange('nuke'), /not an order/);
  const b = s.publish(ann, { key: key(2), map: named(oneFloor('map:6'), 'Dock') }); s.decide(b.id, true, '', b.sent); assert.equal(seen().at(-1), `pub:${b.id}`, 'a new map comes last'); s.remove(a.id); s.remove('nuke'); assert.deepEqual(seen(), ['inferno', 'dust2', 'train', 'nuke2', `pub:${b.id}`]); s.restore('nuke', false); assert.equal(seen()[0], 'nuke', 'a map that comes back has its old place');
  C.setShared({ off: [], maps: [] }); C.syncMaps(c);
});
test('the copy of whoever made an official map follows what an admin changes', () => {
  const c = C.newCareer('Test', 'TST', '#1f5fa8', 5), mine = named(oneFloor('map:1'), 'Yard'), as = (about: string) => { const m = { ...mine, about }; return { off: [], maps: [{ ...bare(m), id: 'pub:2', official: true, mark: mark(m) }] }; };
  C.saveMap(c, { ...mine, about: 'One.', pub: 2, key: key(1) }); C.setShared(as('One.')); C.syncMaps(c); C.setShared(as('Two.')); C.syncMaps(c); assert.deepEqual([c.custom.length, c.custom[0].id, c.custom[0].about, c.custom[0].key, [...C.official].join()], [1, 'map:1', 'Two.', key(1), 'map:1']); assert.ok(!TRAINING.has('map:1') && !ARENA.has('pub:2'));
  // Once they changed it themselves, it stays theirs.
  C.saveMap(c, { ...c.custom[0], about: 'Mine.' }); C.setShared(as('Three.')); C.syncMaps(c); assert.equal(c.custom[0].about, 'Mine.'); assert.deepEqual([...C.official], ['pub:2']); C.setShared({ off: [], maps: [] }); C.deleteMap(c, 'map:1');
});
test('a database from before official maps catches up, and keeps its maps', async () => {
  const { d, db, ids: [ann], maps: s } = await club('Ann'), a = s.publish(ann, { key: key(1), map: oneFloor('map:1') }); s.decide(a.id, true, '', a.sent); const was = s.shared(); db.exec('ALTER TABLE maps DROP COLUMN official; DROP TABLE matches; DROP TABLE players; DROP TABLE clubs; DROP TABLE map_order; DROP TABLE altered; ALTER TABLE users DROP COLUMN lang; PRAGMA user_version = 1');
  const now = mapStore(base(d)); assert.deepEqual(now.shared(), was); now.official(a.id, true); assert.equal(now.shared().maps[0].official, true);
});
test('an older database gets the routes of its maps worked out again, except those chosen by hand', async () => {
  const { d, db, ids: [ann], maps: s } = await club('Ann'), good = twoFloors('map:1'), off = { ...good, lanes: { ...good.lanes, B: [good.atk, good.atk, good.atk] } }, put = (n: number, map: ArenaDef) => { const a = s.publish(ann, { key: key(n), map }); s.decide(a.id, true, '', a.sent); };
  put(1, off); put(2, { ...off, tuned: true }); put(3, oneFloor('map:3')); const was = s.shared().maps; db.exec('PRAGMA user_version = 9');
  const now = mapStore(base(d)).shared().maps; assert.deepEqual(now[0].lanes, bare(good).lanes); assert.equal(now[0].mark, mark(good)); assert.equal(now[0].cells, was[0].cells); assert.deepEqual(now.slice(1), was.slice(1));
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
    assert.deepEqual((await call('me')).out, { user: null, first: true }); for (const p of ['career', 'ranking', 'club', 'club/ideas', 'club/rivals', 'club/match', 'market', 'maps', 'admin/maps', 'admin/players']) assert.equal((await call(p)).code, 401, p);
    const boss = await join('Boss'), ann = await join('Ann'); assert.equal((await call('me', undefined, boss)).out.user.admin, true); assert.deepEqual([(await call('me', undefined, ann)).out.user.name, (await call('me')).out.first], ['Ann', false]);
    const { id } = (await call('me', undefined, ann)).out.user, c = C.newCareer('Harbour', 'HBR', '#1f5fa8', 5); assert.deepEqual((await call('career?rev=0&mark=a', pack(c), ann)).out, { rev: 1 }); assert.equal((await call('career?rev=0&mark=a', pack(c), ann)).code, 409); assert.equal((await call('career', undefined, ann)).out.career, JSON.stringify(c)); assert.equal((await call('career', undefined, boss)).out.career, null); assert.deepEqual((await call('club', undefined, ann)).out, { club: null }); assert.equal((await call('club/rivals', undefined, ann)).code, 400); const six = (await call('club/ideas', undefined, ann)).out; assert.equal((await call('club', { name: 'Harbour', tag: 'HBR', color: '#1f5fa8', players: six }, ann)).out.players.length, 6); assert.equal((await call('club', { name: 'Copy', tag: 'CPY', color: '#1f5fa8', players: six }, boss)).code, 409); assert.deepEqual((await call('ranking', undefined, boss)).out.map((e: any) => [e.by, e.team.name]), [['Ann', 'Harbour']]); assert.equal((await call('market/buy', { id: 1, price: 1 }, ann)).code, 409); assert.equal((await call('club/challenge', { id: 1, rev: rev() }, ann)).code, 400);
    const s = (await call('maps/publish', { key: key(1), map: oneFloor('map:1') }, ann)).out; assert.equal(s.state, 'waiting'); assert.equal((await call('maps', undefined, ann)).out.mine.length, 1); assert.ok(!('waiting' in (await call('maps', undefined, ann)).out)); assert.deepEqual([(await call('maps', undefined, boss)).out.waiting, (await call('maps', undefined, boss)).out.mine], [1, []]);
    for (const [p, b] of [['admin/maps'], ['admin/players'], ['admin/decide', { id: 1, accept: true, mark: s.sent }], ['admin/turn', { id: 'inferno', on: false }], ['admin/official', { id: 1, on: true }], ['admin/change', { id: 'dust2', map: {}, mark: '' }], ['admin/remove', { id: 'dust2' }], ['admin/restore', { id: 'dust2' }], ['admin/order', { ids: ['train'] }], ['admin/player', { id, admin: true }], ['admin/password', { id }]] as [string, object?][]) assert.equal((await call(p, b, ann)).code, 403, p);
    assert.equal((await call('admin/decide', { id: 1, accept: true, mark: s.sent }, boss)).out.rows[0].state, 'accepted'); assert.equal((await call('maps', undefined, ann)).out.maps[0].by, 'Ann'); assert.equal((await call('admin/official', { id: 1, on: true }, boss)).out.rows[0].official, true); assert.equal((await call('maps', undefined, ann)).out.maps[0].by, undefined); assert.equal((await call('admin/player', { id, admin: true }, boss)).code, 200); assert.equal((await call('admin/maps', undefined, ann)).code, 200);
    // A page from before an update cannot start a match that it could not show.
    for (const old of [undefined, 'old']) assert.equal((await call('club/challenge', { id: 1, ban: '', rev: old }, ann)).code, 426);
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
