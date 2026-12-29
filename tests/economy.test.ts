import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA, clear, dist } from '../src/engine/maps.ts';
import { rngFrom } from '../src/engine/types.ts';
import { DT, Match, inHand, type Fighter } from '../src/engine/match.ts';
import { DEFUSE, GUNS, NADE_INFO, PAY } from '../src/engine/gear.ts';
import * as C from '../src/engine/career.ts';

const c = C.newCareer('Test Five', 'TST', '#1f5fa8', 3);
const match = (seed = 1, map = 'dust2') => { const base = C.practice(c, C.tacticsFor(c, map, 'atk')[0]); for (const s of base.sides) s.buying = 'auto'; return new Match(map, base.sides, rngFrom({ s: seed }), 0); };
const team = (m: Match, t: number) => m.f.filter((f) => f.team === t);
/** Ends the round on the next tick by removing one side. */
const wipe = (m: Match, t: number) => { for (const f of team(m, t)) f.hp = 0; m.step(); };
const next = (m: Match) => { while (m.phase === 'end') m.step(); };

test('prices and pistol round money', () => {
  assert.deepEqual([GUNS.ak47.cost, GUNS.m4a1.cost, GUNS.m4a4.cost, GUNS.awp.cost, GUNS.galil.cost, GUNS.famas.cost, GUNS.mp9.cost, GUNS.mac10.cost, GUNS.deagle.cost], [2700, 2900, 2900, 4750, 1800, 1950, 1250, 1050, 700]);
  for (const f of match().f) { assert.equal(f.money + f.bought.reduce((n, b) => n + b.cost, 0), 800); assert.equal(f.main, null); assert.ok(f.side); }
});
test('loss bonus climbs to 3,400, steps down after a win, and wins pay 3,250', () => {
  const m = match(), paid: number[] = [];
  for (let i = 0; i < 5; i++) { const f = team(m, 0)[0], was = f.money; wipe(m, 0); paid.push(f.money - was); assert.equal(team(m, 1)[0].income, 3250 + (m.kills.length ? team(m, 1)[0].income - 3250 : 0)); next(m); }
  assert.deepEqual(paid, [1900, 2400, 2900, 3400, 3400]);
  wipe(m, 1); next(m); const f = team(m, 0)[0]; f.money = 0; wipe(m, 0); assert.equal(f.money, 2900);
});
test('attackers alive at time get nothing', () => {
  const m = match(), f = team(m, 0)[0], g = team(m, 0)[1], was = [f.money, g.money]; g.hp = 0; m.t = 80; m.step();
  assert.equal(m.message, 'Time ran out'); assert.equal(f.money, was[0]); assert.equal(g.money, was[1] + 1900);
});
function defuse(kit: boolean) {
  // On this map the last attacker does not walk into view before the defuse is done.
  const m = match(1, 'inferno'), d = team(m, 1)[0]; for (const f of m.f) if (f !== d && f.team === 1) f.hp = 0;
  for (const f of team(m, 0)) { const q = m.arena.atk; f.hp = f.slot ? 0 : 100; Object.assign(f, { x: q.x, y: q.y }); f.blind = 1e9; }
  const at = { x: Math.floor(d.x) + 0.5, y: Math.floor(d.y) + 0.5 }; Object.assign(d, at); d.kit = kit; d.main = null; d.nades = [];
  Object.assign(m.charge, { state: 'set', ...at, by: null, t: m.t + PAY.loss.length + 35, work: 0 }); m.phase = 'set';
  const from = m.t, was = [d.money, m.f[0].money]; while (m.phase === 'set') m.step();
  assert.equal(m.message, 'Bomb defused'); return { took: m.t - from, prize: d.money - was[0], lost: m.f[0].money - was[1] };
}
test('defusing takes 5 seconds with a kit and 10 without, and pays correctly', () => {
  const a = defuse(true), b = defuse(false);
  assert.ok(Math.abs(a.took - DEFUSE.kit) <= 0.6 && DEFUSE.kit === 5, `${a.took}`); assert.ok(Math.abs(b.took - DEFUSE.bare) <= 0.6 && DEFUSE.bare === 10, `${b.took}`);
  assert.equal(a.prize, 3500 + 300); assert.equal(a.lost, 1900 + 600);
});
test('ammo is spent, reloading throws away the magazine, and limits hold through full matches', () => {
  let reloads = 0, knives = 0, sidearms = 0, walks = 0, picks = 0;
  for (let s = 0; s < 4; s++) {
    const m = match(s + 1, ['dust2', 'inferno', 'nuke', 'dust2'][s]), before = new Map<Fighter, { spare: number; hand: unknown; main: unknown }>();
    while (m.step()) for (const f of m.f) {
      const h = inHand(f), was = before.get(f);
      assert.ok(h.mag >= 0 && h.mag <= h.gun.mag && h.spare >= 0, `${h.gun.name} ${h.mag} ${h.spare}`); assert.ok(f.side && f.money >= 0 && f.money <= PAY.max); assert.ok(!f.helmet || f.armor > 0);
      for (const k of Object.keys(NADE_INFO) as (keyof typeof NADE_INFO)[]) assert.ok(f.nades.filter((n) => n === k).length <= NADE_INFO[k].max);
      if (was && was.hand === h && h.spare < was.spare) { reloads++; assert.ok(h.mag >= h.gun.mag - 2, `${h.gun.name} ${h.mag}`); }
      if (was && f.main && was.main !== f.main && m.phase === 'live' && m.t > 1) picks++;
      if (f.hp > 0 && f.main && h === f.side && f.target) sidearms++;
      if (f.quiet && f.moving) walks++;
      before.set(f, { spare: h.spare, hand: h, main: f.main });
    }
    knives += m.kills.filter((k) => k.gun === 'knife').length;
  }
  assert.ok(reloads > 50 && sidearms > 5 && walks > 100 && picks > 1, JSON.stringify({ reloads, knives, sidearms, walks, picks }));
});
test('running is heard in range, walking is not, and a stab from behind kills', () => {
  const place = () => { const m = match(); for (const f of m.f) if (f.slot) f.hp = 0; const [a, b] = [team(m, 0)[0], team(m, 1)[0]], q = ARENA.get('dust2')!.atk; Object.assign(a, { x: q.x, y: q.y }); Object.assign(b, { x: q.x, y: q.y, moving: false }); return { m: m as any, a, b }; };
  for (const [quiet, heard] of [[false, true], [true, false]] as const) { const { m, a } = place(); a.moving = true; a.quiet = quiet; m.listen(m.f.filter((f: Fighter) => f.hp > 0)); assert.equal(m.heard[1].has(a), heard); }
  const { m, a, b } = place(); b.ang = Math.PI; a.x = b.x + 1; b.armor = 100; a.target = b; a.facing = 1; a.p.stats.nerve = 200; a.cool = 0; const was = a.money;
  for (let i = 0; i < 6 && b.hp > 0; i++) m.knife(a, b);
  assert.equal(b.hp, 0); assert.equal(a.money - was, 1500); assert.ok(DT > 0);
});
test('the dead drop their gun, a grenade and a kit, and others pick them up', () => {
  const m = match() as any, [a, b] = [team(m, 0)[0], team(m, 1)[0]], mate = team(m, 1)[1], full = (id: 'ak47' | 'm4a1' | 'p250') => ({ gun: GUNS[id], mag: 7, spare: 1 });
  Object.assign(b, { main: full('m4a1'), gun: GUNS.m4a1, nades: ['flash', 'smoke'], kit: true }); m.hurt(b, 500, a, 'ak47', false);
  assert.deepEqual(m.drops.map((d: any) => d.held?.gun.id ?? d.nade ?? (d.kit && 'kit')), ['m4a1', 'smoke', 'kit']);
  Object.assign(a, { x: b.x, y: b.y, main: null, nades: [], kit: false }); m.grab(a, 1.3);
  assert.equal(a.main!.gun.id, 'm4a1'); assert.equal(a.main!.mag, 7, 'keeps the bullets that were left'); assert.deepEqual(a.nades, ['smoke']); assert.equal(a.kit, false, 'attackers have no use for a kit');
  Object.assign(mate, { x: b.x, y: b.y, kit: false }); m.grab(mate, 1.3); assert.ok(mate.kit); assert.equal(m.drops.length, 0);
  m.drops.push({ x: a.x, y: a.y, held: full('p250'), kit: false, nade: 'smoke' }); a.main = full('ak47'); m.grab(a, 1.3);
  assert.equal(a.side.gun.id, 'p250'); assert.equal(m.drops[0].held.gun.id, 'glock', 'the old pistol is left behind'); assert.equal(m.drops[0].nade, 'smoke', 'only one smoke each');
});
test('eco tactics are used when the team saves, and only then', () => {
  const c = C.newCareer('Test Five', 'TST', '#1f5fa8', 9), mine = { ...structuredClone(C.tactic(c, 'dust2', 'atk', true)), id: 'own:1', name: 'My eco', own: true };
  assert.ok(C.tacticsFor(c, 'dust2', 'atk').every((t) => !t.eco)); assert.ok(C.tacticsFor(c, 'dust2', 'def', true).some((t) => t.name === 'Stack A'));
  c.tactics.push(mine); C.setPlan(c, 'dust2', 'atk', 'own:1', true); C.setPlan(c, 'dust2', 'def', 'dust2:Stack B', true);
  const kept = C.parseSave(JSON.stringify(c)); assert.equal(C.tactic(kept, 'dust2', 'atk', true).name, 'My eco');
  const seen = new Set<string>();
  for (let i = 0; i < 6; i++) { // several matches, so rare cases such as saved rifles come up
    const m = C.buildMatch(c, 'dust2');
    while (!m.over) { const { kind } = m.economy[0], side = m.tr === 0 ? 'atk' : 'def', eco = kind === 'Eco' || kind === 'Half buy'; assert.equal(m.sides[0][side].name, eco ? (side === 'atk' ? 'My eco' : 'Stack B') : C.tactic(c, 'dust2', side).name, kind); seen.add(String(eco)); m.skip(false); }
  }
  assert.equal(seen.size, 2);
});
/** One enemy next to a flash or some way off, alone with whoever threw it. */
function flashed(ang: number, { gap = 1, far = false, skill = 100, ally = false } = {}) {
  const at = ARENA.get('dust2')!.atk, spot = { x: Math.floor(at.x) + 0.5, y: Math.floor(at.y) + 0.5 }, m = match() as any, by = team(m, 0)[0], e = team(m, ally ? 0 : 1)[1]; for (const f of m.f) if (f !== e && f !== by) f.hp = 0;
  const d = ARENA.get('dust2')!.def; Object.assign(e, far ? { x: d.x, y: d.y } : { x: spot.x, y: spot.y + gap }, { ang }); e.p.stats.reflex = 0; m.land({ kind: 'flash', to: spot, by, skill }); return { m, e, sees: e.blind - m.t, white: e.daze - m.t };
}
test('a flash lasts as long as in Counter-Strike 2, by angle and distance, and does not go through walls', () => {
  const up = -Math.PI / 2, turn = (deg: number) => { const { sees, white } = flashed(up + (deg * Math.PI) / 180, { gap: 0.001 }); return [white, sees]; };
  // How long until the last white is gone, and until it is thin enough to see through: halfway between all white and that.
  for (const [deg, white, full] of [[0, 4.87, 1.88], [45, 4.87, 1.88], [65, 3.4, 0.45], [90, 1.95, 0.08], [170, 0.95, 0.08]]) { const [w, s] = turn(deg); assert.ok(Math.abs(w - white) < 0.01 && Math.abs(s - (white + full) / 2) < 0.01, `${deg}: ${w} ${s}`); }
  assert.ok(flashed(up, { gap: 2 }).white < flashed(up).white); assert.ok(flashed(0, { far: true }).sees <= 0);
});
test('nobody who looks at a flash stays unhurt, whoever threw it, though quick players may turn away in time', () => {
  for (const skill of [0, 40, 100]) { let hit = 0, turned = 0; for (let i = 0; i < 200; i++) { const { m, e } = flashed(-Math.PI / 2, { skill }); void m; if (e.blind > 0) hit++; if (e.daze - m.t < 1.5) turned++; } assert.equal(hit, 200); assert.ok(turned <= 200 * 0.4); }
});
test('the blind stand still until they can see, and finish what their hands were doing', () => {
  for (let seed = 1; seed < 9; seed++) {
    const m = match(seed) as any; let blind = 0; m.t = 0; for (let i = 0; i < 60; i++) m.step(); const f = team(m, m.attackers)[0], away = m.f.filter((x: Fighter) => x.team !== f.team); for (const x of away) if (x.slot) x.hp = 0; Object.assign(away[0], { x: m.arena.def.x, y: m.arena.def.y }); away[0].blind = 1e9; m.fires = [];
    f.blind = m.t + 2; f.daze = m.t + 3; const at = { x: f.x, y: f.y }, ang = f.ang; f.reload = m.t + 1;
    while (f.blind > m.t + DT) { m.step(); m.fires = []; blind++; assert.deepEqual([f.x, f.y, f.ang, f.moving, f.target], [at.x, at.y, ang, false, null]); } assert.ok(blind > 15); assert.equal(f.reload, 0, 'reloaded meanwhile');
    for (let i = 0; i < 12; i++) m.step(); assert.ok(f.x !== at.x || f.y !== at.y, 'moves on again');
  }
});
test('whoever throws a flash steps out behind it, and a kill on a blind player is noted', () => {
  const run = (seed: number, peek: boolean) => {
    const m = match(seed) as any, a = m.arena, [f, e] = [team(m, m.attackers)[0], team(m, 1 - m.attackers)[0]], spot = a.holds.A[0]; for (const x of m.f) if (x !== f && x !== e) x.hp = 0; m.lob = () => false; if (!peek) m.followUp = () => {};
    Object.assign(e, { x: spot.x, y: spot.y, z: spot.z ?? 0 }); let from: any = null;
    for (let y = 0; y < a.h && !from; y++) for (let x = 0; x < a.w && !from; x++) { const q = { x: x + 0.5, y: y + 0.5, z: e.z }; if (!a.open[q.z * a.w * a.h + y * a.w + x] || dist(q, e) > 11 || dist(q, e) < 6 || clear(a, q, e)) continue; Object.assign(f, q); const v = m.view(f, e); if (v && dist(v, q) > 1.5 && dist(v, q) < 4) from = q; }
    assert.ok(from, 'there is a corner to throw from'); e.ang = Math.atan2(from.y - e.y, from.x - e.x); const act = m.act.bind(m); m.act = (x: Fighter) => { if (x !== e) act(x); }; f.nades = ['flash']; m.toss(f, 'flash', { x: e.x, y: e.y, z: e.z });
    let saw = false, hit = false; for (let i = 0; i < 80 && e.hp > 0 && m.phase === 'live'; i++) { m.step(); if (e.blind > m.t) { hit = true; saw ||= f.target === e; } } return { hit, saw, kill: m.kills[0] };
  };
  const seeds = Array.from({ length: 80 }, (_, i) => i + 1), on = seeds.map((s) => run(s, true)), off = seeds.map((s) => run(s, false)), n = (l: typeof on) => l.filter((x) => x.saw).length / l.filter((x) => x.hit).length;
  assert.ok(on.filter((x) => x.hit).length > 9 && n(on) > 0.8 && n(off) < 0.3, `${n(on)} against ${n(off)}`); assert.ok(on.some((x) => x.kill?.blind));
  const m = match() as any, [f, e] = [team(m, 0)[0], team(m, 1)[0]]; m.hurt(e, 500, f, 'ak47', false); assert.equal(m.kills[0].blind, false);
});
test('fire starts at 1 and climbs to 8 a hit, five times a second, through armour, and not through walls', () => {
  const m = match() as any, [f, by] = [team(m, 1)[0], team(m, 0)[0]]; for (const x of m.f) if (x !== f && x !== by) x.hp = 0;
  m.land({ kind: 'molotov', to: { x: f.x, y: f.y }, by, skill: 50 }); m.act = () => {}; m.rules = () => {}; f.armor = 100; const at = { x: f.x, y: f.y }, lost: number[] = [];
  while (f.hp > 0) { const hp = f.hp; m.step(); Object.assign(f, at); if (f.hp < hp) lost.push(hp - f.hp); }
  assert.deepEqual(lost.slice(0, 9), [1, 3, 5, 7, 8, 8, 8, 8, 8]); assert.ok(m.t > 0); assert.equal(f.armor, 100);
  assert.ok(m.fires[0].until - m.fires[0].t === (by.team === m.tr ? 7 : 5.5));
});
test('an HE grenade does 98 at its centre, or 57 through armour', () => {
  for (const [armor, want] of [[0, 98], [100, 57]]) { const m = match() as any, f = team(m, 1)[0]; f.armor = armor; m.land({ kind: 'he', to: { x: f.x, y: f.y }, by: team(m, 0)[0], skill: 50 }); assert.equal(Math.round(100 - f.hp), want); }
});
test('players run out of fire, even in the middle of a fight', () => {
  const m = match() as any, f = team(m, 1)[0]; m.step(); m.land({ kind: 'molotov', to: { x: f.x, y: f.y }, by: team(m, 0)[0], skill: 50 }); let n = 0; while (m.burning(f) && f.hp > 0 && n++ < 40) m.step(); assert.ok(f.hp > 50 && f.hp < 100, String(f.hp)); assert.ok(n < 25);
});
