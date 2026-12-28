import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA, ARENAS, autoLayout, isArenaDef, isOpen, pool, problems, type ArenaDef } from '../src/engine/maps.ts';
import { PRESETS, rngFrom, type Tactic } from '../src/engine/types.ts';
import { GUNS, Match } from '../src/engine/match.ts';
import * as C from '../src/engine/career.ts';

const start = () => C.newCareer('Test Five', 'TST', '#1f5fa8', 3);
const own = (c: C.Career, patch: Partial<Tactic>): Tactic => ({ ...structuredClone(PRESETS.find((t) => t.map === 'coldstack' && t.side === 'atk')!), id: `own:${c.nextId++}`, name: 'Mine', own: true, ...patch });
const copyOf = (id: string): ArenaDef => { const { open: _, ...d } = structuredClone(ARENA.get(id)!); return { ...d, id: 'map:1', name: 'Mine', custom: true }; };

test('planned grenades are bought, thrown and take effect', () => {
  const c = start(), at = ARENA.get('coldstack')!.lanes.A[2];
  const m = C.practice(c, own(c, { nades: [{ slot: 0, kind: 'smoke', at, when: 5 }, { slot: 0, kind: 'molotov', at, when: 12 }] }));
  const kinds = new Set<string>();
  for (let i = 0; i < 350 && m.round === 0; i++) { m.step(); for (const b of m.blasts) if (b.kind !== 'charge') kinds.add(b.kind); }
  assert.ok(kinds.has('smoke'), [...kinds].join());
});
test('all guns and grenades see use, and nobody ends below zero health', () => {
  const c = start(), guns = new Set<string>(), blasts = new Set<string>();
  for (const a of ARENAS) { c.plan = {}; const m = C.buildMatch(c, a.id); while (m.step()) { for (const f of m.f) { guns.add(f.gun.id); assert.ok(f.hp >= 0 && f.hp <= 100 && f.nades.length <= 4 && f.money >= 0); if (f.hp > 0) assert.ok(isOpen(a, f.x, f.y, f.z), `${a.name} inside a wall`); } for (const b of m.blasts) blasts.add(b.kind); } }
  for (const g of ['ak47', 'm4a1', 'awp', 'usp', 'glock']) assert.ok(guns.has(g), g);
  for (const b of ['smoke', 'flash', 'he', 'molotov']) assert.ok(blasts.has(b), b);
  assert.ok(Object.keys(GUNS).length === 16);
});
test('waiting at a route point delays that player', () => {
  const c = start(), t = own(c, { tempo: 'fast' }), slow = structuredClone(t); slow.paths[0][0].w = 10;
  const after = (x: Tactic) => { const m = new Match('coldstack', C.practice(c, x).sides, rngFrom({ s: 4 }), 0); for (let i = 0; i < 80; i++) m.step(); return m.f[0].leg; };
  assert.ok(after(slow) < after(t));
});
test('a custom map can be added, played, edited, saved and deleted', () => {
  let c = start(); const d = autoLayout({ ...copyOf('oldquarter'), lanes: {} as any, holds: {} as any });
  assert.deepEqual(problems(d), []); assert.ok(isArenaDef(d));
  C.saveMap(c, d); assert.ok(ARENA.has('map:1')); assert.ok(!pool().some((a) => a.id === 'map:1'), 'your own map is for training'); for (let i = 0; i < 30; i++) assert.notEqual(C.draftMap(c, ARENAS[i % 3].id).map, 'map:1');
  c.tactics.push({ ...own(c, {}), map: 'map:1' });
  const m = C.buildMatch(c, 'map:1'); m.skip(true); assert.ok(m.over);
  c = C.parseSave(JSON.stringify(c)); assert.ok(ARENA.has('map:1'), 'survives a reload');
  C.saveMap(c, { ...d, cells: '0'.repeat(d.cells.length) }); assert.ok(!ARENA.has('map:1'), 'a broken map cannot be used at all'); C.saveMap(c, d);
  C.deleteMap(c, 'map:1'); assert.equal(c.tactics.length, 0); assert.equal(ARENAS.length, 7);
});
test('map problems are explained', () => {
  const d = copyOf('saltmarket');
  assert.match(problems({ ...d, atk: { x: 0.5, y: 0.5 } })[0], /T spawn/);
  assert.match(problems({ ...d, sites: { A: d.sites.A, B: d.sites.A } }).join(), /overlap/);
  assert.equal(isArenaDef({ ...d, cells: 'x' }), false);
});
test('older saves without grenades or maps still load', () => {
  const c: any = start(); c.tactics.push(own(c, {})); delete c.custom; delete c.tactics[0].nades;
  const r = C.parseSave(JSON.stringify(c)); assert.deepEqual(r.custom, []); assert.deepEqual(r.tactics[0].nades, []);
});
