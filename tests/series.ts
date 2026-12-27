// Plays many matches between two teams and prints JSON. Run in parallel by match.test.ts:
//   node tests/series.ts <matches> <levelA> <levelB> [skill raised to 95 for A] [map]
import { ARENAS } from '../src/engine/maps.ts';
import { PRESETS, ROLES, STATS, rngFrom, type Player, type Stat } from '../src/engine/types.ts';
import { Match, type Side } from '../src/engine/match.ts';

const [n, a, b] = process.argv.slice(2, 5).map(Number), skill = process.argv[5], only = process.argv[6];
const five = (v: number, up?: string): Player[] => ROLES.map((role, id) => ({ id, nick: '', name: '', country: '', age: 22, role, potential: 90, energy: 100, focus: 'aim', kills: 0, deaths: 0, matches: 0,
  stats: Object.fromEntries(STATS.map((s) => [s, s === up ? 95 : v])) as Record<Stat, number> }));
let wins = 0, atk = 0, rounds = 0;
for (let i = 0; i < n; i++) {
  const rng = rngFrom({ s: i * 7919 + a * 31 + b }), map = only || ARENAS[i % ARENAS.length].id;
  const plan = (side: string) => { const l = PRESETS.filter((t) => t.map === map && t.side === side && !t.eco); return l[Math.floor(rng() * l.length)]; };
  const side = (players: Player[]): Side => ({ name: '', tag: '', color: '', players, know: 50, buying: 'auto', atk: plan('atk'), def: plan('def') });
  const m = new Match(map, [side(five(a, skill)), side(five(b))], rng);
  m.onRound = () => { for (const s of m.sides) { s.atk = plan('atk'); s.def = plan('def'); } };
  while (!m.over) { const k = m.attackers, r = m.round; m.skip(false); if (m.round === r) break; rounds++; if (m.log.at(-1)!.winner === k) atk++; }
  if (m.score[0] > m.score[1]) wins++;
}
console.log(JSON.stringify({ win: wins / n, atk: atk / rounds, rounds: rounds / n }));
