// Balance report: node tests/balance.ts [map]. Attack win rate for each pair of plans, equal teams.
import { ARENAS } from '../src/engine/maps.ts';
import { PRESETS, ROLES, STATS, rngFrom, type Player, type Stat } from '../src/engine/types.ts';
import { Match, type Side } from '../src/engine/match.ts';
const five = (): Player[] => ROLES.map((role, id) => ({ id, nick: '', name: '', country: '', age: 22, role, potential: 90, energy: 100, focus: 'aim', kills: 0, deaths: 0, matches: 0, stats: Object.fromEntries(STATS.map((s) => [s, 60])) as Record<Stat, number> }));
for (const a of ARENAS.filter((x) => !process.argv[2] || x.id === process.argv[2])) {
  const atk = PRESETS.filter((t) => t.map === a.id && t.side === 'atk' && !t.eco), def = PRESETS.filter((t) => t.map === a.id && t.side === 'def' && !t.eco), started = Date.now();
  let W = 0, N = 0;
  const rows = atk.map((x) => [x.name, ...def.map((d) => {
    let w = 0, n = 0;
    for (let s = 0; s < 3; s++) {
      const side = (): Side => ({ name: '', tag: '', color: '', players: five(), know: 50, atk: x, def: d, buying: 'auto' });
      const m = new Match(a.id, [side(), side()], rngFrom({ s: s * 977 + 3 }));
      while (!m.over) { const k = m.attackers, r = m.round; m.skip(false); if (m.round === r) break; n++; if (m.log.at(-1)!.winner === k) w++; }
    }
    W += w; N += n;
    return (w / n).toFixed(2);
  })]);
  console.log(`${a.name}: attack ${(W / N).toFixed(2)}, ${Math.round((Date.now() - started) / 54)} ms per match`);
  console.table(rows);
}
