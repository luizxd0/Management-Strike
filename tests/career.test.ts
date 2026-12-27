import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIERS, SQUAD_MIN, acceptOffer, asking, blocked, buildMatch, draftMap, finishDay, mine, myGame, newCareer, parseSave, release, sign, squad, table, today, type Career } from '../src/engine/career.ts';
import { overall } from '../src/engine/types.ts';

function healthy(c: Career) {
  const all = [...c.teams.flatMap((t) => t.ids), ...c.free];
  assert.equal(new Set(all).size, all.length, 'nobody is in two places');
  assert.equal(all.length, Object.keys(c.players).length, 'nobody is lost');
  for (const t of c.teams) assert.ok(t.id === c.me ? t.ids.length >= SQUAD_MIN : t.ids.length === 5);
  for (const i of [0, 1, 2, 3, 4]) assert.equal(c.teams.filter((t) => t.div === i).length, 8);
  for (const p of Object.values(c.players)) assert.ok(Number.isFinite(overall(p)) && overall(p) > 10 && overall(p) < 98);
}
test('a new manager starts at the bottom tier', () => { const c = newCareer('Test Five', 'TST', '#1f5fa8', 1); assert.equal(TIERS[mine(c).div], 'Tier 4'); });
test('three full seasons run cleanly', () => {
  let c = newCareer('Test Five', 'TST', '#1f5fa8', 42);
  healthy(c);
  assert.equal(c.days.length, 20);
  const start = squad(c, mine(c)).reduce((n, p) => n + overall(p), 0);
  while (c.season < 4) {
    if (myGame(c)) { const { map, theirBan } = draftMap(c, 'coldstack'); assert.ok(map !== 'coldstack' && map !== theirBan); const m = buildMatch(c, map); m.skip(true); assert.ok(m.over); finishDay(c, m); } else finishDay(c, null);
    healthy(c);
    if (c.day === 0) console.log(`season ${c.season - 1} done, now ${TIERS[mine(c).div]}, money ${mine(c).money}. ${c.news[0].text}`);
    c = parseSave(JSON.stringify(c)); // a reload at any point must be safe
  }
  assert.ok(squad(c, mine(c)).reduce((n, p) => n + overall(p), 0) > start, 'training works');
});
test('every league team plays fourteen matches', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 7), n = new Map<number, number>();
  for (const d of c.days.filter((x) => x.kind === 'league')) for (const g of d.games) for (const t of [g.a, g.b]) n.set(t, (n.get(t) ?? 0) + 1);
  assert.ok(n.size === 40 && [...n.values()].every((v) => v === 14));
  assert.equal(table(c, 4).length, 8); assert.equal(today(c)!.kind, 'league');
});
test('transfers move the player and the money', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 9), me = mine(c);
  me.money = 1e6;
  const target = c.teams[32].ids.find((i) => !blocked(c, i))!, fee = asking(c, target);
  assert.ok(sign(c, target)); assert.equal(me.money, 1e6 - fee); healthy(c);
  const star = c.teams[0].ids[0];
  assert.match(blocked(c, star)!, /tier/); assert.equal(sign(c, star), false);
  c.offers.push({ player: target, team: 5, fee: 500 });
  assert.ok(acceptOffer(c, c.offers[0])); assert.equal(me.money, 1e6 - fee + 500); healthy(c);
  assert.equal(release(c, me.ids[0]), false, 'cannot go below five');
});
test('damaged saves are rejected', () => { assert.throws(() => parseSave('{"v":1}')); assert.throws(() => parseSave('nope')); });
