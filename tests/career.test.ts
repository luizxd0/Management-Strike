import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES, NATIONAL, TIERS, SQUAD_MIN, acceptOffer, asking, bestFive, blocked, nation, ready, swap, buildMatch, draftMap, finishDay, mine, myGame, newCareer, parseSave, release, sign, squad, table, today, type Career } from '../src/engine/career.ts';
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
test('a team counts as from a country once three starters share it', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 5), me = mine(c), five = squad(c, me); assert.equal(NATIONAL, 3);
  ['BRA', 'BRA', 'DNK', 'FRA', 'KOR'].forEach((x, i) => { five[i].country = x; }); assert.equal(nation(c, me), null);
  five[2].country = 'BRA'; assert.equal(nation(c, me), 'BRA');
  me.money = 1e6; const sixth = c.free.find((i) => !blocked(c, i))!; c.players[sixth].country = 'POL'; assert.ok(sign(c, sixth)); assert.equal(nation(c, me), 'BRA', 'the bench does not count');
  assert.ok(swap(c, sixth, five[0].id)); assert.equal(nation(c, me), null); assert.equal(me.ids[0], sixth); assert.equal(me.ids[5], five[0].id); healthy(c);
  assert.equal(swap(c, sixth, sixth), false); assert.equal(swap(c, sixth, c.free[0]), false);
});
test('most computer teams have a home country, also in older saves, and your team is left alone', () => {
  const homes = (c: Career) => c.teams.filter((t) => t.id !== c.me && nation(c, t)).length;
  for (const seed of [1, 2, 3]) {
    const c = newCareer('Test Five', 'TST', '#1f5fa8', seed); assert.ok(homes(c) >= 20 && homes(c) <= 37, `${homes(c)} of 39`);
    // An older save: countries at random, and one name edited by hand.
    const old = JSON.parse(JSON.stringify(c)) as Career; delete old.homes; const names: Record<string, string> = { BRA: 'Caio Moura', DNK: 'Mads Holt', FRA: 'Theo Garnier', POL: 'Marek Lis', FIN: 'Eero Salo' }, ks = Object.keys(names);
    for (const t of old.teams) t.ids.forEach((i, k) => { old.players[i].country = ks[k % 5]; old.players[i].name = names[ks[k % 5]]; }); for (const t of old.teams) old.players[t.ids[0]].name = 'My Own Name';
    const now = parseSave(JSON.stringify(old)); assert.ok(homes(now) >= 15, `${homes(now)} of 39 after loading`); assert.deepEqual(squad(now, mine(now)), squad(old, mine(old))); for (const t of now.teams) { assert.equal(now.players[t.ids[0]].name, 'My Own Name'); assert.equal(now.players[t.ids[0]].country, 'BRA'); } healthy(now);
    assert.deepEqual(parseSave(JSON.stringify(now)).players, now.players, 'only once'); for (const p of Object.values(c.players)) assert.ok(COUNTRIES.includes(p.country));
  }
});
test('best five fields the strongest, and those already playing keep their number', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 11), me = mine(c); me.money = 1e6; for (const p of squad(c, me)) for (const k of Object.keys(p.stats)) (p.stats as any)[k] = 40;
  const id = c.free.find((i) => !blocked(c, i))!; assert.ok(sign(c, id)); for (const k of Object.keys(c.players[id].stats)) (c.players[id].stats as any)[k] = 55;
  const weak = me.ids[2]; for (const k of Object.keys(c.players[weak].stats)) (c.players[weak].stats as any)[k] = 30; const before = [...me.ids];
  assert.ok(bestFive(c)); assert.deepEqual(me.ids, [before[0], before[1], id, before[3], before[4], weak]); assert.equal(bestFive(c), false);
  c.players[id].energy = 20; assert.ok(ready(c.players[id]) < overall(c.players[id]));
});
test('saves from before a map was added, or after one was removed, still play', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 4), old = JSON.parse(JSON.stringify(c)); delete old.plan.oldquarter; for (const t of old.teams) { delete t.maps.oldquarter; t.maps.gone = 60; }
  old.practice = 'gone'; old.plan.gone = { atk: 'own:9', def: 'gone:Lean A' }; old.notes['3:gone'] = [4, 2, 6, 1]; old.form['gone:Rush A'] = { n: 5, w: 2, e: 2, s: 1 };
  old.tactics.push({ id: 'own:9', name: 'Mine', own: true, map: 'gone', side: 'atk', site: 'A', tempo: 'normal', nades: [], paths: Array.from({ length: 5 }, () => [{ x: 9, y: 9 }]) });
  const kept = parseSave(JSON.stringify(old)); assert.equal(kept.practice, 'saltmarket'); assert.ok(kept.teams.every((t) => t.maps.oldquarter >= 20));
  while (!myGame(kept)) finishDay(kept, null); const { map, theirBan } = draftMap(kept, 'saltmarket'); assert.deepEqual([map, theirBan].sort(), ['coldstack', 'oldquarter']);
  const m = buildMatch(kept, 'oldquarter'); m.skip(true); assert.ok(m.over); finishDay(kept, m);
});
