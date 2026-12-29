import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA, field, layout, pool, problems, siteCentre, trace } from '../src/engine/maps.ts';
import { newCareer, parseSave } from '../src/engine/career.ts';
import { moveReferences } from '../scripts/promote-maps.ts';

test('all five maps are built in and available to a new club', () => {
  const c = newCareer('Test', 'TST', '#1f5fa8', 5);
  assert.deepEqual(c.custom, []);
  assert.deepEqual(pool().map(a => a.id), ['dust2', 'inferno', 'nuke', 'train', 'nuke2']);
  for (const a of pool()) {
    assert.ok(!a.custom);
    assert.deepEqual(problems(a), []);
    assert.ok(c.teams.every(t => Number.isFinite(t.maps[a.id])));
    if (a.tuned) assert.ok(layout(a).tuned);
  }
});

test('Nuke II keeps three distinct descents to B and a climb onto Hut', () => {
  const a = ARENA.get('nuke2')!;
  assert.notEqual(ARENA.get('nuke'), a);
  assert.equal(a.floors, 3);
  for (const spawn of [a.atk, a.def]) {
    const costs = field(a, spawn);
    assert.ok(a.open.every((open, i) => !open || Number.isFinite(costs[i])));
  }
  const A = siteCentre(a, 'A'), B = siteCentre(a, 'B');
  assert.equal(B.z, 1);
  for (const [x, y] of [[47, 15], [46, 37], [59, 53]]) {
    assert.equal(a.link[y * a.w + x], 1);
    const path = trace(a, { x: x + 0.5, y: y + 0.5, z: 1 }, B);
    assert.deepEqual(path.at(-1), B);
    assert.ok(path.every(q => q.z === 1));
  }
  assert.ok(trace(a, A, B).some(q => q.z === 1 && q.x < 48 && q.y >= 37));
  const hut = trace(a, { x: 44.5, y: 29.5 }, { x: 40.5, y: 25.5, z: 2 });
  assert.ok(hut.length > 0 && hut.length < 10 && hut.every(q => q.z === 2));
});

test('promotion preserves choices, results and practice across multiple old map IDs', () => {
  const c = newCareer('Test', 'TST', '#1f5fa8', 5);
  delete c.plan.dust2;
  c.plan['map:12'] = { atk: 'own:3', def: 'map:12:Lean B' };
  c.plan['local:dust2'] = { atk: 'auto', def: 'auto' };
  c.notes['2:pub:7'] = [1, 2, 3, 4];
  c.form['map:12:Rush A'] = { n: 5, w: 2, e: 2, s: 1 };
  c.practice = 'pub:7';
  c.days[0].games[0].map = 'pub:7';
  c.tactics.push({ id: 'own:3', name: 'Mine', own: true, map: 'local:dust2', side: 'atk', site: 'A', tempo: 'normal', nades: [], paths: Array.from({ length: 5 }, () => [ARENA.get('dust2')!.atk]) });
  for (const id of ['map:12', 'pub:7', 'local:dust2']) moveReferences(c, id, 'dust2');
  const kept = parseSave(JSON.stringify(c));
  assert.deepEqual(kept.plan.dust2, { atk: 'own:3', def: 'dust2:Lean B' });
  assert.equal(kept.practice, 'dust2');
  assert.equal(kept.tactics[0].map, 'dust2');
  assert.equal(kept.days[0].games[0].map, 'dust2');
  assert.equal(kept.form['dust2:Rush A'].n, 5);
  assert.deepEqual(kept.notes['2:dust2'], [1, 2, 3, 4]);
});
