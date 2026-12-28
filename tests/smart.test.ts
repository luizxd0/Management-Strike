import test from 'node:test';
import assert from 'node:assert/strict';
import { Match, type Fighter, type Side } from '../src/engine/match.ts';
import { GUNS } from '../src/engine/gear.ts';
import { ARENA, ARENAS, clear, siteCentre, snap, walkDist } from '../src/engine/maps.ts';
import { PRESETS, ROLES, STATS, rngFrom, type Player, type Stat } from '../src/engine/types.ts';

const MAP = 'saltmarket', arena = ARENA.get(MAP)!;
const five = (v: number): Player[] => ROLES.map((role, id) => ({ id, nick: '', name: '', country: '', age: 22, role, potential: 90, energy: 100, focus: 'aim', kills: 0, deaths: 0, matches: 0, stats: Object.fromEntries(STATS.map((s) => [s, v])) as Record<Stat, number> }));
const plan = (name: string, map = MAP) => PRESETS.find((t) => t.id === `${map}:${name}`)!;
const side = (v: number, map = MAP): Side => ({ name: '', tag: '', color: '', players: five(v), know: 50, buying: 'force', atk: plan('Split A', map), def: plan('Two, one, two', map) });
const match = (v: number, seed = 3, map = MAP) => { const m = new Match(map, [side(v, map), side(v, map)], rngFrom({ s: seed }), 0); for (const f of m.f) f.money = 9000; m.restock(); return m; };

/** The bomb is down on A, every attacker is dead, and defenders stand away from it. */
function wiped(v: number, seconds = 30) {
  const m = match(v) as any, spot = snap(arena, siteCentre(arena, 'A')); m.step();
  for (const f of m.f) { f.nades = []; f.kit = false; if (f.team === 0) f.hp = 0; else { const q = snap(arena, { x: arena.def.x + f.slot * 0.6, y: arena.def.y }); Object.assign(f, { x: q.x, y: q.y, px: q.x, py: q.y }); } }
  Object.assign(m.charge, { state: 'set', by: null, x: spot.x, y: spot.y, t: m.t + seconds, work: 0 }); m.phase = 'set'; m.drops = [];
  return { m, spot, defenders: m.f.filter((f: Fighter) => f.team === 1) as Fighter[] };
}
const finish = (m: any) => { const from = m.t; while (m.phase !== 'end') m.step(); return m.t - from; };

test('with every attacker dead, one defender runs straight to the bomb and defuses', () => {
  for (const v of [40, 85]) { const { m, spot, defenders } = wiped(v), walk = Math.min(...defenders.map((f) => walkDist(arena, f, spot))); const took = finish(m); assert.equal(m.message, 'Bomb defused'); assert.ok(took < walk / 2.6 + 10 + 3, `skill ${v}: ${took.toFixed(1)} seconds for ${walk.toFixed(0)} cells`); }
});
test('the others pick up what is on the floor while it is being defused', () => {
  const { m, defenders } = wiped(60), at = snap(arena, { x: arena.def.x + 3, y: arena.def.y - 1 });
  for (const f of defenders) f.main = { gun: GUNS.mp9, mag: 30, spare: 2 }; m.drops = [{ ...at, held: { gun: GUNS.ak47, mag: 30, spare: 3 }, kit: false, nade: null }, { x: at.x + 1, y: at.y, held: null, kit: false, nade: 'smoke' }];
  finish(m); assert.equal(m.message, 'Bomb defused'); assert.ok(defenders.some((f) => f.main?.gun.id === 'ak47')); assert.ok(defenders.some((f) => f.nades.includes('smoke')));
});
test('a defuser fetches a kit on the way when that is quicker', () => {
  const { m, defenders } = wiped(70, 34), q = snap(arena, { x: arena.def.x - 1, y: arena.def.y }); m.drops = [{ ...q, held: null, kit: true, nade: null }];
  finish(m); assert.equal(m.message, 'Bomb defused'); assert.ok(defenders.some((f) => f.kit));
});
test('nobody stays for a bomb that cannot be defused in time', () => {
  const { m, spot, defenders } = wiped(60, 9); finish(m); assert.equal(m.message, 'Bomb exploded'); assert.ok(defenders.every((f) => f.hp > 0), 'they kept clear'); assert.ok(defenders.every((f) => walkDist(arena, f, spot) > 8));
});
test('better players get out of sight when a reload starts in view of an enemy', () => {
  const exposed = (v: number) => {
    let open = 0, all = 0;
    for (let i = 0; i < 140; i++) {
      const m = match(v, i * 31 + 1, ARENAS[i % ARENAS.length].id), from = new Map<Fighter, boolean>(), seen = (f: Fighter) => m.f.some((e) => e.team !== f.team && e.hp > 0 && Math.hypot(e.x - f.x, e.y - f.y) < 24 && clear(m.arena, e, f));
      while (m.phase !== 'end') { m.step(); for (const f of m.f) { if (!f.reload || f.hp <= 0) { from.delete(f); continue; } const now = seen(f); if (!from.has(f)) from.set(f, now); if (from.get(f)) { all++; open += +now; } } }
    }
    return open / all;
  };
  const low = exposed(30), high = exposed(90); assert.ok(high < low - 0.1, `in view while reloading: ${low.toFixed(2)} at skill 30, ${high.toFixed(2)} at skill 90`);
});
test('attackers go after a defuser they cannot see, at any skill', () => {
  for (const v of [35, 90]) {
    let stopped = 0, tries = 0;
    for (const { id } of ARENAS) for (const site of ['A', 'B'] as const) for (let k = 0; k < 6; k++) {
      const m = match(v, k * 13 + 5, id) as any, a = ARENA.get(id)!, spot = snap(a, siteCentre(a, site)), T = m.f[k % 5] as Fighter, D = m.f[5] as Fighter; m.step();
      for (const f of m.f) { f.nades = []; if (f !== T && f !== D) f.hp = 0; }
      // The attacker starts around a corner, within earshot.
      const hidden: { x: number; y: number }[] = []; for (let y = 1; y < 39; y++) for (let x = 1; x < 63; x++) { const q = { x: x + 0.5, y: y + 0.5 }, w = walkDist(a, q, spot); if (w > 6 && w < 12 && !clear(a, q, spot)) hidden.push(q); }
      const q = hidden[(k * 37) % hidden.length]; if (!q) continue;
      Object.assign(T, { ...q, px: q.x, py: q.y }); Object.assign(D, { x: spot.x + 0.3, y: spot.y, px: spot.x, py: spot.y, kit: false }); Object.assign(m.charge, { state: 'set', by: null, x: spot.x, y: spot.y, t: m.t + 30, work: 0 }); m.phase = 'set';
      let broke = false; tries++; while (m.phase !== 'end' && !broke) { m.step(); broke = T.target === D || D.target === T; } stopped += +broke;
    }
    assert.ok(stopped >= tries * 0.9, `skill ${v}: ${stopped} of ${tries} defuses were contested`);
  }
});
test('4Ks, aces and clutches are recorded once and for the right player', () => {
  const m = match(60) as any; m.step(); const [a, b] = [0, 1].map((t) => m.f.filter((f: Fighter) => f.team === t)), kill = (by: Fighter, who: Fighter) => m.hurt(who, 999, by, 'ak47', false);
  for (let i = 1; i < 5; i++) kill(b[0], a[i]); assert.deepEqual(m.highlights(b[0]), ['4K']); assert.deepEqual(m.alone, [5, 0]);
  for (const x of b) kill(a[0], x); m.rules(); assert.equal(m.winner, 0); assert.deepEqual(m.highlights(a[0]), ['Ace', '1v5 clutch']); assert.deepEqual(m.highlights(a[1]), []);
  const n = match(60) as any; n.step(); const [c, d] = [0, 1].map((t) => n.f.filter((f: Fighter) => f.team === t)); for (let i = 1; i < 5; i++) { n.hurt(d[i], 999, c[0], 'ak47', false); n.hurt(c[i], 999, d[0], 'ak47', false); }
  n.hurt(d[0], 999, c[0], 'ak47', false); n.rules(); assert.ok(!n.feats.some((x: any) => x.kind === 'Clutch'), 'never outnumbered when left alone with one opponent');
});
