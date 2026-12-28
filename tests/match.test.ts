import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { ARENAS, clear, isOpen, siteCentre, snap, walkDist } from '../src/engine/maps.ts';
import { PRESETS, STATS } from '../src/engine/types.ts';
import { newCareer, buildMatch } from '../src/engine/career.ts';

const run = promisify(execFile);
const series = async (...args: (string | number)[]) => JSON.parse((await run(process.execPath, [join(import.meta.dirname, 'series.ts'), ...args.map(String)])).stdout) as { win: number; atk: number; rounds: number };

test('every tactic point on every map is walkable from both spawns', () => {
  for (const a of ARENAS) for (const q of [...PRESETS.filter((t) => t.map === a.id).flatMap((t) => t.paths.flat()), siteCentre(a, 'A'), siteCentre(a, 'B')]) {
    assert.ok(isOpen(a, q.x, q.y, q.z));
    assert.ok(walkDist(a, snap(a, a.atk), q) < 200 && walkDist(a, snap(a, a.def), q) < 200, `${a.name} ${q.x},${q.y}`);
  }
});
test('the same seed gives the same match', () => {
  const play = () => { const m = buildMatch(newCareer('Test', 'TST', '#1f5fa8', 5), 'coldstack'); m.skip(true); return JSON.stringify([m.score, m.log]); };
  assert.equal(play(), play());
});
// Statistical checks use separate processes, a few at a time.
describe('balance', { concurrency: 9 }, () => {
  for (const a of ARENAS) test(`${a.name} is fair to both sides`, async (t) => { const r = await series(90, 60, 60, '', a.id); t.diagnostic(JSON.stringify(r)); assert.ok(r.atk > 0.4 && r.atk < 0.6, `attack wins ${r.atk}`); assert.ok(r.win > 0.33 && r.win < 0.67, `first team wins ${r.win}`); });
  test('better teams win more, but not always', async (t) => { const [r, big] = await Promise.all([series(90, 68, 60), series(30, 80, 55)]); t.diagnostic(`${r.win} ${big.win}`); assert.ok(r.win > 0.62 && r.win < 0.98); assert.ok(big.win > 0.9); });
  for (const s of STATS) test(`${s} helps on its own`, async (t) => { const sets = await Promise.all((s === 'utility' ? [59, 60, 61] : [60]).map((v) => series(100, v, v, s))), win = sets.reduce((n, r) => n + r.win, 0) / sets.length; t.diagnostic(`${win.toFixed(2)} over ${sets.length * 100} matches`); assert.ok(win > 0.53 && win < 0.98, `${win}`); });
});
test('teams cannot see each other from where they start', () => {
  for (const a of ARENAS) { const near = (q: { x: number; y: number }) => [-2, 0, 2].flatMap((x) => [-2, 0, 2].map((y) => ({ x: q.x + x + 0.1, y: q.y + y + 0.1 }))).filter((s) => isOpen(a, s.x, s.y)); assert.ok(!near(a.atk).some((x) => near(a.def).some((y) => clear(a, x, y))), a.name); }
});
