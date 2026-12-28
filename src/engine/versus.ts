// Matches between two managers. The game server plays them, and every browser can play the same match again from what the server kept.
import { AUTO, autoPick, scout, type Form } from './auto.ts';
import { Match, type Buying, type Round, type Side } from './match.ts';
import { rngFrom, type Player, type Tactic } from './types.ts';

export { AUTO };
export type PlanKey = 'atk' | 'def' | 'ecoAtk' | 'ecoDef';
/** How a team enters a match. With more than one plan for a kind of round, Auto picks. */
export interface Lineup { name: string; tag: string; color: string; country: string | null; players: Player[]; know: number; buying: Buying; plans: Record<PlanKey, Tactic[]>; form: Record<string, Form> }
export interface Shown { name: string; tag: string; color: string; country: string | null; players: Player[]; know: number; buying: Buying }
/** Enough to play a match again. Of the tactics, only those that were used are in it. */
export interface Replay { map: string; seed: number; sides: [Shown, Shown]; plans: Tactic[]; /** The plan of each team in every round. */ script: [number, number][]; digest: string }

const turn = (n: 0 | 1) => (1 - n) as 0 | 1;
const turned = (q: Round): Round => ({ ...q, winner: turn(q.winner), plan: [q.plan[1], q.plan[0]], value: [q.value[1], q.value[0]], first: q.first === null ? null : turn(q.first) });
/** The result in one line. Two plays of a match are the same when this is. */
export const digest = (m: Match) => [m.score.join('-'), m.log.map((q) => `${q.winner}${q.how[0]}${q.how.length}`).join(''), m.f.map((f) => `${f.k}/${f.d}`).join(',')].join('|');

export function versus(map: string, teams: [Lineup, Lineup], seed: number): { match: Match; replay: Replay } {
  const r = rngFrom({ s: seed }), luck = rngFrom({ s: seed ^ 0x51f15e }), all = [...teams[0].plans.atk, ...teams[0].plans.def, ...teams[0].plans.ecoAtk, ...teams[0].plans.ecoDef], theirs = [...teams[1].plans.atk, ...teams[1].plans.def, ...teams[1].plans.ecoAtk, ...teams[1].plans.ecoDef];
  const sides = teams.map(({ name, tag, color, players, know, buying, plans }): Side => ({ name, tag, color, players, know, buying, atk: plans.atk[0], def: plans.def[0] })) as [Side, Side];
  const plan = (m: Pick<Match, 'log' | 'sides'>) => {
    for (const t of [0, 1] as const) {
      const { plans, form } = teams[t], view = t ? { log: m.log.map(turned), sides: [m.sides[1], m.sides[0]] as [Side, Side] } : m, seen = scout(undefined, view, (id) => (t ? all : theirs).find((q) => q.id === id));
      const pick = (k: PlanKey) => (plans[k].length > 1 ? autoPick(luck, plans[k], form, view, seen).plan : plans[k][0]), side = m.sides[t];
      side.atk = pick('atk'); side.def = pick('def'); side.eco = { atk: pick('ecoAtk'), def: pick('ecoDef') };
    }
  };
  plan({ log: [], sides }); const match = new Match(map, sides, r); match.onRound = () => plan(match); match.skip(true);
  const used: Tactic[] = [], script = match.log.map((q) => q.plan.map((id, t) => { const p = (t ? theirs : all).find((x) => x.id === id)!; let i = used.indexOf(p); if (i < 0) i = used.push(p) - 1; return i; }) as [number, number]);
  return { match, replay: { map, seed, sides: teams.map(({ name, tag, color, country, players, know, buying }) => ({ name, tag, color, country, players, know, buying })) as [Shown, Shown], plans: used, script, digest: digest(match) } };
}
/** The same match again, from the first second. */
export function again(q: Replay): Match {
  const plan = (sides: [Side, Side], round: number) => { for (const t of [0, 1] as const) sides[t].atk = sides[t].def = q.plans[q.script[Math.min(round, q.script.length - 1)][t]]; };
  const sides = q.sides.map(({ name, tag, color, players, know, buying }): Side => ({ name, tag, color, players: structuredClone(players), know, buying, atk: q.plans[0], def: q.plans[0] })) as [Side, Side];
  plan(sides, 0); const m = new Match(q.map, sides, rngFrom({ s: q.seed })); m.onRound = () => plan(m.sides, m.round); return m;
}
/** A finished match seen from the other bench, so that your team comes first. */
export function flip(m: Match): Match { m.score.reverse(); m.sides.reverse(); m.alone.reverse(); m.log = m.log.map(turned); m.tr = turn(m.tr); for (const f of m.f) f.team = turn(f.team); return m; }
