// Auto tactics: learns which plans work for your team and picks one before every round.
//
// Winning a round says little by itself: a rich team wins with any plan. So each round is scored as the result
// minus the chance of winning it, given both teams' equipment and skill. A plan's rating is what it adds on top.
// Picks use Thompson sampling: draw a plausible rating for each plan and take the best draw. Plans that are barely
// known vary a lot, so they get tried; proven plans come up most often, and poor ones fade out.
import { ARENA, dist, siteCentre } from './maps.ts';
import { overall, type Rng, type Tactic } from './types.ts';
import type { Match as Full, Round } from './match.ts';
/** The parts of a match that matter here. */
type Match = Pick<Full, 'log' | 'sides'>;

export const AUTO = 'auto';
/** What is known about one plan: rounds and wins to show, and a slowly fading weight and score to learn from. */
export interface Form { n: number; w: number; e: number; s: number }

/** Luck in one round, and how far plans tend to differ: overall, today against this opponent, and by site. From simulated rounds. */
const NOISE = 0.19, SPREAD = 0.07, TODAY = 0.05, SITE = 0.04, FADE = 0.99;
/** Cost of being predictable: opponents lean toward a site you have just attacked. */
const SAME_SITE = 0.025, SAME_PLAN = 0.015;
/** What it is worth to defend where they attack, or attack where they do not defend. */
const READ = 0.22;
/** A rush lives or dies by how many are waiting; a slow spread hardly cares. */
const EXPOSED = { fast: 1.6, normal: 0.8, slow: 0.3 };
/** Rounds seen of one opponent on one map: attacks on A and B, defences counted, and how far those leaned to A. */
export type Notes = [a: number, b: number, defences: number, lean: number];

/** Where a plan puts its weight: 1 is all A, -1 is all B. */
export function lean(t: Tactic): number {
  if (t.side === 'atk') return t.site === 'A' ? 1 : -1;
  const m = ARENA.get(t.map); if (!m) return 0;
  const A = siteCentre(m, 'A'), B = siteCentre(m, 'B'), l = t.paths.flatMap((p) => p.slice(-1));
  return l.reduce((n, q) => n + (dist(q, B) - dist(q, A)) / (dist(q, A) + dist(q, B)), 0) / (l.length || 1);
}
/** Adds the opponent's rounds in a match to your notes. `find` looks a plan up by id. */
export function scout(old: Notes | undefined, m: Match, find: (id: string) => Tactic | undefined): Notes {
  const n: Notes = old ? [...old] : [0, 0, 0, 0];
  for (const q of m.log) { const t = find(q.plan[1]); if (!t) continue; if (t.side === 'def') { n[2]++; n[3] += lean(t); } else n[t.site === 'A' ? 0 : 1]++; }
  return n;
}
/** How likely they are to attack A, and how far their defence leans to A. Few rounds seen means little said. */
export const read = (n: Notes) => ({ attackA: (n[0] + 2) / (n[0] + n[1] + 4), lean: n[3] / (n[2] + 3) });

const level = (m: Match, t: 0 | 1) => m.sides[t].players.reduce((n, p) => n + overall(p), 0) / m.sides[t].players.length;
/** Your chance of winning a round before it starts. Fitted to simulated rounds. */
export function expected(m: Match, q: Round): number {
  const attacking = (q.side === 'atk') === (q.winner === 0);
  return 1 / (1 + Math.exp(-((attacking ? 0.125 : -0.125) + 3.3 * Math.tanh((q.value[0] - q.value[1]) / 24000) + 0.041 * (level(m, 0) - level(m, 1)))));
}
const surplus = (m: Match, q: Round) => +(q.winner === 0) - expected(m, q);

/** Adds a finished match to what is known about each plan. */
export function learn(form: Record<string, Form>, m: Match) {
  for (const q of m.log) {
    const f = (form[q.plan[0]] ??= { n: 0, w: 0, e: 0, s: 0 });
    f.n++; f.w += +(q.winner === 0); f.e = f.e * FADE + 1; f.s = f.s * FADE + surplus(m, q);
  }
}
/** Middle and variance of a rating after `n` rounds adding up to `s`, starting from a spread of `sd` around zero. */
const rate = (n: number, s: number, sd: number) => { const k = n + NOISE / (sd * sd); return { mid: s / k, sd: Math.sqrt(NOISE / k) }; };
const bell = (r: Rng) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.2832 * r());
export const rating = (f: Form | undefined) => rate(f?.e ?? 0, f?.s ?? 0, SPREAD).mid;
/** A plan with nothing drawn on it is a draft, so Auto leaves it alone. */
const ready = (t: Tactic) => t.paths.some((l) => l.length);

/** Picks a plan for the coming round and says why. */
export function autoPick(r: Rng, all: Tactic[], form: Record<string, Form>, m: Match, notes: Notes = [0, 0, 0, 0]): { plan: Tactic; why: string } {
  const list = all.filter(ready), last = m.log.at(-1), site = new Map(all.map((t) => [t.id, t.side === 'atk' ? t.site : '']));
  const them = read(notes);
  const scored = (list.length ? list : all).map((plan) => {
    const mine = m.log.filter((q) => q.plan[0] === plan.id), near = plan.side === 'atk' ? m.log.filter((q) => site.get(q.plan[0]) === plan.site) : [];
    const sum = (l: Round[]) => l.reduce((n, q) => n + surplus(m, q), 0);
    const long = rate(form[plan.id]?.e ?? 0, form[plan.id]?.s ?? 0, SPREAD), now = rate(mine.length, sum(mine), TODAY), here = rate(near.length, sum(near), SITE);
    const repeat = last ? (last.plan[0] === plan.id ? SAME_PLAN : 0) + (plan.side === 'atk' && site.get(last.plan[0]) === plan.site ? SAME_SITE : 0) : 0;
    const edge = READ * (plan.side === 'def' ? lean(plan) * (them.attackA * 2 - 1) : -lean(plan) * them.lean * EXPOSED[plan.tempo]);
    return { plan, edge, score: edge + long.mid + now.mid + here.mid - repeat + bell(r) * Math.hypot(long.sd, now.sd * 0.5), now: now.mid + here.mid, mine };
  }).sort((a, b) => b.score - a.score);
  const { plan, now, mine, edge } = scored[0], fair = scored.reduce((n, x) => n + x.edge, 0) / scored.length, f = form[plan.id], won = mine.filter((q) => q.winner === 0).length, from = last && site.get(last.plan[0]);
  const why = edge - fair > 0.012 ? (plan.side === 'def' ? `they favour ${them.attackA > 0.5 ? 'A' : 'B'}` : `their defence leans ${them.lean > 0 ? 'A' : 'B'}`)
    : (f?.n ?? 0) + mine.length < 4 ? 'trying it out'
    : mine.length > 1 && won * 2 > mine.length && now > 0 ? `won ${won} of ${mine.length} this match`
    : f && f.n >= 10 && rating(f) > 0.015 ? `wins ${Math.round((100 * f.w) / f.n)}% of its rounds`
    : plan.side === 'atk' && from && from !== plan.site ? 'switching site'
    : 'staying unpredictable';
  return { plan, why };
}
