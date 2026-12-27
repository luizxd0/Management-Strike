// What happened in the rounds a plan was used: how they ended, who fell first, and where.
import { expected } from './auto.ts';
import type { Match as Full } from './match.ts';
type Match = Pick<Full, 'log' | 'sides'>;

export interface PlanStats {
  /** Rounds, wins, and the wins an average plan would have brought with the same money and players. */
  n: number; w: number; x: number;
  /** Rounds with the bomb planted, and how many of those your team won. */
  planted: number; held: number;
  /** Rounds in which your team got the first kill. */
  first: number;
  /** How the rounds you lost were lost. */
  lost: Record<string, number>;
  /** By place in the five: kills, deaths, and times they were the first of the team to fall. */
  k: number[]; d: number[]; f: number[];
  /** The latest places where someone fell: who, and where on the map. */
  falls: [slot: number, x: number, y: number][];
  /** Rounds and wins before you last changed the plan: part of the count above in matches, separate from it in practice. */
  before?: [n: number, w: number];
}
export const FALLS = 90;
export const empty = (): PlanStats => ({ n: 0, w: 0, x: 0, planted: 0, held: 0, first: 0, lost: {}, k: [0, 0, 0, 0, 0], d: [0, 0, 0, 0, 0], f: [0, 0, 0, 0, 0], falls: [] });
/** Adds your team's rounds in a match to the plans that were used. */
export function tally(all: Record<string, PlanStats>, m: Match) {
  for (const q of m.log) {
    const s = (all[q.plan[0]] ??= empty()), won = q.winner === 0;
    s.n++; s.w += +won; s.x += expected(m, q); s.first += +(q.first === 0); if (!won) s.lost[q.how] = (s.lost[q.how] ?? 0) + 1;
    if (q.planted) { s.planted++; s.held += +won; }
    q.kills.forEach((k, i) => { s.k[i] += k; }); q.falls.forEach(([i], n) => { s.d[i]++; if (!n) s.f[i]++; });
    s.falls = [...s.falls, ...q.falls].slice(-FALLS);
  }
}
/** Marks where a plan was changed, so the rounds after it can be told apart. */
export const changed = (s: PlanStats | undefined) => { if (s?.n) s.before = [s.n, s.w]; };
const five = (l: unknown) => Array.isArray(l) && l.length === 5 && l.every(Number.isFinite);
/** For saves: keeps only complete, sensible entries. */
export const valid = (s: any): s is PlanStats => !!s && [s.n, s.w, s.x, s.planted, s.held, s.first].every(Number.isFinite) && [s.k, s.d, s.f].every(five) && Array.isArray(s.falls) && s.falls.every((q: unknown) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite))
  && !!s.lost && typeof s.lost === 'object' && Object.values(s.lost).every(Number.isFinite) && (s.before === undefined || (Array.isArray(s.before) && s.before.length === 2 && s.before.every(Number.isFinite)));
