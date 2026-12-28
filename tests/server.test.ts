import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import * as C from '../src/engine/career.ts';
import { ARENA, ARENAS, TRAINING, pool, type ArenaDef } from '../src/engine/maps.ts';
import { bare, mark } from '../src/engine/share.ts';
import { oneFloor, threeFloors, twoFloors } from '../src/engine/starters.ts';
import { mapApi, mapStore } from '../server/maps.ts';

const dirs: string[] = [], dir = () => { const d = mkdtempSync(join(tmpdir(), 'maps-')); dirs.push(d); return d; };
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, named = (d: ArenaDef, name: string): ArenaDef => ({ ...d, name });

test('a published map waits for an admin, and only an accepted one reaches other players', () => {
  const d = dir(), s = mapStore(d), one = named(oneFloor('map:5'), 'Yard'); assert.deepEqual(s.shared(), { off: [], maps: [] });
  const a = s.publish({ key: key(1), by: '  Test\nTeam ', map: { ...one, evil: '<b>', custom: true } }); assert.equal(a.state, 'waiting'); assert.equal(a.sent, mark(one)); assert.deepEqual(s.shared().maps, []);
  assert.equal(s.all().rows[0].by, 'Test Team'); assert.ok(!('evil' in s.all().rows[0].next!)); assert.ok(!JSON.stringify(s.all()).includes(key(1)), 'nobody sees the key');
  s.decide(a.id, true, ''); const [m] = s.shared().maps; assert.deepEqual([m.id, m.name, m.by, m.mark], ['pub:1', 'Yard', 'Test Team', mark(one)]); assert.ok(!JSON.stringify(s.shared()).includes(key(1)));
  assert.throws(() => s.publish({ key: key(2), by: 'Thief', map: one }), /already in the game/);
  // A new version waits, while the accepted one stays. Turning it down changes nothing in matches.
  const two = { ...one, about: 'Changed.' }; assert.equal(s.publish({ key: key(1), by: 'Test', map: two }).state, 'waiting'); assert.equal(s.shared().maps[0].mark, mark(one)); s.decide(1, false, 'Too open.\u0000'); assert.deepEqual(s.mine([key(1)]), [{ key: key(1), id: 1, state: 'rejected', note: 'Too open.', on: true, mark: mark(one), sent: mark(two) }]); assert.equal(s.shared().maps[0].mark, mark(one));
  s.decide(1, true, ''); assert.equal(s.shared().maps[0].mark, mark(two)); assert.throws(() => s.decide(1, true, ''), /nothing to decide/);
  s.publish({ key: key(3), by: 'Test', map: twoFloors('map:6') }); s.withdraw(key(3)); assert.deepEqual(s.mine([key(3)]), []); assert.throws(() => s.withdraw(key(1)), /already decided/);
  assert.deepEqual(mapStore(d).shared(), s.shared(), 'it is all still there after a restart');
});
test('maps are switched off and on, but three always stay', () => {
  const s = mapStore(dir()); assert.throws(() => s.turn('coldstack', false), /At least 3/); s.publish({ key: key(1), by: 'T', map: oneFloor('map:1') }); assert.throws(() => s.turn(1, true), /Accept that map first/); s.decide(1, true, '');
  s.turn('coldstack', false); assert.deepEqual(s.shared().off, ['coldstack']); assert.throws(() => s.turn(1, false), /At least 3/); s.turn('coldstack', true); s.turn(1, false); assert.deepEqual(s.shared(), { off: [], maps: [] }); assert.throws(() => s.turn('nope', false), /gone/);
});
test('broken maps are refused', () => {
  const s = mapStore(dir()), d = oneFloor('map:1'), no = (q: object, why: RegExp) => assert.throws(() => s.publish({ key: key(1), by: 'T', map: d, ...q }), why);
  no({ key: 'x' }, /cannot be published/); no({ map: null }, /not a map/); no({ map: { ...d, cells: '1' } }, /not a map/); no({ map: { ...d, cells: '0'.repeat(d.cells.length) } }, /not ready/); assert.equal(s.all().rows.length, 0);
  assert.deepEqual(bare(JSON.parse(JSON.stringify(threeFloors('map:2')))), JSON.parse(JSON.stringify(bare(threeFloors('map:1'))))); assert.notEqual(mark(d), mark({ ...d, atk: { ...d.atk, x: d.atk.x + 1 } }));
});
test('over the network, only someone with the password decides', async () => {
  const d = dir(), api = mapApi(d), srv = createServer(api).listen(0, '127.0.0.1'); await new Promise((ok) => srv.once('listening', ok)); const at = `http://127.0.0.1:${(srv.address() as { port: number }).port}/api/`;
  const post = async (path: string, body: unknown, token = '', type = 'application/json') => { const r = await fetch(at + path, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'content-type': type, ...(token && { authorization: `Bearer ${token}` }) } }); return [r.status, await r.json()] as [number, any]; };
  try {
    assert.equal((await post('maps/publish', { key: key(1), by: 'T', map: oneFloor('map:1') }))[0], 200); assert.deepEqual(await (await fetch(`${at}maps`)).json(), { off: [], maps: [] });
    for (const p of ['admin/maps', 'admin/decide', 'admin/turn', 'admin/logout']) for (const t of ['', 'guess']) assert.equal((await post(p, { id: 1, accept: true }, t))[0], 401, p);
    const file = join(d, 'admin-password.txt'), word = readFileSync(file, 'utf8').trim(); assert.ok(word.length >= 12); const [ok, { token }] = await post('admin/login', { password: word }); assert.equal(ok, 200);
    assert.equal((await post('admin/maps', {}, token))[1].rows.length, 1); assert.equal((await post('admin/decide', { id: 1, accept: true }, token))[1].rows[0].state, 'accepted'); assert.equal(((await (await fetch(`${at}maps`)).json()) as any).maps.length, 1); assert.equal((await post('admin/decide', { id: 9, accept: true }, token))[0], 404);
    writeFileSync(file, 'my own word\n'); assert.equal((await post('admin/login', { password: 'my own word' }))[0], 200, 'the file can be changed');
    assert.equal((await post('admin/logout', {}, token))[0], 200); assert.equal((await post('admin/maps', {}, token))[0], 401);
    for (let i = 0; i < 5; i++) assert.equal((await post('admin/login', { password: 'guess' }))[0], 401); assert.equal((await post('admin/login', { password: 'my own word' }))[0], 429, 'guessing is slowed down');
    assert.equal((await post('maps/publish', '{}', '', 'text/plain'))[0], 415); assert.equal((await post('maps/publish', '{'))[0], 400); assert.equal((await post('maps/publish', JSON.stringify({ x: 'x'.repeat(500e3) })).catch(() => [413]))[0], 413); assert.equal((await fetch(`${at}nothing`)).status, 404);
  } finally { srv.closeAllConnections(); srv.close(); }
});
test('matches use accepted maps. Your own are for training, unless yours is the accepted one', () => {
  const c = C.newCareer('Test', 'TST', '#1f5fa8', 5), mine = named(oneFloor('map:1'), 'Yard'), ids = () => pool().map((a) => a.id).slice(3), share = (d: ArenaDef, n: number) => ({ ...bare(d), id: `pub:${n}`, by: 'Else', mark: mark(d) });
  C.saveMap(c, mine); assert.deepEqual(ids(), []); assert.ok(ARENA.has('map:1') && TRAINING.has('map:1'));
  C.setShared({ off: ['coldstack'], maps: [share(twoFloors('x'), 1)] }); C.syncMaps(c); assert.deepEqual(pool().map((a) => a.id).sort(), ['oldquarter', 'pub:1', 'saltmarket']); assert.ok(ARENA.has('coldstack'), 'still there to train on');
  c.practice = 'coldstack'; C.syncMaps(c); assert.notEqual(c.practice, 'coldstack'); const drawn = new Set<string>(); for (let i = 0; i < 40; i++) drawn.add(C.draftMap(c, 'saltmarket').map); assert.ok(!drawn.has('coldstack') && !drawn.has('map:1') && drawn.size > 0, [...drawn].join());
  const m = C.buildMatch(c, 'pub:1'); m.skip(true); assert.ok(m.over);
  // Accepted just as it is, your own map is the one in matches, with the tactics you drew for it. Once you change it, the accepted version plays on.
  c.custom[0].pub = 2; C.setShared({ off: [], maps: [share(mine, 2)] }); C.syncMaps(c); assert.deepEqual(ids(), ['map:1']); assert.ok(!ARENA.has('pub:2')); C.saveMap(c, { ...c.custom[0], about: 'New.' }); assert.deepEqual(ids(), ['pub:2']); assert.ok(TRAINING.has('map:1')); assert.equal(C.parseSave(JSON.stringify(c)).custom[0].pub, 2);
  C.setShared({ off: ['coldstack', 'saltmarket'], maps: [] }); C.syncMaps(c); assert.equal(pool().length, 3, 'never fewer than three'); C.setShared({ off: [], maps: [{ ...share(mine, 3), cells: '1' }] }); C.syncMaps(c); assert.equal(pool().length, 3, 'a broken one is ignored');
  C.setShared({ off: [], maps: [] }); C.deleteMap(c, 'map:1'); assert.equal(ARENAS.length, 3);
});
