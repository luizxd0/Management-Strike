import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES, NATIONAL, ROOKIE, TIERS, SQUAD_MIN, acceptOffer, asking, bestFive, blocked, nation, swap, buildMatch, draftMap, finishDay, forgetAll, mine, myGame, newCareer, parseSave, release, rookies, setHold, sign, squad, strength, table, tacticsFor, today, type Career } from '../src/engine/career.ts';
import { pool } from '../src/engine/maps.ts';
import { PRESETS, ROLES, overall } from '../src/engine/types.ts';
import { entry, playersByRank, teamsByRank } from '../src/engine/ranking.ts';

function healthy(c: Career) {
  const all = [...c.teams.flatMap((t) => t.ids), ...c.free];
  assert.equal(new Set(all).size, all.length, 'nobody is in two places');
  assert.equal(all.length, Object.keys(c.players).length, 'nobody is lost');
  for (const t of c.teams) assert.ok(t.id === c.me ? t.ids.length >= SQUAD_MIN : t.ids.length === 5);
  for (const i of TIERS.keys()) assert.equal(c.teams.filter((t) => t.div === i).length, 8);
  for (const p of Object.values(c.players)) assert.ok(Number.isFinite(overall(p)) && overall(p) > 10 && overall(p) < 98);
}
test('a new manager starts in the Neighborhood, below Tier 4', () => {
  assert.deepEqual(TIERS.slice(-2), ['Tier 4', 'Neighborhood']);
  for (const seed of [1, 2, 3]) { const c = newCareer('Test Five', 'TST', '#1f5fa8', seed), mean = (d: number) => c.teams.filter((t) => t.div === d).reduce((n, t) => n + strength(c, t), 0) / 8; assert.equal(TIERS[mine(c).div], 'Neighborhood'); assert.ok(mean(5) < mean(4) - 4, 'the opponents there are weaker'); assert.ok(c.free.filter((i) => !blocked(c, i)).length >= 5, 'there is someone to sign'); }
});
test('careers from before the Neighborhood keep their tier and get eight new teams below', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 11); while (c.day < 9) { const g = myGame(c); if (g) { const m = buildMatch(c, 'inferno'); m.skip(true); finishDay(c, m); } else finishDay(c, null); }
  // Taken back to the older shape: 40 teams, yours in Tier 4, and a cup without beginners.
  const old = JSON.parse(JSON.stringify(c)) as Career, gone = old.teams.splice(40), me = old.teams[39]; for (const t of gone) for (const i of t.ids) delete old.players[i]; old.me = 39; me.name = 'Old Club';
  for (const d of old.days) d.games = d.kind === 'league' ? d.games.filter((g) => g.a < 40) : d.games.filter((g) => g.a < 40 && g.b < 40);
  const kept = { won: me.won, lost: me.lost, money: me.money, ids: [...me.ids] }, now = parseSave(JSON.stringify(old)), mineNow = mine(now);
  assert.equal(now.teams.length, 48); assert.equal(TIERS[mineNow.div], 'Tier 4'); assert.deepEqual({ won: mineNow.won, lost: mineNow.lost, money: mineNow.money, ids: mineNow.ids }, kept); healthy(now);
  const done = now.days.filter((d) => d.kind === 'league' && d.done).length; assert.ok(done > 4); for (const t of table(now, 5)) assert.equal(t.won + t.lost, done);
  for (const d of now.days.filter((x) => x.kind === 'league')) assert.equal(new Set(d.games.flatMap((g) => [g.a, g.b])).size, 48);
  assert.equal(parseSave(JSON.stringify(now)).teams.length, 48, 'only once');
});
test('your spots for holding A, the middle and B change your ready-made plans, and only yours', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 3), at = { x: 65.5, y: 23.5, z: 0 }, id = 'inferno:Two, one, two', of = () => tacticsFor(c, 'inferno', 'def').find((t) => t.id === id)!, usual = structuredClone(of().paths);
  setHold(c, 'inferno', 'A', [at]); assert.deepEqual(of().paths[0][0], at); assert.deepEqual(of().paths[2], usual[0], 'the next player takes the first spot worked out for the map'); assert.deepEqual(PRESETS.find((t) => t.id === id)!.paths, usual, 'opponents keep the usual ones');
  const again = parseSave(JSON.stringify(c)); assert.deepEqual(again.holds, { inferno: { A: [at] } }); const m = buildMatch(again, 'inferno'); m.skip(true); assert.ok(m.over);
  setHold(c, 'inferno', 'A', []); assert.deepEqual(of().paths, usual); assert.deepEqual(c.holds, {});
});
test('three full seasons run cleanly', () => {
  let c = newCareer('Test Five', 'TST', '#1f5fa8', 42);
  healthy(c);
  assert.equal(c.days.length, 20);
  const start = squad(c, mine(c)).reduce((n, p) => n + overall(p), 0);
  while (c.season < 4) {
    if (myGame(c)) { const { map, theirBan } = draftMap(c, 'inferno'); assert.ok(map !== 'inferno' && map !== theirBan); const m = buildMatch(c, map); m.skip(true); assert.ok(m.over); finishDay(c, m); } else finishDay(c, null);
    healthy(c);
    if (c.day === 0) console.log(`season ${c.season - 1} done, now ${TIERS[mine(c).div]}, money ${mine(c).money}. ${c.news[0].text}`);
    c = parseSave(JSON.stringify(c)); // a reload at any point must be safe
  }
  assert.ok(squad(c, mine(c)).reduce((n, p) => n + overall(p), 0) > start, 'training works');
});
test('every league team plays fourteen matches', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 7), n = new Map<number, number>();
  for (const d of c.days.filter((x) => x.kind === 'league')) for (const g of d.games) for (const t of [g.a, g.b]) n.set(t, (n.get(t) ?? 0) + 1);
  assert.ok(n.size === 48 && [...n.values()].every((v) => v === 14));
  assert.equal(table(c, 5).length, 8); assert.equal(today(c)!.kind, 'league');
});
test('transfers move the player and the money', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 9), me = mine(c);
  me.money = 1e6;
  const target = c.teams[40].ids.find((i) => !blocked(c, i))!, fee = asking(c, target);
  assert.ok(sign(c, target)); assert.equal(me.money, 1e6 - fee); healthy(c);
  const star = c.teams[0].ids[0];
  assert.match(blocked(c, star)!, /tier/); assert.equal(sign(c, star), false);
  c.offers.push({ player: target, team: 5, fee: 500 });
  assert.ok(acceptOffer(c, c.offers[0])); assert.equal(me.money, 1e6 - fee + 500); healthy(c);
  assert.equal(release(c, me.ids[0]), false, 'cannot go below five');
});
test('a new squad is the five you made up, all 15, and nobody shares a nickname with them', () => {
  const five = rookies(4).map((q, i) => ({ ...q, nick: i ? q.nick : 'Lulu', name: `Player ${i}`, country: 'BRA' })), taken = squad(newCareer('Test', 'TST', '#1f5fa8', 8), newCareer('Test', 'TST', '#1f5fa8', 8).teams[0])[0].nick; five[1].nick = taken.toUpperCase();
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 8, five), us = squad(c, mine(c)); healthy(c); assert.deepEqual(us.map(({ nick, name, country }) => ({ nick, name, country })), five); assert.deepEqual(us.map((p) => p.role), [...ROLES]); assert.ok(us.every((p) => p.age === ROOKIE && ROOKIE === 15 && p.potential > overall(p) + 5)); assert.equal(nation(c, mine(c)), 'BRA');
  assert.equal(Object.values(c.players).filter((p) => p.nick.toLowerCase() === taken).length, 1); assert.ok(squad(newCareer('Test', 'TST', '#1f5fa8', 9), mine(c)).every((p) => p.age === 15), 'also when the names are drawn');
  const levels = [1, 2, 3, 4, 5, 6].map((s) => { const x = newCareer('Test', 'TST', '#1f5fa8', s); return strength(x, mine(x)); }); assert.ok(Math.max(...levels) - Math.min(...levels) < 6, 'everyone starts about as strong: ' + levels.map(Math.round));
});
test('the ranking puts higher tiers first, then wins, and finds the best players', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 3), l = () => c.teams.map((t) => entry(c, t)), t = teamsByRank(l()); assert.deepEqual(t.map((e) => e.team.tier), t.map((_, i) => Math.floor(i / 8)));
  mine(c).won = 3; assert.equal(teamsByRank(l())[40].team.id, c.me); const [a, b] = squad(c, mine(c)); Object.assign(a, { kills: 30, deaths: 10, matches: 3 }); Object.assign(b, { kills: 20, deaths: 1, matches: 2 });
  assert.equal(playersByRank(l(), 'kills')[0].p.id, a.id); assert.equal(playersByRank(l(), 'ratio')[0].p.id, a.id, 'two matches are too few'); const o = playersByRank(l(), 'overall').map((v) => v.p.overall); assert.equal(o.length, 240); assert.ok(o.every((v, i) => !i || v <= o[i - 1]));
});
test('all plan statistics can be reset, and the plans stay', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 3); c.tactics.push({ ...structuredClone(tacticsFor(c, 'inferno', 'atk')[0]), id: 'own:1', own: true }); const m = buildMatch(c, 'inferno'); m.skip(true); finishDay(c, m); assert.ok(Object.keys(c.stats).length && Object.keys(c.form).length);
  forgetAll(c); const kept = parseSave(JSON.stringify(c)); assert.deepEqual([kept.stats, kept.form, kept.trials], [{}, {}, {}]); assert.equal(kept.tactics.length, 1); assert.equal(squad(kept, mine(kept))[0].matches, 1, 'player records stay');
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
    const c = newCareer('Test Five', 'TST', '#1f5fa8', seed); assert.ok(homes(c) >= 20 && homes(c) <= 43, `${homes(c)} of 47`);
    // An older save: countries at random, and one name edited by hand.
    const old = JSON.parse(JSON.stringify(c)) as Career; delete old.homes; const names: Record<string, string> = { BRA: 'Caio Moura', DNK: 'Mads Holt', FRA: 'Theo Garnier', POL: 'Marek Lis', FIN: 'Eero Salo' }, ks = Object.keys(names);
    for (const t of old.teams) t.ids.forEach((i, k) => { old.players[i].country = ks[k % 5]; old.players[i].name = names[ks[k % 5]]; }); for (const t of old.teams) old.players[t.ids[0]].name = 'My Own Name';
    const now = parseSave(JSON.stringify(old)); assert.ok(homes(now) >= 15, `${homes(now)} of 47 after loading`); assert.deepEqual(squad(now, mine(now)), squad(old, mine(old))); for (const t of now.teams) { assert.equal(now.players[t.ids[0]].name, 'My Own Name'); assert.equal(now.players[t.ids[0]].country, 'BRA'); } healthy(now);
    assert.deepEqual(parseSave(JSON.stringify(now)).players, now.players, 'only once'); for (const p of Object.values(c.players)) assert.ok(COUNTRIES.includes(p.country));
  }
});
test('best five fields the strongest, and those already playing keep their number', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 11), me = mine(c); me.money = 1e6; for (const p of squad(c, me)) for (const k of Object.keys(p.stats)) (p.stats as any)[k] = 40;
  const id = c.free.find((i) => !blocked(c, i))!; assert.ok(sign(c, id)); for (const k of Object.keys(c.players[id].stats)) (c.players[id].stats as any)[k] = 55;
  const weak = me.ids[2]; for (const k of Object.keys(c.players[weak].stats)) (c.players[weak].stats as any)[k] = 30; const before = [...me.ids];
  assert.ok(bestFive(c)); assert.deepEqual(me.ids, [before[0], before[1], id, before[3], before[4], weak]); assert.equal(bestFive(c), false);
});
test('saves from before a map was added, or after one was removed, still play', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 4), old = JSON.parse(JSON.stringify(c)); delete old.plan.train; for (const t of old.teams) { delete t.maps.train; t.maps.gone = 60; }
  old.practice = 'gone'; old.plan.gone = { atk: 'own:9', def: 'gone:Lean A' }; old.notes['3:gone'] = [4, 2, 6, 1]; old.form['gone:Rush A'] = { n: 5, w: 2, e: 2, s: 1 };
  old.tactics.push({ id: 'own:9', name: 'Mine', own: true, map: 'gone', side: 'atk', site: 'A', tempo: 'normal', nades: [], paths: Array.from({ length: 5 }, () => [{ x: 9, y: 9 }]) });
  const kept = parseSave(JSON.stringify(old)); assert.equal(kept.practice, 'dust2'); assert.ok(kept.teams.every((t) => t.maps.train >= 20));
  while (!myGame(kept)) finishDay(kept, null); const { map, theirBan } = draftMap(kept, 'dust2'); assert.equal(new Set(['dust2', map, theirBan]).size, 3);
  for (const id of [map, theirBan]) assert.ok(pool().some(a => a.id === id));
  const m = buildMatch(kept, 'train'); m.skip(true); assert.ok(m.over); finishDay(kept, m);
});
