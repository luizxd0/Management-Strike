import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTO } from '../src/engine/auto.ts';
import * as C from '../src/engine/career.ts';
import { COUNTRIES, NATIONAL, TIERS, SQUAD_MIN, bestFive, drilled, fit, join, knows, startOver, wages, nation, swap, buildMatch, draftMap, finishDay, forgetAll, mine, myGame, newCareer, parseSave, rookies, setHold, squad, strength, table, tacticsFor, today, type Career } from '../src/engine/career.ts';
import { pool } from '../src/engine/maps.ts';
import { PRESETS, ROLES, overall } from '../src/engine/types.ts';
import type { Club } from '../src/engine/club.ts';
import { entry, playersByRank, teamsByRank } from '../src/engine/ranking.ts';

function healthy(c: Career) {
  const all = c.teams.flatMap((t) => t.ids);
  assert.equal(new Set(all).size, all.length, 'nobody is in two places');
  assert.equal(all.length, Object.keys(c.players).length, 'nobody is lost');
  for (const t of c.teams) assert.ok(t.id === c.me ? t.ids.length >= SQUAD_MIN : t.ids.length === 5);
  for (const i of TIERS.keys()) assert.equal(c.teams.filter((t) => t.div === i).length, 8);
  for (const p of Object.values(c.players)) assert.ok(Number.isFinite(overall(p)) && overall(p) > 10 && overall(p) < 98);
}
test('a new manager starts in the Neighborhood, below Tier 4', () => {
  assert.deepEqual(TIERS.slice(-2), ['Tier 4', 'Neighborhood']);
  for (const seed of [1, 2, 3]) { const c = newCareer('Test Five', 'TST', '#1f5fa8', seed), mean = (d: number) => c.teams.filter((t) => t.div === d).reduce((n, t) => n + strength(c, t), 0) / 8; assert.equal(TIERS[mine(c).div], 'Neighborhood'); assert.ok(mean(5) < mean(4) - 4, 'the opponents there are weaker'); }
});
test('careers from before the Neighborhood keep their tier and get eight new teams below', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 11); while (c.day < 9) { const g = myGame(c); if (g) { const m = buildMatch(c, 'inferno'); m.skip(true); finishDay(c, m); } else finishDay(c, null); }
  // Taken back to the older shape: 40 teams, yours in Tier 4, and a cup without beginners.
  const old = JSON.parse(JSON.stringify(c)) as Career, gone = old.teams.splice(40), me = old.teams[39]; for (const t of gone) for (const i of t.ids) delete old.players[i]; old.me = 39; me.name = 'Old Club';
  for (const d of old.days) d.games = d.kind === 'league' ? d.games.filter((g) => g.a < 40) : d.games.filter((g) => g.a < 40 && g.b < 40);
  const kept = { won: me.won, lost: me.lost, ids: [...me.ids] }, now = parseSave(JSON.stringify(old)), mineNow = mine(now);
  assert.equal(now.teams.length, 48); assert.equal(TIERS[mineNow.div], 'Tier 4'); assert.deepEqual({ won: mineNow.won, lost: mineNow.lost, ids: mineNow.ids }, kept); healthy(now);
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
    if (c.day === 0) console.log(`season ${c.season - 1} done, now ${TIERS[mine(c).div]}. ${c.news[0].text}`);
    c = parseSave(JSON.stringify(c)); // a reload at any point must be safe
  }
  assert.equal(squad(c, mine(c)).reduce((n, p) => n + overall(p), 0), start, 'practice leaves your real players alone'); assert.ok(fit(c, mine(c)) > strength(c, mine(c)) + 1, 'but they get better at practice'); assert.ok(c.rating! > 0 && c.rating !== 1000);
});
test('every league team plays fourteen matches', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 7), n = new Map<number, number>();
  for (const d of c.days.filter((x) => x.kind === 'league')) for (const g of d.games) for (const t of [g.a, g.b]) n.set(t, (n.get(t) ?? 0) + 1);
  assert.ok(n.size === 48 && [...n.values()].every((v) => v === 14));
  assert.equal(table(c, 5).length, 8); assert.equal(today(c)!.kind, 'league');
});
/** A squad as the game server sends it. */
const club = (n: number, more: Partial<Club> = {}): Club => { const five = newCareer('x', 'X', '#1f5fa8', 77), l = five.teams.slice(0, 2).flatMap((t) => squad(five, t)).slice(0, n).map((p, i) => ({ ...p, id: 1e6 + i })); return { id: 1, name: 'Server Squad', tag: 'SRV', color: '#aa3300', money: 5, rating: 1000, won: 0, lost: 0, diff: 0, place: 1, of: 1, practice: 'nuke', know: { nuke: 99 }, rookieAt: 0, fresh: true, players: l, matches: [], ...more }; };
test('what players learn in practice stays there, and starting over wipes it with every record', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 9), k = club(6); join(c, k); const me = mine(c), real = JSON.stringify(squad(c, me)), first = JSON.stringify(c.teams[3]); c.tactics.push({ ...structuredClone(tacticsFor(c, 'nuke', 'atk')[0]), id: 'own:1', own: true, name: 'Kept' });
  for (let i = 0; i < 4; i++) { if (!myGame(c)) { finishDay(c, null); continue; } const m = buildMatch(c, draftMap(c, 'nuke').map); m.skip(true); finishDay(c, m); }
  assert.equal(JSON.stringify(squad(c, me)), real, 'the real squad is untouched'); const [p] = drilled(c, me); assert.ok(p.matches >= 3 && p.kills > 0 && p.stats[p.focus] > squad(c, me)[0].stats[p.focus]); assert.ok(fit(c, me) > strength(c, me) && drilled(c, me)[5].matches === 0 && knows(c, me, c.practice) > (me.maps[c.practice] ?? 0) || me.maps[c.practice] >= 99);
  const kept = parseSave(JSON.stringify(c)); assert.equal(fit(kept, mine(kept)), fit(c, me)); join(kept, k); assert.equal(fit(kept, mine(kept)), fit(c, me), 'the server sending your squad again changes nothing'); const m = buildMatch(c, 'dust2'); assert.equal(m.f[0].p.stats[p.focus], p.stats[p.focus], 'matches use it');
  const gone = club(6); gone.players.splice(0, 1); join(kept, gone); assert.ok(!(k.players[0].id in kept.drill!.players), 'and it leaves with the player'); wages(c, me);
  startOver(c, 77); const now = mine(c); healthy(c); alone(c); assert.deepEqual([c.season, c.day, c.rating, c.drill, now.won, now.lost, Object.keys(c.form).length, Object.keys(c.stats).length, Object.keys(c.notes).length], [1, 0, undefined, undefined, 0, 0, 0, 0, 0]); assert.equal(JSON.stringify(squad(c, now)), real); assert.equal(fit(c, now), strength(c, now)); assert.notEqual(JSON.stringify(c.teams[3]), first); assert.equal(c.tactics[0].name, 'Kept'); assert.ok(c.teams.every((t) => t.id === c.me || t.ids.every((i) => c.players[i].matches === 0))); healthy(parseSave(JSON.stringify(c)));
});
test('the squad the server keeps takes the place of the one in your career', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 9), k = club(6); squad(c, c.teams[0])[0].nick = k.players[0].nick.toUpperCase(); join(c, k); const me = mine(c); healthy(c); alone(c); assert.deepEqual([me.name, me.tag, me.color, me.maps.nuke, c.practice], ['Server Squad', 'SRV', '#aa3300', 99, 'nuke']); assert.deepEqual(squad(c, me), k.players);
  const less = club(6); less.players.splice(1, 1); join(c, less); assert.deepEqual(me.ids, less.players.map((p) => p.id)); healthy(c); healthy(parseSave(JSON.stringify(c)));
});
const alone = (c: Career) => { const l = Object.values(c.players); for (const k of ['nick', 'name'] as const) assert.equal(new Set(l.map((p) => p[k].toLowerCase())).size, l.length, `every ${k} once`); };
test('a new squad is the five you made up, and nobody shares a name with anyone', () => {
  const five = rookies(4).map((q, i) => ({ ...q, nick: i ? q.nick : 'Lulu', name: `Player ${i}`, country: 'BRA' })), taken = squad(newCareer('Test', 'TST', '#1f5fa8', 8), newCareer('Test', 'TST', '#1f5fa8', 8).teams[0])[0].nick; five[1].nick = taken.toUpperCase();
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 8, five), us = squad(c, mine(c)); healthy(c); assert.deepEqual(us.map(({ nick, name, country }) => ({ nick, name, country })), five); assert.deepEqual(us.map((p) => p.role), [...ROLES]); assert.ok(us.every((p) => p.potential > overall(p) + 5)); assert.equal(nation(c, mine(c)), 'BRA');
  assert.equal(Object.values(c.players).filter((p) => p.nick.toLowerCase() === taken).length, 1); alone(c);
  // An older save: shared names, and ages.
  const old = structuredClone(c), [p, q] = squad(old, old.teams[0]); p.name = 'Player 1'; q.nick = 'LULU'; for (const x of Object.values(old.players)) (x as any).age = 20; const back = parseSave(JSON.stringify(old)); alone(back); assert.deepEqual(squad(back, mine(back)).map(({ nick, name }) => ({ nick, name })), five.map(({ nick, name }) => ({ nick, name }))); assert.ok(!JSON.stringify(back.players).includes('"age"'));
  assert.deepEqual(parseSave(JSON.stringify(back)).players, back.players, 'and then nothing changes any more');
  const levels = [1, 2, 3, 4, 5, 6].map((s) => { const x = newCareer('Test', 'TST', '#1f5fa8', s); return strength(x, mine(x)); }); assert.ok(Math.max(...levels) - Math.min(...levels) < 6, 'everyone starts about as strong: ' + levels.map(Math.round));
});
test('the ranking puts higher tiers first, then wins, and finds the best players', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 3), l = () => c.teams.map((t) => entry(c, t)), t = teamsByRank(l()); assert.deepEqual(t.map((e) => e.team.tier), t.map((_, i) => Math.floor(i / 8)));
  mine(c).won = 3; assert.equal(teamsByRank(l())[40].team.id, c.me); const [a, b] = squad(c, mine(c)); c.drill = { maps: {}, players: { [a.id]: { gain: {}, kills: 30, deaths: 10, matches: 3 }, [b.id]: { gain: {}, kills: 20, deaths: 1, matches: 2 } } };
  assert.equal(playersByRank(l(), 'kills')[0].p.id, a.id); assert.equal(playersByRank(l(), 'ratio')[0].p.id, a.id, 'two matches are too few'); const o = playersByRank(l(), 'overall').map((v) => v.p.overall); assert.equal(o.length, 240); assert.ok(o.every((v, i) => !i || v <= o[i - 1]));
});
test('all plan statistics can be reset, and the plans stay', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 3); c.tactics.push({ ...structuredClone(tacticsFor(c, 'inferno', 'atk')[0]), id: 'own:1', own: true }); const m = buildMatch(c, 'inferno'); m.skip(true); finishDay(c, m); assert.ok(Object.keys(c.stats).length && Object.keys(c.form).length);
  forgetAll(c); const kept = parseSave(JSON.stringify(c)); assert.deepEqual([kept.stats, kept.form, kept.trials], [{}, {}, {}]); assert.equal(kept.tactics.length, 1);
});
test('damaged saves are rejected', () => { assert.throws(() => parseSave('{"v":1}')); assert.throws(() => parseSave('nope')); });
test('a team counts as from a country once three starters share it', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 5), me = mine(c); join(c, club(6)); const five = squad(c, me); assert.equal(NATIONAL, 3);
  ['BRA', 'BRA', 'DNK', 'FRA', 'KOR'].forEach((x, i) => { five[i].country = x; }); assert.equal(nation(c, me), null);
  five[2].country = 'BRA'; assert.equal(nation(c, me), 'BRA');
  const sixth = me.ids[5]; c.players[sixth].country = 'POL'; assert.equal(nation(c, me), 'BRA', 'the bench does not count');
  assert.ok(swap(c, sixth, five[0].id)); assert.equal(nation(c, me), null); assert.equal(me.ids[0], sixth); assert.equal(me.ids[5], five[0].id); healthy(c);
  assert.equal(swap(c, sixth, sixth), false); assert.equal(swap(c, sixth, c.teams[0].ids[0]), false);
});
test('most computer teams have a home country, also in older saves, and your team is left alone', () => {
  const homes = (c: Career) => c.teams.filter((t) => t.id !== c.me && nation(c, t)).length;
  for (const seed of [1, 2, 3]) {
    const c = newCareer('Test Five', 'TST', '#1f5fa8', seed); assert.ok(homes(c) >= 20 && homes(c) <= 43, `${homes(c)} of 47`);
    // An older save: countries at random, and one name edited by hand.
    const old = JSON.parse(JSON.stringify(c)) as Career; delete old.homes; const names: Record<string, string> = { BRA: 'Caio Moura', DNK: 'Mads Holt', FRA: 'Theo Garnier', POL: 'Marek Lis', FIN: 'Eero Salo' }, ks = Object.keys(names);
    for (const t of old.teams) t.ids.forEach((i, k) => { old.players[i].country = ks[k % 5]; old.players[i].name = names[ks[k % 5]]; }); for (const t of old.teams) old.players[t.ids[0]].name = `My Own Name ${t.id}`;
    const now = parseSave(JSON.stringify(old)); assert.ok(homes(now) >= 15, `${homes(now)} of 47 after loading`); assert.deepEqual(squad(now, mine(now)), squad(old, mine(old))); for (const t of now.teams) { assert.equal(now.players[t.ids[0]].name, `My Own Name ${t.id}`); assert.equal(now.players[t.ids[0]].country, 'BRA'); } healthy(now);
    assert.deepEqual(parseSave(JSON.stringify(now)).players, now.players, 'only once'); for (const p of Object.values(c.players)) assert.ok(COUNTRIES.includes(p.country));
  }
});
test('best five fields the strongest, and those already playing keep their number', () => {
  const c = newCareer('Test Five', 'TST', '#1f5fa8', 11), me = mine(c); join(c, club(6)); for (const p of squad(c, me)) for (const k of Object.keys(p.stats)) (p.stats as any)[k] = 40;
  const id = me.ids[5]; for (const k of Object.keys(c.players[id].stats)) (c.players[id].stats as any)[k] = 55;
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
test('ready-made plans can be deleted and restored, but one that can be played always stays', () => {
  const c = C.newCareer('T', 'T', '#1f5fa8', 5), ids = () => C.tacticsFor(c, 'dust2', 'atk').map((t) => t.id), all = ids(), using = C.tactic(c, 'dust2', 'atk').id, others = JSON.stringify([C.tacticsFor(c, 'dust2', 'def'), C.tacticsFor(c, 'dust2', 'atk', true), C.tacticsFor(c, 'inferno', 'atk')]);
  c.form[using] = { n: 4, w: 2, e: 2, s: 0 } as any; assert.ok(C.deletePlan(c, using)); assert.ok(!ids().includes(using)); assert.ok(ids().includes(C.tactic(c, 'dust2', 'atk').id)); assert.equal(c.plan.dust2.atk, C.tactic(c, 'dust2', 'atk').id); assert.ok(c.form[using], 'its record waits for it');
  c.tactics.push({ ...structuredClone(PRESETS.find((t) => t.id === all[0])!), id: 'own:1', own: true }, { ...structuredClone(PRESETS.find((t) => t.id === all[0])!), id: 'own:2', own: true, paths: [[], [], [], [], []] });
  for (const id of ids().filter((k) => !k.startsWith('own:'))) assert.ok(C.deletePlan(c, id)); assert.deepEqual(ids(), ['own:1', 'own:2']); assert.equal(C.deletePlan(c, 'own:1'), false, 'an empty plan cannot be played'); assert.ok(C.deletePlan(c, 'own:2')); assert.equal(C.deletePlan(c, 'own:1'), false);
  for (const auto of [false, true]) { if (auto) C.setPlan(c, 'dust2', 'atk', AUTO); assert.equal(C.tactic(c, 'dust2', 'atk').id, 'own:1'); const m = C.buildMatch(c, 'dust2'); m.skip(true); assert.ok(m.over); }
  const back = C.parseSave(JSON.stringify(c)); assert.deepEqual(back.gone, c.gone); assert.equal(C.goneFrom(back, 'dust2', 'atk').length, all.length); assert.deepEqual(C.parseSave(JSON.stringify({ ...c, gone: ['x', 5, null] })).gone, ['x']);
  assert.equal(JSON.stringify([C.tacticsFor(c, 'dust2', 'def'), C.tacticsFor(c, 'dust2', 'atk', true), C.tacticsFor(c, 'inferno', 'atk')]), others, 'other lists stay as they were');
  c.tactics = []; assert.deepEqual(ids(), all, 'with nothing left to play, they come back'); C.restorePlans(c, 'dust2', 'atk'); assert.deepEqual(ids(), all); assert.equal(C.goneFrom(c, 'dust2', 'atk').length, 0);
});
