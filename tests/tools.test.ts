import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA, ARENAS, autoLayout, clear, dist, isArenaDef, isOpen, pool, problems, siteCentre, snap, type ArenaDef } from '../src/engine/maps.ts';
import { PRESETS, rngFrom, type Tactic } from '../src/engine/types.ts';
import { GUNS, Match, handOut } from '../src/engine/match.ts';
import * as C from '../src/engine/career.ts';

const start = () => C.newCareer('Test Five', 'TST', '#1f5fa8', 3);
const own = (c: C.Career, patch: Partial<Tactic>): Tactic => ({ ...structuredClone(PRESETS.find((t) => t.map === 'inferno' && t.side === 'atk')!), id: `own:${c.nextId++}`, name: 'Mine', own: true, ...patch });
const copyOf = (id: string): ArenaDef => { const { open: _, ...d } = structuredClone(ARENA.get(id)!); return { ...d, id: 'map:1', name: 'Mine', custom: true }; };

test('planned grenades are bought, thrown and take effect', () => {
  const c = start(), at = ARENA.get('inferno')!.lanes.A[2];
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
  const after = (x: Tactic) => { const m = new Match('inferno', C.practice(c, x).sides, rngFrom({ s: 4 }), 0); for (let i = 0; i < 80; i++) m.step(); return m.f[0].leg; };
  assert.ok(after(slow) < after(t));
});
test('after the plant, players hold where the plan says, and the others find a spot themselves', () => {
  const c = start(), a = ARENA.get('inferno')!; let seen = 0, defused = 0;
  for (let s = 1; s < 40 && seen < 6; s++) {
    const t = own(c, { tempo: 'fast' }), spots = a.holds[t.site].map((q) => snap(a, q)).slice(0, 2).reverse(); C.setAfter(t, 1, spots[0]); C.setAfter(t, 3, spots[1]);
    const m = new Match('inferno', C.practice(c, t).sides, rngFrom({ s }), 0); let there = 0; while (m.round === 0 && m.phase !== 'end' && m.step()) if (m.phase === 'set') for (const f of m.f) if (f.team === 0 && f.hp > 0 && f.post) {
      if (f.slot === 1 || f.slot === 3) { assert.ok(dist(f.post, spots[f.slot === 1 ? 0 : 1]) < 0.01); if (dist(f, f.post) < 0.5) there = 1; } else assert.ok(spots.every((q) => dist(q, f.post!) >= 1), 'nobody else takes a chosen spot'); }
    seen += there; defused++;
  }
  assert.ok(seen >= 6, `stood on a chosen spot in ${seen} of ${defused} rounds`);
});
test('a player finishes the route you drew after the plant, with its waits, before guarding the bomb', () => {
  const c = start(), a = ARENA.get('inferno')!, t = own(c, { tempo: 'fast', site: 'A' }), far = snap(a, a.lanes.B[1] ?? a.lanes.B[0]), end = snap(a, a.lanes.B[0]), LURK = 1; t.paths[LURK] = [{ ...far, w: 20 }, end];
  const watch = (t: Tactic) => { let waited = 0, broke = 0, reached = 0, plants = 0; for (let s = 1; s < 90 && plants < 12; s++) { const m = new Match('inferno', C.practice(c, t).sides, rngFrom({ s }), 0); let set = false, legs = 0;
    while (m.round === 0 && m.phase !== 'end' && m.step()) { const f = m.f.find((q) => q.team === 0 && q.slot === LURK)!; if (m.phase !== 'set' || f.hp <= 0) continue; if (!set) { set = true; legs = f.leg; if (legs < 2) plants++; } if (legs < 2) { if (f.leg === 0 && m.t < f.wait && dist(f, far) < 1.3) waited++; if (f.leg < 2 && f.post) broke++; if (f.leg === 2) reached = 1; } } }
    return { waited, broke, reached, plants }; };
  const drawn = watch(t); assert.ok(drawn.plants >= 5 && drawn.waited > 20 && drawn.broke === 0 && drawn.reached, JSON.stringify(drawn));
  C.setAfter(t, LURK, siteCentre(a, 'A')); const spot = watch(t); assert.ok(spot.broke > 0 && spot.waited < drawn.waited, 'a spot for after the plant comes first');
});
test('spots for after the plant are saved, cleaned up and taken away again', () => {
  const c = start(), t = own(c, {}), at = siteCentre(ARENA.get('inferno')!, t.site); C.setAfter(t, 4, at); assert.deepEqual(t.after, [null, null, null, null, at]); c.tactics.push(t, own(c, { after: 'x' as any }), own(c, { after: [null, { x: NaN, y: 1 }, null, null, null] }));
  const l = C.parseSave(JSON.stringify(c)).tactics; assert.deepEqual(l.map((q) => q.after), [t.after, undefined, undefined]); C.setAfter(t, 4, null); assert.ok(!('after' in t));
  // A spot nobody can walk to is ignored.
  const a = ARENA.get('inferno')!, m = new Match('inferno', C.practice(c, own(c, { after: Array(5).fill({ x: 0.5, y: 0.5 }) })).sides, rngFrom({ s: 2 }), 0); m.skip(true); assert.ok(m.over && m.f.every((f) => isOpen(a, f.x, f.y, f.z)));
});
/** Plays first rounds until the bomb went down in enough of them. Lists what the attackers threw then, and when and by whom the first throw of the plan was made. */
function throws(t: Tactic, enough = 12) {
  // A throw in the very step that finishes the plant still belongs to the time before it.
  const c = start(), out: { kind: string; since: number; to: any; bomb: any; work: number }[] = [], plan: { since: number; by: number; work: number; at: number }[] = []; let early = 0, plants = 0, held = 0;
  for (let s = 1; s < 80 && plants < enough; s++) {
    const m = new Match('inferno', C.practice(c, t).sides, rngFrom({ s }), 0), us = m.f.filter((q) => q.team === 0); for (const f of m.f) f.money = 9000; m.restock(); let set = -1, done = false; const seen = new Set<unknown>();
    while (m.round === 0 && m.phase !== 'end' && m.step()) {
      if (m.phase === 'set' && set < 0) { set = m.t; plants++; held += +us.some((f) => f.hp > 0 && f.nades.includes('molotov')); }
      const fresh = m.air.filter((b) => b.by.team === 0 && !seen.has(b)); for (const b of fresh) { seen.add(b); if (set >= 0 && m.t > set) out.push({ kind: b.kind, since: m.t - set, to: b.to, bomb: { ...m.charge, by: null }, work: m.charge.work }); }
      if (!done && us.some((f) => f.thrown.has(0))) { done = true; if (set < 0) early++; else { const now = fresh.filter((b) => b.kind === 'molotov'); plan.push({ since: m.t - set, by: now[0]?.by.slot ?? -1, work: m.charge.work, at: now.length }); } }
    }
  }
  return { out, plan, early, plants, held };
}
test('grenades for after the plant are saved until then, and thrown once at the chosen moment by whoever can', () => {
  const c = start(), at = snap(ARENA.get('inferno')!, ARENA.get('inferno')!.lanes.A.at(-1)!), plan = (when: any) => own(c, { tempo: 'fast', site: 'A', nades: [{ slot: 0, kind: 'molotov', at, when }] });
  const now = throws(plan('plant'), 20), wait = throws(plan('plant10')), long = throws(plan('plant30'), 20), def = throws(plan('defuse'));
  for (const l of [now, wait, long, def]) { assert.equal(l.early, 0, 'never before the plant'); assert.ok(l.held >= l.plants * 0.9, 'someone still carries one when the bomb goes down'); assert.ok(l.plan.every((p) => p.at === 1 && p.by >= 0), 'one player throws it'); }
  assert.ok(now.plan.length >= now.plants * 0.85 && now.plan.filter((p) => p.since < 3).length > now.plants / 2); assert.ok(new Set(now.plan.map((p) => p.by)).size > 1, 'not always the same player');
  assert.ok(wait.plan.length > 0 && wait.plan.every((p) => p.since > 9.8)); assert.ok(long.plan.every((p) => p.since > 29.8)); assert.ok(def.plan.every((p) => p.work > 0.4));
});
test('grenades for after the plant go to players with room, and to the one you pick', () => {
  const c = start(), a = ARENA.get('inferno')!, at = snap(a, a.lanes.A.at(-1)!), roles = ['Entry', 'AWP', 'Support', 'Lurker', 'Captain'] as const, smoke = (slot: number, when: any, by?: number) => ({ slot, kind: 'smoke' as const, at, when, ...(by !== undefined && { by }) }), who = (nades: Tactic['nades']) => handOut(a, own(c, { site: 'A', nades }), [...roles]).who;
  const one = who([smoke(0, 'go'), smoke(0, 'plant')]); assert.equal(one[0], 0); assert.ok(one[1] > 0, 'somebody else has to bring the second smoke');
  assert.equal(who([...[0, 1, 2, 3, 4].map((s) => smoke(s, 'go')), smoke(0, 'plant')])[5], -1, 'five smokes is all a team can carry');
  assert.deepEqual([0, 1, 2, 3, 4].map((k) => who([smoke(0, 'plant', k)])[0]), [0, 1, 2, 3, 4]); assert.notEqual(who([smoke(3, 'go'), smoke(0, 'plant', 3)])[1], 3);
  assert.deepEqual(who([smoke(0, 'plant'), smoke(0, 'plant10', 2)])[1], 2, 'the player you pick comes first');
  // In the match a teammate only steps in when that player is dead or too far away.
  for (const by of [1, 4]) { const t = own(c, { tempo: 'fast', site: 'A', nades: [{ slot: 0, kind: 'molotov', at, when: 'plant', by }] }); let mine = 0;
    for (let s = 1; s < 150 && mine < 5; s++) { const m = new Match('inferno', C.practice(c, t).sides, rngFrom({ s }), 0), us = m.f.filter((f) => f.team === 0), pick = us[by]; for (const f of m.f) f.money = 9000; m.restock();
      while (m.round === 0 && m.phase !== 'end' && m.step()) if (us.some((f) => f.thrown.has(0))) { const by2 = m.air.find((q) => q.by.team === 0 && q.kind === 'molotov' && m.t - q.t0 < 0.01)!.by; if (by2 === pick) mine++; else assert.ok(pick.hp <= 0 || dist(pick, at) > 20, `seed ${s}: ${by2.slot} threw it, not ${by}`); break; } }
    assert.equal(mine, 5); }
});
test('two of the same grenade on one spot after the plant are thrown one after the other', () => {
  const c = start(), at = snap(ARENA.get('inferno')!, ARENA.get('inferno')!.lanes.A.at(-1)!), t = own(c, { tempo: 'fast', site: 'A', nades: [0, 1].map((slot) => ({ slot, kind: 'molotov' as const, at, when: 'plant' as const })) }); let both = 0;
  for (let s = 1; s < 40 && both < 4; s++) { const m = new Match('inferno', C.practice(c, t).sides, rngFrom({ s }), 0), when = [0, 0]; for (const f of m.f) f.money = 9000; m.restock(); while (m.round === 0 && m.phase !== 'end' && m.step()) for (const i of [0, 1]) if (!when[i] && m.f.some((f) => f.team === 0 && f.thrown.has(i))) when[i] = m.t; if (when[0] && when[1]) { both++; assert.ok(Math.abs(when[1] - when[0]) > 6, 'the second waits for the first to burn out'); } }
  assert.ok(both > 0);
});
test('nobody wastes grenades on a site that a teammate can see is empty, or on a spot that has one already', () => {
  const c = start(); let all = 0, waste = 0, twice = 0;
  for (const map of ['dust2', 'inferno', 'nuke', 'train']) { const m = new Match(map, C.practice(c, PRESETS.find((t) => t.map === map && t.side === 'atk' && !t.eco)!).sides, rngFrom({ s: 5 }), 0), seen = new Set<unknown>(); let last: typeof m.air = [];
    while (!m.over && m.step()) { if (m.t < 0.1) last = []; for (const b of m.air) if (!seen.has(b)) { seen.add(b); twice += +last.some((q) => q.by !== b.by && q.by.team === b.by.team && q.kind === b.kind && b.t0 - q.t0 < 2 && dist(q.to, b.to) < 2); last.push(b); if (b.by.team !== m.attackers || m.phase !== 'live') continue; all++; const mates = m.f.filter((x) => x.team === b.by.team && x.hp > 0), foes = m.f.filter((x) => x.team !== b.by.team && x.hp > 0); waste += +(mates.some((x) => dist(x, b.to) < 16 && clear(m.arena, x, b.to)) && !foes.some((e) => dist(e, b.to) < 7)); } } }
  assert.ok(all > 100 && waste < all * 0.16, `${waste} of ${all}`); assert.ok(twice < all * 0.03, `${twice} of ${all}`);
});
test('leftover grenades can be saved for whoever defuses', () => {
  const c = start(), t = own(c, { tempo: 'fast' }); C.setKeep(t, true); assert.deepEqual(t.keep, [true, true, true, true, true]); const { out, plants } = throws(t, 20); assert.ok(plants >= 10); assert.ok(out.every((b) => b.work > 0.4 && dist(b.to, b.bomb) < 3), JSON.stringify(out)); const free = throws(own(c, { tempo: 'fast' }), 20); assert.ok(free.out.some((b) => !(b.work > 0.4)), 'others still use them freely'); C.setKeep(t, false); assert.ok(!('keep' in t)); c.tactics.push({ ...t, keep: [false, true, false, false, false] }); assert.deepEqual(C.parseSave(JSON.stringify(c)).tactics.at(-1)!.keep, Array(5).fill(true), 'older plans had it for each player');
});
test('a custom map can be added, played, edited, saved and deleted', () => {
  let c = start(); const d = autoLayout({ ...copyOf('inferno'), lanes: {} as any, holds: {} as any });
  assert.deepEqual(problems(d), []); assert.ok(isArenaDef(d));
  C.saveMap(c, d); assert.ok(ARENA.has('map:1')); assert.ok(!pool().some((a) => a.id === 'map:1'), 'your own map is for training'); for (let i = 0; i < 30; i++) assert.notEqual(C.draftMap(c, ARENAS[i % ARENAS.length].id).map, 'map:1');
  c.tactics.push({ ...own(c, {}), map: 'map:1' });
  const m = C.buildMatch(c, 'map:1'); m.skip(true); assert.ok(m.over);
  c = C.parseSave(JSON.stringify(c)); assert.ok(ARENA.has('map:1'), 'survives a reload');
  C.saveMap(c, { ...d, cells: '0'.repeat(d.cells.length) }); assert.ok(!ARENA.has('map:1'), 'a broken map cannot be used at all'); C.saveMap(c, d);
  C.deleteMap(c, 'map:1'); assert.equal(c.tactics.length, 0); assert.equal(ARENAS.length, 5);
});
test('map problems are explained', () => {
  const d = copyOf('dust2');
  assert.match(problems({ ...d, atk: { x: 0.5, y: 0.5 } })[0], /T spawn/);
  assert.match(problems({ ...d, sites: { A: d.sites.A, B: d.sites.A } }).join(), /overlap/);
  assert.equal(isArenaDef({ ...d, cells: 'x' }), false);
});
test('older saves without grenades or maps still load', () => {
  const c: any = start(); c.tactics.push(own(c, {})); delete c.custom; delete c.tactics[0].nades;
  const r = C.parseSave(JSON.stringify(c)); assert.deepEqual(r.custom, []); assert.deepEqual(r.tactics[0].nades, []);
});
