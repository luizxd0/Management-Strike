// What a finished match looked like in numbers, for the page that ends it.
import type { Fighter, Match, Round } from './match.ts';

export type Pair = [number, number];
/** Which team attacked in a round. */
export const attacker = (q: Round): 0 | 1 => (q.side === 'atk' ? q.winner : ((1 - q.winner) as 0 | 1));
/** Everything the page shows, counted from the match. */
export function summary(m: Match) {
  const count = (f: (q: Round, t: 0 | 1) => boolean): Pair => [0, 1].map((t) => m.log.filter((q) => f(q, t as 0 | 1)).length) as Pair;
  const kills = m.kills.filter((k) => k.by.team !== k.who.team), of = (t: number, f: (k: (typeof kills)[number]) => boolean = () => true) => kills.filter((k) => k.by.team === t && f(k)).length;
  // Halves of twelve, then everything after the 24th round together.
  const parts = [[0, 12], [12, 24], [24, 999]].map(([a, b]) => m.log.slice(a, b)).filter((l) => l.length), best = [...m.f].sort((a, b) => m.rating(b) - m.rating(a));
  return {
    parts: parts.map((l, i) => ({ name: ['First half', 'Second half', 'Extra time'][i], score: [0, 1].map((t) => l.filter((q) => q.winner === t).length) as Pair, side: i < 2 ? (attacker(l[0]) === 0 ? 'TR' : 'CT') : '' })),
    // The best of the winning side, unless someone on the losing side was clearly better.
    star: ((w) => { const top = best.find((f) => f.team === w)!; return m.rating(best[0]) > m.rating(top) + 0.25 ? best[0] : top; })(m.score[0] > m.score[1] ? 0 : 1),
    first: count((q, t) => q.first === t), asTR: count((q, t) => q.winner === t && attacker(q) === t), asCT: count((q, t) => q.winner === t && attacker(q) !== t), plants: count((q, t) => q.planted && attacker(q) === t), defuses: count((q, t) => q.how === 'Bomb defused' && q.winner === t),
    heads: [0, 1].map((t) => Math.round((100 * of(t, (k) => k.head)) / Math.max(1, of(t)))) as Pair, damage: [0, 1].map((t) => Math.round(m.f.filter((f) => f.team === t).reduce((n, f) => n + f.dmg, 0) / m.round)) as Pair, clutches: [0, 1].map((t) => m.feats.filter((x) => x.kind === 'Clutch' && x.by.team === t).length) as Pair,
    player: (f: Fighter) => { const own = kills.filter((k) => k.by === f), opening = new Map<number, Fighter>(); for (const k of kills) if (!opening.has(k.round)) opening.set(k.round, k.by); return { heads: own.length ? Math.round((100 * own.filter((k) => k.head).length) / own.length) : 0, first: [...opening.values()].filter((x) => x === f).length }; },
    plans: [...new Set(m.log.map((q) => q.plan[0]))].map((id) => { const l = m.log.filter((q) => q.plan[0] === id); return { id, n: l.length, w: l.filter((q) => q.winner === 0).length, side: attacker(l[0]) === 0 ? 'Terrorist' : 'Counter-Terrorist' }; }).sort((a, b) => b.n - a.n),
  };
}
