import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA, HIGH, layout, pool, problems, siteCentre, trace } from '../src/engine/maps.ts';
import { newCareer, parseSave } from '../src/engine/career.ts';
import { moveReferences } from '../scripts/promote-maps.ts';

test('all seven maps are built in and available to a new club', () => {
  const c = newCareer('Test', 'TST', '#1f5fa8', 5);
  assert.deepEqual(c.custom, []);
  assert.deepEqual(pool().map(a => a.id), ['saltmarket', 'coldstack', 'oldquarter', 'dust2', 'inferno', 'nuke', 'mirage']);
  for (const a of pool()) {
    assert.ok(!a.custom);
    assert.deepEqual(problems(a), []);
    assert.ok(c.teams.every(t => Number.isFinite(t.maps[a.id])));
    if (a.tuned) assert.ok(layout(a).tuned);
  }
});

test('Mirage has a lower passage under Short and elevated approaches to both sites', () => {
  const a = ARENA.get('mirage')!;
  const path = trace(a, { x: 46.5, y: 8.5 }, { x: 35.5, y: 30.5 });
  assert.ok(path.some(q => q.z === 1 && q.y > 18 && q.y < 23));
  assert.equal(path.at(-1)!.z ?? 0, 0);
  for (const s of ['A', 'B'] as const) {
    const approach = trace(a, a.lanes[s].at(-1)!, siteCentre(a, s));
    const surfaces = approach.map(q => a.cells[Math.floor(q.y) * a.w + Math.floor(q.x)]);
    assert.ok(surfaces.includes(HIGH));
    assert.notEqual(surfaces.at(-1), HIGH);
  }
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
