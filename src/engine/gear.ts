// Weapons, equipment and money. Prices, rewards, damage, armour penetration, fire rate and magazines
// follow Counter-Strike 2 as of December 2026. `acc` and `fall` are this game's own: hit chance per bullet.
import type { Nade } from './types.ts';

export type GunId = 'glock' | 'usp' | 'p250' | 'tec9' | 'fiveseven' | 'deagle' | 'mac10' | 'mp9' | 'galil' | 'famas' | 'ak47' | 'm4a1' | 'm4a4' | 'ssg08' | 'awp' | 'knife';
export interface Gun {
  id: GunId; name: string; kind: 'pistol' | 'smg' | 'rifle' | 'sniper' | 'knife'; side: 'atk' | 'def' | 'any'; cost: number; reward: number;
  dmg: number; pen: number; head: number; every: number; mag: number; spare: number; reload: number; acc: number; fall: number;
  /** Running speed with it in hand, next to a knife at 1. */ pace: number;
}
const PACE: Record<GunId, number> = { knife: 250, glock: 240, usp: 240, p250: 240, tec9: 240, fiveseven: 240, deagle: 230, mac10: 240, mp9: 240, galil: 215, famas: 220, ak47: 215, m4a1: 225, m4a4: 225, ssg08: 230, awp: 200 };
const gun = (id: GunId, name: string, kind: Gun['kind'], side: Gun['side'], cost: number, reward: number, dmg: number, pen: number, every: number, mag: number, spare: number, reload: number, acc: number, fall: number, head = 4): Gun => ({ id, name, kind, side, cost, reward, dmg, pen, every, mag, spare, reload, acc, fall, head, pace: PACE[id] / 250 });
export const GUNS: Record<GunId, Gun> = {
  glock: gun('glock', 'Glock-18', 'pistol', 'atk', 200, 300, 30, 0.47, 0.15, 20, 3, 2.3, 0.37, 0.0165),
  usp: gun('usp', 'USP-S', 'pistol', 'def', 200, 300, 35, 0.505, 0.17, 12, 2, 2.2, 0.32, 0.0125),
  p250: gun('p250', 'P250', 'pistol', 'any', 300, 300, 38, 0.64, 0.2, 13, 3, 2.2, 0.29, 0.013),
  tec9: gun('tec9', 'Tec-9', 'pistol', 'atk', 500, 300, 33, 0.906, 0.18, 18, 3, 2.6, 0.26, 0.0125),
  fiveseven: gun('fiveseven', 'Five-SeveN', 'pistol', 'def', 500, 300, 32, 0.9115, 0.18, 20, 2, 2.2, 0.26, 0.0115),
  deagle: gun('deagle', 'Desert Eagle', 'pistol', 'any', 700, 300, 53, 0.932, 0.4, 7, 3, 2.2, 0.27, 0.0085, 3.9),
  mac10: gun('mac10', 'MAC-10', 'smg', 'atk', 1050, 600, 29, 0.575, 0.075, 30, 3, 2.6, 0.3, 0.0145),
  mp9: gun('mp9', 'MP9', 'smg', 'def', 1250, 600, 26, 0.6, 0.07, 30, 2, 2.1, 0.3, 0.014),
  galil: gun('galil', 'Galil AR', 'rifle', 'atk', 1800, 300, 30, 0.775, 0.09, 35, 4, 3, 0.174, 0.0032),
  famas: gun('famas', 'FAMAS', 'rifle', 'def', 1950, 300, 30, 0.7, 0.09, 25, 4, 3.3, 0.197, 0.0036),
  ak47: gun('ak47', 'AK-47', 'rifle', 'atk', 2700, 300, 36, 0.775, 0.1, 30, 3, 2.4, 0.187, 0.0025),
  m4a1: gun('m4a1', 'M4A1-S', 'rifle', 'def', 2900, 300, 38, 0.7, 0.1, 20, 3, 3.1, 0.224, 0.0028, 3.475),
  m4a4: gun('m4a4', 'M4A4', 'rifle', 'def', 2900, 300, 33, 0.7, 0.09, 30, 4, 3.1, 0.212, 0.0029),
  ssg08: gun('ssg08', 'SSG 08', 'sniper', 'any', 1700, 300, 88, 0.85, 1.25, 10, 2, 3.7, 0.68, 0),
  awp: gun('awp', 'AWP', 'sniper', 'any', 4750, 100, 115, 0.975, 1.46, 5, 2, 3.7, 0.74, 0),
  knife: gun('knife', 'Knife', 'knife', 'any', 0, 1500, 65, 0.85, 1, 0, 0, 0, 0, 0, 1),
};
/** Damage of a stab from behind. */
export const BACKSTAB = 180;
/** How far footsteps carry, in map cells: in the open, and through walls. Walking makes no sound. */
export const HEAR = { open: 15, wall: 11, shot: 42 }, WALK = 0.52;

export const KEVLAR = 650, HELMET = 350, KIT = 400;
export const NADE_INFO: Record<Nade, { name: string; cost: number; max: number }> = {
  smoke: { name: 'Smoke', cost: 300, max: 1 }, flash: { name: 'Flashbang', cost: 200, max: 2 }, he: { name: 'HE grenade', cost: 300, max: 1 }, molotov: { name: 'Molotov', cost: 400, max: 1 },
};
export const NADES_MAX = 4;
/** Fire hits five times a second, for 1 at first and 8 within a second, and armour does not help. A defender's incendiary covers less ground and dies sooner. */
export const FIRE = { every: 2, most: 8, atk: { r: 2.9, lasts: 7 }, def: { r: 2.4, lasts: 5.5 } };
/** Seconds a flash takes away, as in Counter-Strike 2: by how far it is from where someone looks (53, 72, 101 and 180 degrees), how long everything is white, and how long until the last of it is gone. This is right next to it, and it fades out evenly to nothing at `r` cells. */
export const FLASH = { r: 34, by: [[0.925, 1.88, 4.87], [1.257, 0.45, 3.4], [1.763, 0.08, 1.95], [4, 0.08, 0.95]] } as const;
/** An HE grenade does 98 at its centre, or 57 through armour, and fades out by `r` cells. Smaller than in CS2, because these maps are. */
export const BLAST = { dmg: 98, armour: 57 / 98, r: 4.4 };
/** Defenders carry the incendiary grenade, which costs more than a molotov. */
export const nadeCost = (k: Nade, side: 'atk' | 'def') => k === 'molotov' && side === 'def' ? 500 : NADE_INFO[k].cost;

export const PAY = {
  start: 800, max: 16000, overtime: 10000, win: 3250, objective: 3500, plant: 300, defuse: 300, nade: 300,
  /** For each attacker killed, every defender gets this. */ teamKill: 50,
  /** Attackers who planted but lost get this on top of the loss bonus. */ planted: 600,
  /** Climbs one step per loss and drops one per win. Each half starts on the second step. */ loss: [1400, 1900, 2400, 2900, 3400],
};
export const PLANT = 3.2, FUSE = 40;
/** Seconds to defuse, as in Counter-Strike. */
export const DEFUSE = { kit: 5, bare: 10 };
