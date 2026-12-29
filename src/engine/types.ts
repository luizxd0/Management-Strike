import { ARENAS, TRAINING, clear, dist, field, setCustom, build, isArenaDef, problems, siteCentre, snap, type Arena, type ArenaDef, type Lane, type Pt, type Site } from './maps.ts';

export const STATS = ['aim', 'reflex', 'strategy', 'teamplay', 'nerve', 'utility'] as const;
export type Stat = (typeof STATS)[number];
export const STAT_INFO: Record<Stat, [name: string, what: string]> = {
  aim: ['Aim', 'Chance to hit, and to hit the head'], reflex: ['Reflexes', 'How quickly they fire on contact'],
  strategy: ['Strategy', 'Reads the round, rotates sooner, and reloads out of sight'], teamplay: ['Team play', 'Trades kills beside teammates and acts on callouts'],
  nerve: ['Nerve', 'Stays calm under fire and when outnumbered'], utility: ['Utility', 'Quality of smokes and flashes'],
};
export const ROLES = ['Entry', 'AWP', 'Support', 'Lurker', 'Captain'] as const;
export type Role = (typeof ROLES)[number];

export interface Player {
  id: number; nick: string; name: string; country: string; role: Role;
  stats: Record<Stat, number>; potential: number; focus: Stat;
  kills: number; deaths: number; matches: number;
  /** Which face they have, when it is not the one that goes with their number. */ face?: number;
}
export const overall = ({ stats: s }: Pick<Player, 'stats'>) =>
  s.aim * 0.28 + s.reflex * 0.2 + s.strategy * 0.18 + s.teamplay * 0.16 + s.nerve * 0.1 + s.utility * 0.08;

export type Tempo = 'fast' | 'normal' | 'slow';
export const NADES = ['smoke', 'flash', 'he', 'molotov'] as const;
export type Nade = (typeof NADES)[number];
/** Moments after the plant: at once, some seconds later, or when a defuse is heard. The bomb goes off after 40 seconds. */
export const LATER = ['plant', 'plant5', 'plant10', 'plant15', 'plant20', 'plant25', 'plant30', 'plant35', 'defuse'] as const;
export type Later = (typeof LATER)[number];
/** How many seconds after the plant a moment is. */
export const waits = (when: Later) => +when.slice(5) || 0;
export const isLate = (n: { when: Throw['when'] }) => (LATER as readonly unknown[]).includes(n.when);
/** A planned throw. After the plant it is up to anyone on the team who has one, whatever `slot` says. 'go' means on the call: when attackers move in, or when defenders hear a push. */
export interface Throw { slot: number; kind: Nade; at: Pt; when: 'go' | number | Later; /** After the plant: who should buy and throw it. Without one, the team shares them out. */ by?: number }
export interface Tactic { id: string; name: string; map: string; side: 'atk' | 'def'; site: Site; tempo: Tempo; paths: Pt[][]; nades: Throw[]; own?: boolean; /** On ready-made Counter-Terrorist plans: which spots each player holds. */ hold?: Lane[]; /** For rounds when the team is saving money. */ eco?: boolean;
  /** Terrorist plans only: where each player holds once the bomb is planted. Without a spot they find one themselves. */ after?: (Pt | null)[]; /** Whether each player saves leftover grenades for whoever defuses. The editor sets it for all of them. */ keep?: boolean[] }

export type Rng = () => number;
/** Small seeded generator. The state object is saved with the career. */
export function rngFrom(state: { s: number }): Rng {
  return () => {
    state.s = (state.s + 0x6d2b79f5) | 0;
    let t = Math.imul(state.s ^ (state.s >>> 15), 1 | state.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Spots around a place that cannot be seen from the ways in, so attackers have to come close. */
function ambush(a: Arena, at: Pt, ways: Pt[], n: number): Pt[] {
  const near = field(a, snap(a, at)), found: Pt[] = [];
  const spots: { q: Pt; v: number }[] = [];
  for (let z = 0; z < a.floors; z++) for (let y = 1; y < a.h - 1; y++) for (let x = 1; x < a.w - 1; x++) {
    const walk = near[(z * a.h + y) * a.w + x]; if (!(walk < 9)) continue;
    const q: Pt = { x: x + 0.5, y: y + 0.5, ...(a.floors > 1 && { z }) };
    spots.push({ q, v: ways.filter((w) => clear(a, w, q)).length * 6 + Math.abs(walk - 5) * 0.4 });
  }
  spots.sort((p, q) => p.v - q.v);
  for (const gap of [3.2, 1.8, 0]) for (const { q } of spots) if (found.length < n && found.every((f) => dist(f, q) > gap)) found.push(q);
  return found;
}
/** Where five players stand when each holds A, the middle or B. Your own spots come first, then the ones worked out for the map. */
export function posts(a: Arena, hold: Lane[], own: Spots = {}): Pt[][] {
  const used: Record<Lane, number> = { A: 0, M: 0, B: 0 }, all = (l: Lane) => { const mine = own[l] ?? []; return [...mine, ...a.holds[l].filter((q) => mine.every((k) => dist(k, q) > 2))]; };
  return hold.map((l) => { const s = all(l); return [snap(a, s[used[l]++ % s.length])]; });
}
/** Spots a team picked itself for holding A, the middle and B. */
export type Spots = Partial<Record<Lane, Pt[]>>;
function presets(a: Arena): Tactic[] {
  const atk = (name: string, site: Site, tempo: Tempo, lanes: string): Tactic => ({
    id: `${a.id}:${name}`, name, map: a.id, side: 'atk', site, tempo, nades: [],
    paths: [...lanes].map((l, i) => a.lanes[l as Lane].map((q, k) => snap(a, k ? { x: q.x + (i % 3) - 1, y: q.y + (i % 2), z: q.z } : q))),
  });
  const def = (name: string, lanes: string): Tactic => {
    const hold = [...lanes] as Lane[];
    return { id: `${a.id}:${name}`, name, map: a.id, side: 'def', site: 'A', tempo: 'normal', nades: [], hold, paths: posts(a, hold) };
  };
  const ways = (['A', 'M', 'B'] as const).map((l) => snap(a, a.lanes[l].at(-1)!));
  const stack = (site: Site): Tactic => ({ id: `${a.id}:Stack ${site}`, name: `Stack ${site}`, map: a.id, side: 'def', site: 'A', tempo: 'normal', nades: [], paths: ambush(a, siteCentre(a, site), ways, 5).map((q) => [q]) });
  return [
    atk('Split A', 'A', 'normal', 'AMAMA'), atk('Split B', 'B', 'normal', 'BMBMB'), atk('Rush A', 'A', 'fast', 'AAAAA'), atk('Rush B', 'B', 'fast', 'BBBBB'),
    atk('Spread, end A', 'A', 'slow', 'AMABM'), atk('Spread, end B', 'B', 'slow', 'BMBAM'),
    def('Two, one, two', 'AMABB'), def('Lean A', 'AMAAB'), def('Lean B', 'BMBBA'),
    ...[atk('Eco rush A', 'A', 'fast', 'AAAAA'), atk('Eco rush B', 'B', 'fast', 'BBBBB'), atk('Eco middle, then A', 'A', 'fast', 'MMMMM'), stack('A'), stack('B'), def('Stack middle', 'MMMAB')].map((t) => ({ ...t, eco: true })),
  ];
}
export const PRESETS: Tactic[] = ARENAS.flatMap(presets);
/** Puts player-made maps next to the built-in ones and rebuilds the ready-made plans to match. The maps in `training` are left out of matches. */
export function useMaps(defs: ArenaDef[], training: string[] = [], changed: ArenaDef[] = [], gone: string[] = []) { setCustom(defs, changed, gone); TRAINING.clear(); for (const id of training) TRAINING.add(id); PRESETS.length = 0; PRESETS.push(...ARENAS.flatMap(presets)); }
