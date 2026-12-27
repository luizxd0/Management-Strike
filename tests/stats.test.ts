import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/engine/career.ts';
import { FALLS, changed, empty, tally, type PlanStats } from '../src/engine/stats.ts';
import { summary } from '../src/engine/summary.ts';
import { PRESETS } from '../src/engine/types.ts';

const MAP = 'saltmarket', career = () => C.newCareer('Test Five', 'TST', '#1f5fa8', 4), sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
test('every round of a match is counted once, and the parts add up', () => {
  const c = career(), m = C.buildMatch(c, MAP); m.skip(true); C.finishDay(c, m); const all = Object.values(c.stats), us = m.f.filter((f) => f.team === 0), total = (k: (s: PlanStats) => number) => sum(all.map(k));
  assert.equal(total((s) => s.n), m.log.length); assert.equal(total((s) => s.w), m.score[0]); assert.equal(total((s) => sum(Object.values(s.lost))), m.score[1]);
  assert.equal(total((s) => sum(s.k)), m.kills.filter((k) => k.by.team === 0 && k.who.team === 1).length); assert.equal(total((s) => sum(s.d)), m.kills.filter((k) => k.who.team === 0).length); for (const f of us) assert.ok(total((s) => s.d[f.slot]) <= f.d);
  for (const s of all) { assert.ok(s.held <= s.planted && s.planted <= s.n && s.first <= s.n && s.held <= s.w && sum(s.f) <= s.n && s.falls.length <= FALLS); for (const [i, x, y] of s.falls) assert.ok(i >= 0 && i < 5 && x > 0 && x < 64 && y > 0 && y < 40); }
  for (const id of Object.keys(c.stats)) assert.equal(c.form[id].n, c.stats[id].n);
});
test('a practice run fills in a plan without touching the career', () => {
  const c = career(), t = PRESETS.find((q) => q.map === MAP && q.name === 'Rush A')!, was = JSON.stringify(c); const g = C.rehearse(c, t, 30); let r = g.next(), n = 0; while (!r.done) { n++; r = g.next(); }
  assert.equal(n, 30); assert.equal(c.trials[t.id].n, 30); const { trials, ...rest } = c; assert.equal(JSON.stringify({ ...rest, trials: {} }).length, was.length); assert.deepEqual(c.stats, {}); assert.deepEqual(c.form, {});
  const w = c.trials[t.id].w; C.retry(c, t.id, 'own:1'); assert.deepEqual(c.trials['own:1'].before, [30, w]); assert.equal(c.trials['own:1'].n, 0);
  const again = C.rehearse(c, { ...t, id: 'own:1' }, 5); while (!again.next().done); assert.equal(c.trials['own:1'].n, 5); assert.deepEqual(c.trials['own:1'].before, [30, w], 'the version to beat stays'); C.forget(c, 'own:1');
  C.forget(c, t.id); assert.deepEqual(c.trials, {});
});
test('rounds after a change are told apart, and saves keep good records only', () => {
  const c = career(), m = C.buildMatch(c, MAP); m.skip(true); C.finishDay(c, m); const id = m.log[0].plan[0], s = c.stats[id], n = s.n; changed(s); assert.deepEqual(s.before, [n, s.w]); tally(c.stats, m); assert.equal(s.n - s.before![0], n);
  c.stats.bad = { ...empty(), k: [1] } as any; c.stats.worse = null as any; c.trials.odd = { n: 'x' } as any; const kept = C.parseSave(JSON.stringify(c)); assert.deepEqual(kept.stats[id], s); assert.equal(kept.stats.bad, undefined); assert.equal(kept.stats.worse, undefined); assert.deepEqual(kept.trials, {});
  const old = JSON.parse(JSON.stringify(c)); delete old.stats; delete old.trials; assert.deepEqual(C.parseSave(JSON.stringify(old)).stats, {});
});
test('the numbers at the end of a match add up', () => {
  for (const seed of [4, 9, 21]) {
    const c = C.newCareer('Test Five', 'TST', '#1f5fa8', seed), m = C.buildMatch(c, MAP); m.skip(true); const s = summary(m), n = m.log.length;
    for (const t of [0, 1] as const) { assert.equal(sum(s.parts.map((p) => p.score[t])), m.score[t]); assert.equal(s.asTR[t] + s.asCT[t], m.score[t]); assert.ok(s.defuses[t] <= s.plants[1 - t] && s.defuses[t] <= s.asCT[t]); }
    assert.equal(sum(s.plans.map((p) => p.n)), n); assert.equal(sum(s.plans.map((p) => p.w)), m.score[0]); assert.equal(sum(s.plants), m.log.filter((q) => q.planted).length);
    assert.ok(sum(s.first) <= n); for (const t of [0, 1]) assert.equal(sum(m.f.filter((f) => f.team === t).map((f) => s.player(f).first)), s.first[t], 'first kills by player and by team agree');
    assert.ok(m.rating(s.star) >= Math.max(...m.f.map((f) => m.rating(f))) - 0.25);
  }
});
