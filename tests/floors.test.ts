// Two floors, map sizes, and objects that stop feet, eyes or both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA, FLOOR, HIGH, STAIRS, WALL, autoLayout, build, layout, clear, dist, edges, free, heading, inSite, isArenaDef, isOpen, onStairs, passages, problems, sight, siteCentre, slide, snap, trace, tuck, walkDist, type ArenaDef, type Pt } from '../src/engine/maps.ts';
import { footprint, PROP, PROPS, limits, type Prop, type PropKind, leaves } from '../src/engine/props.ts';
import { carve, oneFloor, threeFloors, twoFloors } from '../src/engine/starters.ts';
import { PRESETS, ROLES, STATS, rngFrom, useMaps, type Player, type Stat } from '../src/engine/types.ts';
import { Match, type Side } from '../src/engine/match.ts';
import * as C from '../src/engine/career.ts';

const five = (): Player[] => ROLES.map((role, id) => ({ id, nick: '', name: '', country: '', role, potential: 90, focus: 'aim', kills: 0, deaths: 0, matches: 0, stats: Object.fromEntries(STATS.map((s) => [s, 60])) as Record<Stat, number> }));
const side = (map: string, atk: string): Side => ({ name: '', tag: '', color: '', players: five(), know: 50, buying: 'auto', atk: PRESETS.find((t) => t.id === `${map}:${atk}`)!, def: PRESETS.find((t) => t.id === `${map}:Two, one, two`)! });
const tunnel = twoFloors('map:1'), a = build(tunnel);
/** An empty 40 by 28 room with whatever is put in it. */
const room = (props: Prop[], cells = carve(40, 28, [FLOOR, [1, 1, 38, 26]])) => build({ ...oneFloor('map:2'), w: 40, h: 28, cells, props });
const put = (k: PropKind, x: number, y: number, a = 0, z?: number): Prop => ({ k, x, y, w: PROP[k].w, h: PROP[k].h, a, ...(z && { z }) });

test('the starting maps are ready to play', () => { for (const d of [oneFloor('map:1'), tunnel, threeFloors('map:1')]) { assert.deepEqual(problems(d), []); assert.ok(isArenaDef(JSON.parse(JSON.stringify(d)))); } });
test('spots chosen by hand stay while they fit the map, and are worked out again when they do not', () => {
  const old = ARENA.get('inferno')!, { open: _, ...rest } = structuredClone(old), d: ArenaDef = { ...rest, tuned: true }, crate = { ...d, props: [...(d.props ?? []), put('smallcrate', 20.5, 5.5)] };
  assert.deepEqual(layout(crate).holds, old.holds); const walled = { ...d, cells: [...d.cells].map((v, i) => (i === Math.floor(old.holds.A[0].y) * old.w + Math.floor(old.holds.A[0].x) ? WALL : v)).join('') }, next = layout(walled);
  assert.equal(next.tuned, undefined); assert.notDeepEqual(next.holds, old.holds); assert.deepEqual(problems(next), []);
});
test('floors only meet at the stairs', () => {
  const up = siteCentre(a, 'A'), down = siteCentre(a, 'B'); assert.deepEqual([up.x, up.y, up.z, down.z], [down.x, down.y, 0, 1]);
  assert.ok(walkDist(a, up, down) > 40, 'the way down leads round by the stairs'); assert.ok(!clear(a, up, down) && dist(up, down) >= 6);
  const way = trace(a, up, down), turn = way.findIndex((q) => q.z === 1); assert.ok(onStairs(a, way[turn]) && way.slice(turn).every((q) => q.z === 1));
  assert.ok(inSite(a, 'A', up) && !inSite(a, 'B', up) && inSite(a, 'B', down) && !inSite(a, 'A', down));
  // From the foot of the stairs the corridor above them can be seen, and the other way round.
  const foot = { x: 18.5, y: 28.5, z: 1 }, top = { x: 18.5, y: 34.5, z: 0 }; assert.ok(isOpen(a, foot.x, foot.y, 1) && isOpen(a, top.x, top.y)); assert.ok(clear(a, foot, top) && clear(a, top, foot));
  assert.ok(!clear(a, { x: 18.5, y: 24.5, z: 1 }, { x: 12.5, y: 20.5, z: 0 }), 'not through the ground');
});
test('walking step by step gets from one floor to the other', () => {
  let q: Pt = snap(a, a.atk), n = 0; const goal = siteCentre(a, 'B');
  while (dist(q, goal) > 0.6 && n++ < 400) { const h = heading(a, q, goal), l = Math.hypot(h.x - q.x, h.y - q.y) || 1, z = onStairs(a, q) ? h.z : q.z; assert.ok(free(a, { ...q, z }, h)); q = { x: q.x + ((h.x - q.x) / l) * Math.min(l, 0.5), y: q.y + ((h.y - q.y) / l) * Math.min(l, 0.5), z }; }
  assert.ok(n < 400, 'arrives');
});
test('a floor nobody can reach is reported, and so are sites that overlap on one floor', () => {
  const shut: ArenaDef = { ...tunnel, cells: tunnel.cells.replaceAll(STAIRS, FLOOR) }; assert.match(problems(shut).join(), /reach site B/); assert.match(problems({ ...shut, low: [], sites: oneFloor('x').sites }).join(), /Add stairs/); assert.match(problems({ ...tunnel, low: [] }).join(), /overlap/);
});
test('matches use both floors, and nobody walks, shoots or plants through the ground', () => {
  useMaps([tunnel]); let below = 0, planted = 0, across = 0; const map = ARENA.get('map:1')!;
  for (let s = 0; s < 4; s++) {
    const m = new Match('map:1', [side('map:1', s % 2 ? 'Split B' : 'Rush B'), side('map:1', 'Rush B')], rngFrom({ s: s + 1 })); let shots = 0;
    while (m.step()) {
      for (const f of m.f) if (f.hp > 0) { assert.ok(isOpen(map, f.x, f.y, f.z), `in a wall at ${f.x},${f.y},${f.z}`); below += f.z; }
      if (m.charge.state === 'set') { assert.equal(m.charge.z, 1); planted++; }
      for (const q of m.shots.slice(shots)) if (q.a.z !== q.b.z) across++; shots = Math.min(m.shots.length, 89);
    }
  }
  useMaps([]); assert.ok(below > 1000 && planted > 50, `${below} ${planted}`); assert.ok(across < 400, String(across));
});
test('each kind of object stops the right things', () => {
  const west = { x: 14.5, y: 14.5 }, east = { x: 26.5, y: 14.5 };
  for (const k of PROPS) { const p = put(k, 20.5, 14.5), r = room([p]), { walk, sight, cuts } = PROP[k]; if (cuts) continue; assert.equal(isOpen(r, 20.5, 14.5), walk ?? true, `${k} walk`); assert.equal(clear(r, west, east), sight ?? true, `${k} sight`); assert.ok(isArenaDef(JSON.parse(JSON.stringify({ ...oneFloor('map:2'), props: [p] })))); }
  const wall = carve(40, 28, [FLOOR, [1, 1, 38, 26]], [WALL, [20, 1, 1, 26]]);
  for (const [k, walk, sight] of [['door', true, false], ['gate', true, true], ['window', false, true]] as const) { const r = room([put(k, 20.5, 14.5, 90)], wall); assert.equal(Number.isFinite(walkDist(r, west, east)), walk, k); assert.equal(clear(r, west, east), sight, k); }
  const shut = room([put('door', 20.5, 14.5, 90)], wall); assert.ok(clear(shut, { x: 20.5, y: 14.5 }, east) && clear(shut, west, { x: 20.5, y: 14.5 }), 'someone in the doorway sees out and is seen');
});
const at0 = { x: 10.5, y: 13.5 };
/** A raised platform on the east side with a ramp up to it from the west, and a passage underneath from north to south. */
const raised = (props: Prop[] = []) => build({ ...oneFloor('map:2'), lanes: { A: [at0], M: [at0], B: [at0] }, holds: { A: [at0], M: [at0], B: [at0] }, w: 40, h: 28, atk: { x: 3.5, y: 13.5 }, def: { x: 36.5, y: 13.5 }, sites: { A: [30, 2, 8, 6], B: [30, 20, 8, 6] }, cells: carve(40, 28, [FLOOR, [1, 1, 38, 26]], [HIGH, [20, 8, 10, 12]], ['7', [16, 12, 4, 3]]), under: carve(40, 28, [FLOOR, [24, 8, 3, 12]]), props });
test('high ground is only reached by its ramp, and nobody slides over its edge', () => {
  const r = raised(), foot = { x: 10.5, y: 13.5 }, top = { x: 22.5, y: 13.5 }, side = { x: 18.5, y: 9.5 };
  assert.ok(walkDist(r, foot, top) < 12.6, 'straight up the ramp'); assert.ok(walkDist(r, side, { x: 20.5, y: 9.5 }) > 8, 'the edge next to it means going round');
  assert.ok(!free(r, side, { x: 21.5, y: 9.5 }) && free(r, foot, top)); assert.ok(slide(r, { x: 19.6, y: 9.5 }, 20.2, 9.5).x < 20 && slide(r, { x: 20.4, y: 9.5 }, 19.8, 9.5).x > 20); assert.ok(slide(r, { x: 19.6, y: 13.5 }, 20.2, 13.5).x > 20, 'from the ramp it is level');
  assert.match(problems({ ...r, cells: r.cells.replaceAll('7', FLOOR) }).join(), /Add a ramp/); assert.ok(isArenaDef(JSON.parse(JSON.stringify(r))));
});
test('everyone sees over an edge, except someone close below it', () => {
  const r = raised(), top = { x: 21.5, y: 10.5 }, deep = { x: 28.5, y: 10.5 }, away = { x: 10.5, y: 10.5 }, close = { x: 19.5, y: 10.5 };
  for (const [p, q, seen] of [[top, away, true], [deep, away, true], [deep, close, false], [away, { x: 36.5, y: 10.5 }, false], [{ x: 21.5, y: 9.5 }, deep, true]] as [Pt, Pt, boolean][]) { assert.equal(clear(r, p, q), seen, `${p.x} to ${q.x}`); assert.equal(clear(r, q, p), seen, `${q.x} to ${p.x}`); }
  assert.ok(sight(r, away, 1, 0, 30, 0.2) < 25, 'the view ends on top'); assert.ok(sight(r, deep, -1, 0, 30, 0.2) > 26, 'from above it goes on below');
});
test('a passage below high ground is walked and seen through without stairs', () => {
  const r = raised(), north = { x: 25.5, y: 5.5 }, south = { x: 25.5, y: 22.5 }, on = { x: 25.5, y: 13.5 }, under = { ...on, z: 1 };
  assert.ok(walkDist(r, north, south) < 19 && trace(r, north, south).some((q) => q.z === 1)); assert.ok(clear(r, north, south) && clear(r, north, under) && clear(r, under, south)); assert.ok(!clear(r, on, under) && !clear(r, { x: 28.5, y: 5.5 }, { x: 28.5, y: 22.5 }), 'not through the platform itself');
  assert.ok(walkDist(r, under, on) > 15, 'up means going round'); assert.ok(sight(r, north, 0, 1, 20, 0.2) > 19);
});
test('a wall can stand over a passage: players walk underneath, and nobody sees or shoots across', () => {
  const r = raised(), wall = (thick: number, under = true) => { const c = [...r.cells], u = [...r.under!]; for (let y = 8 - thick; y < 8; y++) for (let x = 20; x < 30; x++) { c[y * 40 + x] = WALL; if (under && x >= 24 && x < 27) u[y * 40 + x] = FLOOR; } return build({ ...r, id: `map:${thick}${under}`, cells: c.join(''), under: u.join('') }); };
  const north = { x: 25.5, y: 3.5 }, south = { x: 25.5, y: 22.5 }, on = { x: 25.5, y: 9.5 };
  assert.ok(clear(r, north, on) && clear(r, on, north), 'without a wall the edge is in view');
  for (const thick of [1, 2, 3]) {
    const q = wall(thick); assert.deepEqual(problems(q), []); assert.equal(passages(q).walls.size, 3 * thick); assert.ok(!isOpen(q, 25.5, 7.5) && isOpen(q, 25.5, 7.5, 1));
    assert.ok(walkDist(q, north, south) < 21 && trace(q, north, south).some((v) => v.z === 1), 'still a way through underneath'); assert.ok(clear(q, north, south) && clear(q, south, north), 'and a view through it');
    for (let x = 20.5; x < 30; x++) for (let y = 8.5; y < 20; y++) assert.ok(!clear(q, north, { x, y }) && !clear(q, { x, y }, north), `over the wall at ${x},${y}`);
  }
  assert.ok(walkDist(wall(1, false), north, south) > 21 && walkDist(wall(4), north, south) > 21, 'other walls are solid');
});
test('a tunnel that runs on below low ground does not open into it, only its stairs do', () => {
  // The tunnel starts below the platform, passes under a wall and the low ground south of it, and comes up by stairs.
  const r = raised(), c = [...r.cells], u = [...r.under!]; for (let x = 20; x < 30; x++) c[20 * 40 + x] = WALL; for (let y = 20; y < 26; y++) for (let x = 24; x < 27; x++) u[y * 40 + x] = FLOOR; for (let x = 24; x < 27; x++) c[25 * 40 + x] = STAIRS;
  const q = build({ ...r, id: 'map:deeper', cells: c.join(''), under: u.join('') }), below = { x: 25.5, y: 21.5, z: 1 }, above = { x: 25.5, y: 21.5 };
  assert.ok(![...passages(q).mouths].some((i) => i >= 20 * 40), 'no way out at the wall'); assert.ok(walkDist(q, below, above) > 7, 'round by the stairs'); assert.ok(!clear(q, { ...below, y: 18.5 }, above));
  assert.ok(trace(q, { x: 25.5, y: 5.5 }, { x: 25.5, y: 26.5 }).some((v) => v.z === 1 && v.y > 21), 'the tunnel itself is still a way through');
});
test('nobody shoots up through a passage onto the high ground behind it', () => {
  // Low ground, a passage four cells long below high ground with a wall on it, low ground again, and then a platform.
  const r = build({ ...raised(), cells: carve(40, 28, [FLOOR, [1, 1, 38, 26]], [HIGH, [12, 1, 4, 26], [22, 1, 10, 26]], [WALL, [11, 1, 1, 26]]), under: carve(40, 28, [FLOOR, [11, 12, 5, 3]]) }), eye = { x: 6.5, y: 13.5 };
  assert.ok(clear(r, eye, { x: 19.5, y: 13.5 }), 'level ground behind it is in view'); for (let x = 22.5; x < 32; x++) assert.ok(!clear(r, eye, { x, y: 13.5 }) && !clear(r, { x, y: 13.5 }, eye), `up to ${x}`);
  const far = sight(r, eye, 1, 0, 30, 0.2); assert.ok(far > 14 && far < 16.5, `the view ends at the platform, not at ${far}`); assert.ok(clear(r, { x: 18.5, y: 13.5 }, { x: 23.5, y: 13.5 }), 'from the other side the platform is in view');
});
test('players jump onto a box to get up to high ground right next to it, and back down', () => {
  const other = (d: ArenaDef, id: string) => { const { open: _, ...rest } = d as ArenaDef & { open?: unknown }; return build({ ...rest, id }); }, box = (x: number, y = 9) => other(raised([put('step', x, y)]), `map:box${x}`), plain = other(raised(), 'map:plain'), r = box(19), foot = { x: 15.5, y: 9.5 }, top = { x: 22.5, y: 9.5 }, on = { x: 19.5, y: 9.5 };
  assert.ok(walkDist(r, foot, top) < 11 && walkDist(plain, foot, top) > 11, 'shorter than round by the ramp'); assert.ok(walkDist(r, top, foot) < walkDist(r, foot, top), 'down is easier than up');
  const way = trace(r, foot, top); assert.ok(way.some((q) => q.x > 18 && q.x < 20 && q.y > 8 && q.y < 10), 'over the box'); assert.ok(free(r, foot, on) && free(r, on, top) && !free(r, { x: 19.5, y: 11.5 }, { x: 21.5, y: 11.5 }));
  assert.ok(clear(r, foot, { x: 21.5, y: 9.5 }) && clear(r, on, { x: 28.5, y: 9.5 }), 'from the box everything on top is in view'); assert.deepEqual(problems(r), []); assert.ok(isArenaDef(JSON.parse(JSON.stringify(r))));
  // Away from the edge, or on top, it is only in the way.
  for (const q of [box(17), box(25, 14), room([put('step', 20, 14)])]) { const p = q.props![0]; assert.ok(!isOpen(q, p.x - 0.5, p.y - 0.5)); assert.equal(q.climb, null); }
  const alone = raised(); assert.deepEqual(problems({ ...r, id: 'map:box', cells: r.cells.replaceAll('7', FLOOR) }), []); assert.match(problems({ ...alone, id: 'map:none', cells: alone.cells.replaceAll('7', FLOOR) }).join(), /climbing box/);
  const s = other(stacked([put('step', 19, 16)]), 'map:deck'), up = { x: 19.5, y: 13.5, z: 2 }; assert.ok(walkDist(s, { x: 19.5, y: 20.5 }, up) < 12 && walkDist(other(stacked(), 'map:bare'), { x: 19.5, y: 20.5 }, up) > 18, 'onto a catwalk as well');
});
test('players jump down where a map lets them, and nobody gets up there', () => {
  const lay = (p: Prop) => { const { open: _, ...rest } = raised([p]) as ArenaDef & { open?: unknown }; return build({ ...rest, id: `map:drop${p.x}${p.a}` }); }, top = { x: 22.5, y: 9.5 }, foot = { x: 15.5, y: 9.5 };
  for (const r of [lay(put('drop', 20.5, 9.5, 90)), lay(put('drop', 19.5, 9.5, 90))]) { // on the edge, or right below it
    assert.ok(walkDist(r, top, foot) < 9, 'straight down'); assert.ok(walkDist(r, foot, top) > 11, 'and up only by the ramp'); assert.ok(free(r, top, foot) && !free(r, foot, top)); assert.ok(trace(r, top, foot).every((q) => q.y < 11));
    assert.ok(slide(r, { x: 20.2, y: 9.5 }, 19.8, 9.5).x < 20 && slide(r, { x: 19.8, y: 9.5 }, 20.2, 9.5).x < 20); assert.deepEqual(problems(r), []);
  }
  const s = lay(put('drop', 25.5, 14.5)); assert.ok(walkDist(s, top, foot) > 11, 'away from the edge it does nothing');
});
test('the editor can tell where a way down lies on an edge', () => {
  const m = raised([]), w = m.w ?? 64, at = (x: number, y: number, a: number) => edges(m.cells, w, put('drop', x, y, a));
  assert.deepEqual(at(20.5, 10.5, 90), [0, 3, 0, 0], 'on the left edge of the high ground'); assert.deepEqual(at(19.5, 10.5, 90), [0, 3, 0, 0], 'or right below it'); assert.deepEqual(at(25.5, 14.5, 0), [0, 0, 0, 0], 'not in the open');
  const a = build({ ...m, id: 'map:edge', props: [put('crate', 19, 9.5)] }); assert.ok(edges(m.cells, w, put('drop', 20.5, 10.5, 90), a.open)[1] < 3, 'a crate below stands in the way');
});
test('players climb through an open window, from a box when it leads up to high ground', () => {
  // A wall along x 19 closes the left side of the high ground off, with a window at y 16 and 17, away from the ramp.
  const m = raised([]), cells = [...m.cells]; for (let y = 1; y < 27; y++) cells[y * 40 + 19] = WALL; const wall = cells.join(''), lay = (id: string, props: Prop[], more: object = {}) => build({ ...m, id: `map:sill${id}`, cells: wall, props, ...more }), win = put('opening', 19.5, 17, 90), out = { x: 15.5, y: 17 }, up = { x: 22.5, y: 17 }, far = (a: ReturnType<typeof build>, p: Pt, q: Pt) => walkDist(a, p, q);
  const shut = lay('0', [put('window', 19.5, 17, 90)]); assert.equal(far(shut, out, up), Infinity, 'nobody gets through glass');
  const bare = lay('1', [win]); assert.equal(far(bare, out, up), Infinity, 'too high without a box'); assert.ok(far(bare, up, out) < 9, 'but players jump out'); assert.ok(free(bare, up, out) && !free(bare, out, up));
  const box = tuck({ ...m, cells: wall, props: [win] }, put('step', 18, 17)); assert.equal(box.a, 90, 'the box turns to the window'); assert.ok(box.x + 1 < 19);
  const both = lay('2', [win, box]); assert.ok(far(both, out, up) < 12, 'and with a box they climb in'); assert.ok(trace(both, out, up).length > 3); assert.ok(clear(both, out, up) && clear(both, up, out), 'and see and shoot through');
  const flat = [...wall].map((v) => (v === HIGH || v > HIGH ? FLOOR : v)).join(''), low = lay('3', [win], { cells: flat, under: undefined }); assert.ok(far(low, out, up) < 10 && far(low, up, out) < 10, 'on one level they hop over the sill'); assert.ok(clear(low, out, up));
  assert.ok(isArenaDef(JSON.parse(JSON.stringify({ ...m, cells: wall, props: [win, box] }))));
  // A wide one has shutters on both sides. They are solid, so players only see and get through the middle.
  const wide = { ...put('opening', 19.5, 17.5, 90), w: 5 }, w5 = lay('4', [wide]), row = (k: 'open' | 'see') => [15, 16, 17, 18, 19].map((y) => w5[k][y * 40 + 19]).join(''); assert.equal(row('open'), '01110'); assert.equal(row('see'), '01110');
  for (const [w, leaf] of [[1, 0], [2, 0], [3, 1], [5, 1], [8, 2]]) assert.equal(leaves({ k: 'opening', w }).leaf, leaf); assert.equal(leaves({ k: 'gate', w: 3 }).leaf, 1);
});
test('a climbing box stands against the ledge, whatever its size, and its arrow points up there', () => {
  const m = raised([]), box = (x: number, y: number, s: number, a = 0): Prop => ({ ...put('step', x, y, a), w: s, h: s }); // the left edge of the high ground is at x 20, its top edge at y 8
  for (const s of [0.8, 1, 1.3, 1.6, 2, 2.3]) {
    const r = Math.max(1, Math.round(s)), p = box(20 - r / 2, 9 + r / 2, s), q = tuck(m, p); assert.ok(Math.abs(q.x + s / 2 - 19.83) < 1e-9, `${s} wide touches the ledge`); assert.equal(q.y, p.y); assert.equal(q.a, 90); assert.equal(q.w, s);
    assert.deepEqual(footprint(q), footprint(p), 'on the same cells'); assert.deepEqual(tuck(m, q), q); assert.equal(build({ ...m, id: `map:tuck${s}`, props: [q] }).climb?.includes(1), true);
  }
  assert.equal(tuck(m, box(24, 7, 2)).a, 180); assert.equal(tuck(m, box(10, 20, 1.3)).x, 10, 'away from high ground nothing changes'); assert.equal(tuck(m, put('crate', 19, 10)).x, 19, 'and nothing but climbing boxes'); assert.equal(tuck(m, box(19, 10, 2, 45)).x, 19);
  const cells = [...m.cells]; for (let y = 8; y < 13; y++) cells[y * 40 + 17] = WALL; const q = tuck({ ...m, cells: cells.join('') }, box(19, 10, 2)); assert.ok(Math.abs(q.w - 1.66) < 1e-9 && q.w === q.h, 'between a wall and the ledge it shrinks');
});
test('in a match a jump takes a moment, and nobody gets up anywhere else', () => {
  const d: ArenaDef = { ...raised([put('step', 19, 9)]), id: 'map:1', cells: raised().cells.replaceAll('7', FLOOR), sites: { A: [23, 9, 6, 6], B: [23, 13, 6, 6] } }, def = autoLayout(d); useMaps([def]); const map = ARENA.get('map:1')!; let ups = 0, downs = 0;
  for (let s = 0; s < 3; s++) { const m = new Match('map:1', [side('map:1', 'Rush A'), side('map:1', 'Rush B')], rngFrom({ s: s + 1 })), was = new Map<object, { h: number; t: number }>();
    while (m.step()) for (const f of m.f) { const h = f.z ? 0 : map.rise![Math.floor(f.y) * map.w + Math.floor(f.x)], o = was.get(f); if (f.hp > 0 && o && m.t > o.t && m.t - o.t < 0.15 && h !== o.h) { assert.ok(Math.abs(h - o.h) < 0.6, `from ${o.h} to ${h}`); if (h > o.h) { ups++; assert.ok(f.leap && f.leap.up && m.t - f.leap.t >= 0.19, 'ready before the jump'); } else downs++; } was.set(f, { h, t: m.t }); } }
  useMaps([]); assert.ok(ups > 40 && downs >= 0, `${ups} ${downs}`);
});
/** A catwalk three cells wide over an open room, from a flight of stairs in the west to a ramp in the east, with a room below as well. */
const stacked = (props: Prop[] = [], more: Partial<ArenaDef> = {}) => build({ ...raised(), cells: carve(40, 28, [FLOOR, [1, 1, 38, 26]], ['9', [30, 12, 4, 3]], [STAIRS, [3, 20, 3, 3]]), under: carve(40, 28, [FLOOR, [3, 12, 30, 11]]), upper: carve(40, 28, [FLOOR, [10, 12, 20, 3]], [STAIRS, [7, 12, 3, 3]]), props, ...more });
test('three floors lie on top of each other, and each is reached its own way', () => {
  const r = stacked(), ground = { x: 20.5, y: 13.5 }, up = { ...ground, z: 2 }, down = { ...ground, z: 1 }; assert.equal(r.floors, 3); assert.deepEqual(problems(r), []);
  for (const z of [0, 1, 2]) assert.ok(isOpen(r, 20.5, 13.5, z)); assert.ok(!isOpen(r, 20.5, 16.5, 2), 'no walking on air');
  const west = trace(r, { x: 3.5, y: 13.5 }, { x: 12.5, y: 13.5, z: 2 }), east = trace(r, { x: 36.5, y: 13.5 }, { x: 27.5, y: 13.5, z: 2 }); assert.ok(west.length < 12 && east.length < 13, `${west.length} ${east.length}`); assert.ok(west.some((q) => q.z === 2 && onStairs(r, q)));
  assert.ok(walkDist(r, ground, up) > 20 && walkDist(r, down, up) > 30 && dist(ground, up) >= 6); assert.ok(isArenaDef(JSON.parse(JSON.stringify(r)))); assert.equal(isArenaDef({ ...r, upper: 'x' }), false);
  assert.match(problems(stacked([], { upper: carve(40, 28, [FLOOR, [10, 5, 9, 3]]) })).join(), /upper floor/);
});
test('a basement under catwalk stairs still needs its own way up', () => {
  const a = stacked([], { id: 'map:overlap' }), ground = { x: 8.5, y: 13.5, z: 0 }, below = { ...ground, z: 1 };
  assert.ok(!onStairs(a, below));
  for (const [from, to] of [[ground, below], [below, ground]]) {
    const path = trace(a, from, to);
    assert.deepEqual(path.at(-1), to);
    assert.ok(path.some(q => q.y >= 20 && q.x < 6));
  }
  for (const z of [1, 2]) assert.equal(snap(a, { x: 8.5, y: 10.5, z }).z, z);
});
test('people on a catwalk and around it see each other over its edge, but not through it', () => {
  const r = stacked(), edge = { x: 20.5, y: 14.5, z: 2 }, mid = { x: 20.5, y: 13.5, z: 2 }, along = { x: 12.5, y: 13.5, z: 2 };
  for (const [p, q, seen] of [[edge, { x: 20.5, y: 20.5 }, true], [mid, { x: 20.5, y: 22.5 }, true], [mid, { x: 20.5, y: 13.5 }, false], [mid, { x: 24.5, y: 13.5 }, false], [mid, along, true], [{ x: 20.5, y: 6.5 }, { x: 20.5, y: 22.5 }, true], [{ x: 20.5, y: 13.5, z: 1 }, mid, false], [{ x: 20.5, y: 13.5, z: 1 }, { x: 20.5, y: 20.5 }, false]] as [Pt, Pt, boolean][]) { assert.equal(clear(r, p, q), seen, JSON.stringify([p, q])); assert.equal(clear(r, q, p), seen, JSON.stringify([q, p])); }
  const wall = stacked([put('panel', 20.5, 13.5, 90, 2)]); assert.ok(!clear(wall, along, { x: 27.5, y: 13.5, z: 2 }) && clear(wall, { x: 12.5, y: 13.5 }, { x: 27.5, y: 13.5 }), 'a wall on the catwalk only stands there');
  assert.ok(sight(r, mid, 0, 1, 30, 0.2) > 12 && sight(r, { x: 20.5, y: 6.5 }, 0, 1, 30, 0.2) > 19);
});
test('matches on three floors use the catwalk, and nobody falls off or shoots through it', () => {
  const d = threeFloors('map:1'); assert.ok(d.holds.A.some((q) => q.z === 2)); useMaps([d]); const map = ARENA.get('map:1')!, on = [0, 0, 0]; let over = 0;
  for (let s = 0; s < 3; s++) { const m = new Match('map:1', [side('map:1', 'Split A'), side('map:1', 'Rush B')], rngFrom({ s: s + 1 })); while (m.step()) { for (const f of m.f) if (f.hp > 0) { assert.ok(isOpen(map, f.x, f.y, f.z), `nothing to stand on at ${f.x},${f.y},${f.z}`); on[f.z]++; } for (const q of m.shots) if (q.t === m.t && (q.a.z === 2) !== (q.b.z === 2)) over++; } }
  useMaps([]); assert.ok(on.every((n) => n > 1000) && over > 20, `${on} ${over}`);
});
test('open doors are only open in the middle, at every size', () => {
  const wall = carve(40, 28, [FLOOR, [1, 1, 38, 26]], [WALL, [20, 1, 1, 26]]);
  for (const [w, shut, gap] of [[3, 1, 1], [4, 1, 2], [6, 2, 2]] as const) for (const a of [90, 270]) {
    const y = w % 2 ? 14.5 : 14, r = room([{ ...put('gate', 20.5, y, a), w }], wall), cells = Array.from({ length: w }, (_, i) => y - w / 2 + 0.5 + i), at = (v: number) => [isOpen(r, 20.5, v), clear(r, { x: 17.5, y: v }, { x: 23.5, y: v })];
    assert.deepEqual(cells.map(at), cells.map((_, i) => Array(2).fill(i >= shut && i < shut + gap)), `${w} wide at ${a}`);
  }
  assert.ok(limits('gate').w[0] >= 3);
});
test('players push closed doors open, and nobody sees, shoots or walks through before that', () => {
  // The only way out of the T side is one closed door.
  const base = oneFloor('map:1'), def: ArenaDef = autoLayout({ ...base, cells: carve(64, 40, [FLOOR, [2, 2, 60, 36]], [WALL, [16, 2, 1, 36]]), props: [put('door', 16.5, 20, 90)] });
  assert.deepEqual(problems(def), []); useMaps([def]); const map = ARENA.get('map:1')!, cells = map.doors[0].cells; const opened = new Set<string>(); let waits = 0;
  for (let s = 0; s < 3; s++) {
    const m = new Match('map:1', [side('map:1', 'Rush A'), side('map:1', 'Rush B')], rngFrom({ s: s + 3 }));
    while (m.step() && m.round < 8) {
      const o = m.doors[0], shut = !o || m.t - o.t < 0.29; if (o) opened.add(`${s}/${m.round}`);
      for (const f of m.f) if (f.hp > 0) { const inside = cells.includes(Math.floor(f.y) * 64 + Math.floor(f.x)); assert.ok(!(inside && (!o || m.t - o.t < 0.45)), 'inside a closed door'); if (o && m.t - o.t < 0.45 && !f.moving && Math.hypot(f.x - 16.5, f.y - 20) < 2.5) waits++; }
      if (shut) for (const q of m.shots.filter((q) => q.t === m.t)) assert.ok(q.a.x < 16.5 === q.b.x < 16.5, 'shot through a closed door');
    }
    assert.equal(map.see[cells[0]], 0, 'the map itself stays as it was');
  }
  useMaps([]); assert.ok(opened.size > 20 && waits > 50, `${opened.size} ${waits}`);
});
test('yellow doors can be pushed or destroyed by HE, independently per match and round', () => {
  const play = () => new Match('nuke2', [side('nuke2', 'Rush A'), side('nuke2', 'Rush B')], rngFrom({ s: 8 }), 0);
  const m = play(), other = play(), index = m.arena.doors.findIndex(d => d.p.x === 43.5);
  const door = m.arena.doors[index], cell = door.cells[0];
  const left = { x: 41.5, y: 34.5 }, right = { x: 45.5, y: 34.5 };
  assert.equal(door.p.k, 'yellowdoor');
  assert.ok(!clear(m.arena, left, right));
  const land = (kind: 'he' | 'flash' | 'smoke', to: Pt) => {
    m.air.push({ kind, from: left, to, by: m.f[0], skill: 90, t0: m.t, t1: m.t });
    m.step();
  };
  land('he', { ...left, z: 1 });
  const lower = m.arena.doors.findIndex(d => d.z === 1 && d.p.w === 4);
  const panels = m.arena.doors[lower].cells;
  land('he', { x: 63.5, y: 34.5, z: 0 });
  assert.ok(panels.every(c => m.arena.see[c] === 0));
  land('he', { x: 63.5, y: 34.5, z: 1 });
  assert.ok(m.doors[lower]?.destroyed && panels.every(c => m.arena.see[c] === 1));
  land('he', { x: 39.5, y: 34.5 });
  land('he', { x: 44.5, y: 32.5 }); // wall above Squeaky
  land('flash', left);
  land('smoke', left);
  assert.equal(m.doors.at(index), undefined);
  assert.equal(m.arena.see[cell], 0);
  land('he', left);
  assert.ok(m.doors[index]?.destroyed);
  assert.ok(clear(m.arena, left, right));
  assert.equal(other.arena.see[cell], 0);
  assert.equal(ARENA.get('nuke2')!.see[cell], 0);
  while (m.round === 0) m.step();
  while (m.phase === 'end') m.step();
  assert.equal(m.arena.see[cell], 0);
  assert.ok(panels.every(c => m.arena.see[c] === 0));
  assert.equal(m.doors.at(index), undefined);
  for (let i = 0; i < 150 && !other.doors.some(Boolean); i++) other.step();
  assert.ok(other.doors.some(o => o && !o.destroyed));
});
test('things with a shape of their own can be resized, and take up the room they show', () => {
  const big = { ...put('car', 20, 14), w: 4.6, h: 9.2 }, small = { ...put('car', 20, 14), w: 1.6, h: 3.2 }; assert.ok(footprint(big).length > 3 * footprint(small).length); assert.ok(!isOpen(room([big]), 18.5, 10.5) && isOpen(room([small]), 18.5, 10.5));
  for (const k of PROPS) { const { w, h } = limits(k); assert.ok(w[0] >= 0.2 && h[0] >= 0.2 && w[0] <= PROP[k].w && w[1] >= PROP[k].w && h[0] <= PROP[k].h && h[1] >= PROP[k].h, k); }
});
test('objects cover the cells they are drawn on, at any angle and on their own floor', () => {
  assert.equal(footprint(put('crate', 10, 10)).length, 4); assert.equal(footprint(put('barrel', 10.5, 10.5)).length, 1); assert.equal(footprint(put('railing', 10, 10.5)).length, 4);
  assert.deepEqual(footprint(put('container', 10.5, 10.5, 90)).map(([x]) => x).sort((p, q) => p - q).filter((v, i, l) => l.indexOf(v) === i), [7, 8, 9, 10, 11, 12, 13]);
  const n = footprint(put('container', 20, 14, 45)).length; assert.ok(n > 13 && n < 26, String(n));
  // A thin wall across a room leaves no gap to see or walk through, however it is turned.
  for (let t = 0; t < 180; t += 15) { const r = room([{ k: 'panel', x: 20, y: 14, w: 60, h: 0.6, a: t }]), s = Math.sin((t * Math.PI) / 180), k = Math.cos((t * Math.PI) / 180); for (let i = -6; i <= 6; i++) for (const lean of [-0.5, 0, 0.5]) { const p = { x: 20 + k * i - s * 6, y: 14 + s * i + k * 6 }, q = { x: 20 + k * (i + lean * 9) + s * 6, y: 14 + s * (i + lean * 9) - k * 6 }; assert.ok(!clear(r, p, q), `seen through at ${t} degrees`); if (isOpen(r, p.x, p.y) && isOpen(r, q.x, q.y)) assert.ok(!Number.isFinite(walkDist(r, snap(r, p), snap(r, q))), `walked through at ${t} degrees`); } }
  const b = build({ ...tunnel, props: [put('crate', 30, 20, 0, 1)] }); assert.ok(isOpen(b, 30, 20) && !isOpen(b, 30, 20, 1));
});
test('maps can have their own size, are saved whole, and broken ones are refused', () => {
  const w = 80, h = 56, big = autoLayout({ ...oneFloor('map:1'), w, h, theme: 'sunny', cells: carve(w, h, [FLOOR, [2, 2, 76, 52]], [WALL, [30, 10, 20, 34]]), sites: { A: [60, 6, 9, 8], B: [60, 42, 9, 8] }, atk: { x: 6.5, y: 28.5 }, def: { x: 74.5, y: 28.5 }, props: [put('car', 40.5, 6.5, 30)] });
  let c = C.newCareer('Test', 'TST', '#1f5fa8', 5); C.saveMap(c, big); C.saveMap(c, { ...tunnel, id: 'map:7' }); c = C.parseSave(JSON.stringify(c)); assert.deepEqual(c.custom.map((d) => [d.id, d.w, d.props!.length, !!d.under]), [['map:1', 80, 1, false], ['map:7', undefined, 12, true]]);
  const m = C.buildMatch(c, 'map:1'); m.skip(true); assert.ok(m.over); useMaps([]);
  for (const bad of [{ w: 200 }, { w: 81 }, { under: 'x' }, { props: [{ ...big.props![0], k: 'nope' }] }, { props: [{ ...big.props![0], w: Infinity }] }, { low: ['C'] }, { labels: [['x'.repeat(99), 1, 1]] }]) assert.equal(isArenaDef({ ...big, ...bad }), false, JSON.stringify(bad).slice(0, 60));
});
