// The rules for clubs of real managers: what a match pays, how ratings move, and what the game server tells about a club.
import type { Role, Stat, Player } from './types.ts';

/** A new squad has one player more than it needs, so there is someone to sell. */
export const FIRST = 6, SQUAD_MAX = 8, SQUAD_MIN = 5;
export const START = { money: 25000, rating: 1000 };
/** A club can bring in one new player this often. */
export const ROOKIE_EVERY = 7 * 86400e3;
/** A price has to be near what a player is worth, so nobody can hand over players or money to a second account. */
export const priceRange = (value: number): [low: number, high: number] => [Math.ceil(value / 2), value * 3];

/** The rating at which each tier starts, in the order of TIERS: Tier S first. A new squad starts below all of them, in the Neighborhood. */
export const TIER_FROM = [1600, 1450, 1300, 1200, 1100];
/** Which tier a rating belongs to. It counts up and down: whoever falls below the start of a tier leaves it. */
export const tierOf = (rating: number) => { const i = TIER_FROM.findIndex((from) => rating >= from); return i < 0 ? TIER_FROM.length : i; };

/** The chance that `a` beats `b`, by their ratings. */
export const chance = (a: number, b: number) => 1 / (1 + 10 ** ((b - a) / 400));
/** What the winner gains and the loser gives up. */
export const swing = (winner: number, loser: number) => Math.max(1, Math.round(32 * (1 - chance(winner, loser))));
/** A match between managers pays both. It is the only money there is, and better teams draw more. */
export const pay = (rating: number, won: boolean) => Math.round((1500 * 2 ** ((rating - START.rating) / 460) * (won ? 2 : 1)) / 10) * 10;

export interface ClubPlayer extends Player { /** The asking price, when they are for sale. */ price?: number }
export interface Played { id: number; at: number; /** Whether you started it. */ home: boolean; foe: { name: string; tag: string; color: string; manager: string }; map: string; /** What the map is called now. */ mapName: string; score: [us: number, them: number]; change: number; money: number }
export interface Club { id: number; name: string; tag: string; color: string; money: number; rating: number; won: number; lost: number; diff: number; place: number; of: number; practice: string; know: Record<string, number>; /** When the next new player can join. */ rookieAt: number; /** Nothing has happened yet, so the manager may still start over. */ fresh: boolean; players: ClubPlayer[]; matches: Played[] }
export interface Rival { id: number; name: string; tag: string; color: string; country: string | null; manager: string; rating: number; strength: number; won: number; lost: number }
export interface Listing { player: ClubPlayer; club: { name: string; tag: string; color: string; manager: string } }
/** What a manager decides about the squad between matches. The first five play. */
export interface Orders { players: { id: number; role: Role; focus: Stat }[]; practice: string }
