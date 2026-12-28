// Who is best: teams and players, in your own career and between everyone who plays.
import { drilled, fit, nation, type Career, type Team } from './career.ts';
import { overall, type Player } from './types.ts';

export interface RankedTeam { id: number; name: string; tag: string; color: string; country: string | null; tier: number; season: number; won: number; lost: number; diff: number; titles: number; cups: number; strength: number; /** Only clubs of real managers have one. */ rating?: number }
export interface RankedPlayer { id: number; nick: string; name: string; country: string; role: string; overall: number; matches: number; kills: number; deaths: number; face?: number }
/** A team with its players. `by` is the manager, when it belongs to a real one. */
export interface Entry { team: RankedTeam; players: RankedPlayer[]; by?: string }

export const tenth = (n: number) => Math.round(n * 10) / 10;
export const player = (p: Player): RankedPlayer => ({ id: p.id, nick: p.nick, name: p.name, country: p.country, role: p.role, overall: tenth(overall(p)), matches: p.matches, kills: p.kills, deaths: p.deaths, ...(p.face !== undefined && { face: p.face }) });
/** A team as it stands in your practice league. */
export const entry = (c: Career, t: Team): Entry => ({ team: { id: t.id, name: t.name, tag: t.tag, color: t.color, country: nation(c, t), tier: t.div, season: c.season, won: t.won, lost: t.lost, diff: t.diff, titles: t.titles, cups: t.cups, strength: tenth(fit(c, t)) }, players: drilled(c, t).map(player) });

/** Clubs by rating. In the practice league: the highest tier first, then matches won and round difference this season. */
export const teamsByRank = (l: Entry[]) => [...l].sort(({ team: a }, { team: b }) => (b.rating ?? 0) - (a.rating ?? 0) || a.tier - b.tier || b.won - a.won || b.diff - a.diff || b.strength - a.strength);
export type Order = 'overall' | 'kills' | 'ratio';
/** Kills for each death. */
export const ratio = (p: RankedPlayer) => p.kills / Math.max(1, p.deaths);
/** Players with their team. Kills for each death only count after a few matches. */
export function playersByRank(l: Entry[], by: Order): { p: RankedPlayer; of: Entry }[] {
  const v = (p: RankedPlayer) => (by === 'overall' ? p.overall : by === 'kills' ? p.kills : p.matches < 3 ? -1 : ratio(p));
  return l.flatMap((of) => of.players.map((p) => ({ p, of }))).sort((a, b) => v(b.p) - v(a.p) || b.p.overall - a.p.overall || b.p.kills - a.p.kills);
}
