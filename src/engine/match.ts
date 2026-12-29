// The match itself: a 10 Hz simulation of ten players. The viewer only draws this,
// so a watched match and an instant result are the same thing.
import { atan2, cos, exp, hypot, sin } from './exact.ts';
import { ARENA, clear, dist, flat, free, heading, inSite, isOpen, joined, joins, jump, onStairs, setDoor, siteCentre, slide, snap, walkDist, withDoors, type Arena, type Pt, type Site } from './maps.ts';
import { BACKSTAB, BLAST, DEFUSE, FIRE, FLASH, FUSE, GUNS, HEAR, HELMET, KEVLAR, KIT, NADE_INFO, NADES_MAX, PAY, PLANT, WALK, nadeCost, type Gun, type GunId } from './gear.ts';
import { isLate, waits, type Later, type Nade, type Player, type Rng, type Tactic, type Throw } from './types.ts';

export const DT = 0.1;
export { DEFUSE, GUNS, HEAR, NADE_INFO, PLANT, type Gun, type GunId } from './gear.ts';
const ROUND = 80, SPEED = 4.9, GO = { fast: 0, normal: 24, slow: 42 };
const STOCK = { atk: { pistol: GUNS.glock, better: GUNS.tec9, smg: GUNS.mac10, light: GUNS.galil }, def: { pistol: GUNS.usp, better: GUNS.fiveseven, smg: GUNS.mp9, light: GUNS.famas } };
export const REACH = 21, SMOKE_R = 2.6, FIRE_R = FIRE.atk.r, FLASH_R = FLASH.r;
/** Who is trusted most with a grenade for after the plant. The one who goes in first comes last. */
const CARRY: Player['role'][] = ['Support', 'Captain', 'Lurker', 'AWP', 'Entry'];
const BAG: Record<Player['role'], Nade[]> = { Entry: ['flash', 'he', 'flash', 'molotov'], AWP: ['flash', 'smoke'], Support: ['smoke', 'flash', 'flash', 'he'], Lurker: ['smoke', 'flash', 'he'], Captain: ['smoke', 'molotov', 'flash', 'he'] };

/** Where a Terrorist holds once the bomb is down: the spot picked in the plan, or else one with a view of the bomb. That is one of the usual ones, or a few steps off it. */
export function guard(a: Arena, t: Tactic, slot: number, bomb: Pt): Pt {
  const own = t.after?.[slot]; if (own) return snap(a, own);
  const spin = slot * 1.257, near = [4.5, 3.2, 2].map((d) => snap(a, { x: bomb.x + cos(spin) * d, y: bomb.y + sin(spin) * d, z: bomb.z }));
  return [...a.holds[t.site].slice(slot, slot < 3 ? slot + 1 : slot), ...near].map((q) => snap(a, q)).find((q) => clear(a, q, bomb) && !t.after?.some((k) => k && dist(k, q) < 1)) ?? snap(a, bomb);
}
/** Shares out what a plan throws after the plant: to the player picked for it, or else to those who will be close enough, as evenly as possible. What they throw before the plant takes up room as well.
 *  `who` tells for each grenade in the plan who brings it, or -1 when nobody has room. `extra` is what each player buys on top. */
export function handOut(a: Arena, tac: Tactic, roles: Player['role'][]): { who: number[]; extra: Nade[][] } {
  const mid = siteCentre(a, tac.site), at = roles.map((_, i) => guard(a, tac, i, mid)), who = tac.nades.map((n) => (isLate(n) ? -1 : n.slot)), bag = roles.map((_, i) => tac.nades.filter((n) => n.slot === i && !isLate(n)).map((n) => n.kind)), extra: Nade[][] = roles.map(() => []);
  const order = tac.nades.map((n, i) => ({ n, i })).filter(({ n }) => isLate(n)).sort((p, q) => +(p.n.by === undefined) - +(q.n.by === undefined) || waits(p.n.when as Later) - waits(q.n.when as Later) || p.i - q.i);
  for (const { n, i } of order) {
    const score = (k: number) => (k === n.by ? -1000 : 0) + (dist(at[k], n.at) <= REACH ? 0 : 100) + bag[k].length * 10 + CARRY.indexOf(roles[k]), can = roles.map((_, k) => k).filter((k) => bag[k].length < NADES_MAX && bag[k].filter((x) => x === n.kind).length < NADE_INFO[n.kind].max);
    if (!can.length) continue; const k = can.reduce((p, q) => (score(q) < score(p) ? q : p)); bag[k].push(n.kind); extra[k].push(n.kind); who[i] = k;
  }
  return { who, extra };
}
/** How a team spends: `auto` follows the usual economy rules, `save` buys nothing, `force` spends everything. */
export type Buying = 'auto' | 'save' | 'force';
export interface Side { name: string; tag: string; color: string; players: Player[]; know: number; atk: Tactic; def: Tactic; buying: Buying; /** Plans to switch to when saving. */ eco?: { atk: Tactic; def: Tactic }; /** Why Auto chose each plan, by plan id. */ why?: Record<string, string> }
export interface Held { gun: Gun; mag: number; spare: number }
export interface Fighter {
  p: Player; team: 0 | 1; slot: number; x: number; y: number; /** 1 on the floor below, 2 on the upper floor. */ z: number; px: number; py: number; ang: number;
  hp: number; armor: number; helmet: boolean; kit: boolean; main: Held | null; side: Held;
  /** The gun in hand. */ gun: Gun; reload: number; spray: number; nades: Nade[]; thrown: Set<number>; busy: number; wait: number;
  money: number; income: number; bought: { item: string; cost: number }[]; moving: boolean;
  target: Fighter | null; react: number; cool: number; /** Until when they see nothing. */ blind: number; /** Until when the last white of a flash is gone. */ daze: number; leg: number; post: Pt | null; rotateAt: number; rotateTo: Site | null;
  k: number; d: number; dmg: number; shift: Pt;
  /** Walking, so silent. */ quiet: boolean; facing: number; stalk: Fighter | null; sized: Fighter | null;
  /** The way to a spot out of the enemy's sight, while reloading. */ cover: Pt[] | null; /** The enemy they last made that choice about. */ spooked: Fighter | null; /** Hits taken in a row from standing in fire. */ burn: number; /** Stepping out behind a flash of their own team: to where, what to look at, and when. */ peek: Peek | null; /** The last jump onto or off a box: when it began, from which cell to which, and whether it went up. */ leap: { t: number; from: number; to: number; up: boolean } | null;
}
export interface Noise { x: number; y: number; z: number; t: number; by: Fighter; heard: boolean }
export interface Shot { a: Pt; b: Pt; t: number; hit: boolean; by: Fighter; gun: GunId }
interface Peek { at: Pt; see: Pt; from: number; until: number }
export interface Kill { t: number; round: number; by: Fighter; who: Fighter; gun: GunId | Nade; head: boolean; /** Whether the victim was blinded by a flash. */ blind: boolean }
/** Something worth a cheer: four or five kills in a round, or winning it alone against `n`. */
export interface Feat { kind: '4K' | 'Ace' | 'Clutch'; by: Fighter; round: number; t: number; n: number }
export interface Drop { x: number; y: number; z?: number; held: Held | null; kit: boolean; nade: Nade | null }
export interface Economy { kind: string; value: number; loss: number }
const full = (gun: Gun): Held => ({ gun, mag: gun.mag, spare: gun.spare });
export const inHand = (f: Fighter): Held => (f.main && f.gun === f.main.gun ? f.main : f.side);
export interface Flying { kind: Nade; from: Pt; to: Pt; t0: number; t1: number; by: Fighter; skill: number }
/** A finished round: who won and how, the plan each team used, and what their equipment was worth. */
export interface Round { winner: 0 | 1; how: string; side: 'atk' | 'def'; plan: [string, string]; value: [number, number];
  /** Whether the bomb went down, who got the first kill, and for the first team: kills by place in the five, and who fell where, in order. */
  planted: boolean; first: 0 | 1 | null; kills: number[]; falls: [slot: number, x: number, y: number][] }
export interface Blast { kind: Nade | 'charge'; x: number; y: number; z: number; t: number }
/** Seconds it takes to push a door open. */
export const SWING = 0.5;
/** How long a jump onto a box takes, and how much of it goes by before the feet leave the ground. */
export const LEAP = 0.5; const CROUCH = 0.2;
interface Charge { state: 'held' | 'down' | 'set'; x: number; y: number; z: number; by: Fighter | null; t: number; work: number }

export class Match {
  arena: Arena; sides: [Side, Side]; rng: Rng;
  /** Door changes this round. The approach side sets the swing direction. */ doors: ({ t: number; front: boolean; destroyed?: boolean } | undefined)[] = [];
  f: Fighter[] = []; score: [number, number] = [0, 0]; log: Round[] = [];
  /** The attacking team in the round being shown, including its last seconds. */
  tr: 0 | 1 = 0;
  t = 0; clock = 0; phase: 'live' | 'set' | 'end' = 'live'; endT = 0; winner: 0 | 1 | null = null; message = '';
  charge: Charge = { state: 'held', x: 0, y: 0, z: 0, by: null, t: 0, work: 0 };
  shots: Shot[] = []; kills: Kill[] = []; smokes: (Pt & { until: number; t: number })[] = []; fires: (Pt & { until: number; t: number; by: Fighter; r: number })[] = []; air: Flying[] = []; blasts: Blast[] = []; lastThrow: [number, number] = [-9, -9];
  /** What each team threw where, and until when more of it there is a waste. */
  private aims: { team: 0 | 1; kind: Nade; at: Pt; until: number }[] = [];
  /** When the attackers last had a look at each spot where defenders hold the site. */
  private swept: number[] = []; private sweptAt = -9;
  seen: [Map<Fighter, Pt & { t: number }>, Map<Fighter, Pt & { t: number }>] = [new Map(), new Map()];
  /** What each team has heard but not seen: the place is only roughly right. */
  heard: [Map<Fighter, Pt & { t: number }>, Map<Fighter, Pt & { t: number }>] = [new Map(), new Map()];
  noises: Noise[] = []; private tick = 0;
  feats: Feat[] = []; /** How many each team's last player faced when left alone, or 0. */ alone: [number, number] = [0, 0];
  onRound: (() => void) | null = null;
  go = false; first: 0 | 1; losses: [number, number] = [1, 1]; drops: Drop[] = []; pickups: { t: number; by: Fighter; what: string }[] = []; economy: [Economy, Economy] = [{ kind: '', value: 0, loss: 0 }, { kind: '', value: 0, loss: 0 }];

  constructor(map: string, sides: [Side, Side], rng: Rng, first?: 0 | 1) {
    this.arena = withDoors(ARENA.get(map)!); this.sides = sides; this.rng = rng; this.first = first ?? (rng() < 0.5 ? 0 : 1);
    sides.forEach((s, team) => s.players.forEach((p, slot) => this.f.push({
      p, team: team as 0 | 1, slot, x: 0, y: 0, z: 0, px: 0, py: 0, ang: 0, hp: 0, armor: 0, helmet: false, kit: false, main: null, side: full(GUNS.glock), gun: GUNS.glock, reload: 0, spray: 0, nades: [], thrown: new Set(), busy: 0, wait: 0, money: PAY.start, income: 0, bought: [], moving: false,
      target: null, react: 0, cool: 0, blind: 0, daze: 0, leg: 0, post: null, leap: null, rotateAt: 0, rotateTo: null, k: 0, d: 0, dmg: 0, shift: { x: 0, y: 0 }, quiet: false, facing: 0, stalk: null, sized: null, cover: null, spooked: null, burn: 0, peek: null })));
    this.startRound();
  }
  get round() { return this.log.length; }
  /** Which team attacks this round: halves of 12, then swaps every 3 in extra time. */
  get attackers(): 0 | 1 { const n = this.round, flip = n < 24 ? n >= 12 : Math.floor((n - 24) / 3) % 2 === 1; return (flip ? 1 - this.first : this.first) as 0 | 1; }
  get goal() { const low = Math.min(...this.score); return low < 12 ? 13 : 13 + 3 * (Math.floor((low - 12) / 3) + 1); }
  alive(team: 0 | 1) { return this.f.filter((x) => x.team === team && x.hp > 0); }
  stat(f: Fighter, s: keyof Player['stats']) { return f.p.stats[s]; }

  private startRound() {
    this.doors = []; this.arena.doors.forEach((_, i) => setDoor(this.arena, i, false));
    this.alone = [0, 0]; this.onRound?.();
    const a = this.arena, atk = this.attackers;
    this.tr = atk;
    if (this.round === 12 || (this.round >= 24 && this.round % 3 === 0)) this.losses = [1, 1];
    this.drops = []; this.pickups = [];
    for (const f of this.f) {
      if (this.round === 12) { f.money = PAY.start; f.hp = 0; }
      if (this.round >= 24 && this.round % 3 === 0) { f.money = PAY.overtime; f.hp = 0; }
      if (f.hp <= 0) Object.assign(f, { main: null, side: full(STOCK[f.team === atk ? 'atk' : 'def'].pistol), armor: 0, helmet: false, kit: false, nades: [] });
      // Survivors keep everything, with fresh magazines.
      if (f.main) f.main = full(f.main.gun);
      f.side = full(f.side.gun); f.bought = []; f.income = 0; f.reload = 0; f.spray = 0;
      const s = f.team === atk ? a.atk : a.def, q = snap(a, { x: s.x + [0, 1.6, -1.6, 0.8, -0.8][f.slot], y: s.y + [0, -1.4, 1.2, 2.2, -2.2][f.slot], z: s.z });
      Object.assign(f, { ...q, z: q.z ?? 0, px: q.x, py: q.y, hp: 100, thrown: new Set<number>(), busy: 0, wait: 0, target: null, react: 0, cool: 0, blind: 0, daze: 0, leg: 0, post: null, leap: null, rotateAt: 0, rotateTo: null, moving: false, quiet: false, stalk: null, sized: null, cover: null, spooked: null, burn: 0, peek: null, shift: { x: (this.rng() - 0.5) * 4, y: (this.rng() - 0.5) * 4 }, ang: atan2(a.h / 2 - q.y, a.w / 2 - q.x) });
    }
    this.buy(0); this.buy(1);
    this.t = 0; this.clock = ROUND; this.phase = 'live'; this.winner = null; this.message = ''; this.go = false;
    this.shots = []; this.smokes = []; this.fires = []; this.air = []; this.blasts = []; this.lastThrow = [-9, -9]; this.aims = []; this.swept = []; this.sweptAt = -9; this.seen = [new Map(), new Map()]; this.heard = [new Map(), new Map()]; this.noises = [];
    this.charge = { state: 'held', x: 0, y: 0, z: 0, by: this.f.find((f) => f.team === atk && f.slot === 2)!, t: 0, work: 0 };
  }

  private rifle(f: Fighter) { return f.team === this.attackers ? GUNS.ak47 : f.p.id % 2 ? GUNS.m4a1 : GUNS.m4a4; }
  /** Decides what kind of round the team can afford, then shops for everyone. */
  private buy(team: 0 | 1, drill = false) {
    const five = this.f.filter((x) => x.team === team), side = team === this.attackers ? 'atk' : 'def', { buying } = this.sides[team];
    const pistols = !drill && (this.round === 0 || this.round === 12), last = this.score[1 - team] === this.goal - 1 || this.round === 11, loss = PAY.loss[this.losses[team]];
    const need = (f: Fighter) => (f.main && f.main.gun.cost >= 1700 ? 0 : this.rifle(f).cost) + (f.armor < 60 ? KEVLAR : 0);
    const rich = five.reduce((n, f) => n + f.money - need(f), 0) >= 0 && five.filter((f) => f.money >= need(f)).length >= 3;
    const ahead = !pistols && !rich && this.round > 0 && this.log.at(-1)!.winner === team && (this.round === 1 || this.round === 13);
    const save = buying === 'save' || (buying === 'auto' && !pistols && !rich && !last && !ahead);
    // Three saved rifles make it a real round, however little cash is left.
    const own = this.sides[team], poor = save && five.filter((f) => f.main && f.main.gun.cost >= 1700).length < 3;
    if (poor && own.eco) own[side] = own.eco[side];
    // On a save, only spend what still leaves a full buy next round after another loss.
    const spare = (f: Fighter) => buying === 'save' ? 0 : save ? Math.max(0, f.money + loss - this.rifle(f).cost - KEVLAR - HELMET - (side === 'def' ? KIT : 200)) : f.money;
    const extra = side === 'atk' && own.atk.nades.some(isLate) ? handOut(this.arena, own.atk, five.map((f) => f.p.role)).extra : [];
    for (const [i, f] of five.entries()) this.shop(f, side, spare(f), pistols, ahead, extra[i] ?? []);
    // Players with money to spare buy a rifle for a teammate who has none.
    if (!save && !pistols && !ahead) for (const f of five) if (!f.main) {
      const g = this.rifle(f), giver = five.filter((x) => x !== f && x.main && x.money >= g.cost).sort((x, y) => y.money - x.money)[0];
      if (giver) { giver.money -= g.cost; giver.bought.push({ item: `${g.name} for ${f.p.nick}`, cost: g.cost }); f.main = full(g); }
    }
    for (const f of five) f.gun = this.t < 0.2 || this.phase === 'end' ? GUNS.knife : (f.main ?? f.side).gun; // everyone runs out with the knife
    const worth = (f: Fighter) => (f.main?.gun.cost ?? 0) + f.side.gun.cost + (f.armor ? KEVLAR : 0) + (f.helmet ? HELMET : 0) + (f.kit ? KIT : 0) + f.nades.reduce((n, k) => n + nadeCost(k, side), 0);
    const value = five.reduce((n, f) => n + worth(f), 0);
    this.economy[team] = { kind: pistols ? 'Pistol round' : poor ? (value >= 9000 ? 'Half buy' : 'Eco') : value >= 19000 ? 'Full buy' : value >= 9000 ? 'Force buy' : 'Light buy', value, loss };
  }

  private shop(f: Fighter, side: 'atk' | 'def', budget: number, pistols: boolean, ahead: boolean, extra: Nade[]) {
    const stock = STOCK[side], role = f.p.role;
    const pay = (item: string, cost: number) => { if (cost > budget || cost > f.money) return false; budget -= cost; f.money -= cost; f.bought.push({ item, cost }); return true; };
    const primary = (g: Gun, keep: number) => budget >= g.cost + keep && (f.main?.gun.cost ?? 0) < g.cost && pay(g.name, g.cost) && ((f.main = full(g)), true);
    const sidearm = (g: Gun, keep: number) => budget >= g.cost + keep && f.side.gun.cost < g.cost && pay(g.name, g.cost) && ((f.side = full(g)), true);
    const vest = () => { if (f.armor < 60 && pay('Kevlar', KEVLAR)) f.armor = 100; };
    const helmet = () => { if (f.armor && !f.helmet && pay('Helmet', HELMET)) f.helmet = true; };
    const kit = () => { if (side === 'def' && !f.kit && pay('Defuse kit', KIT)) f.kit = true; };
    const plan = this.sides[f.team][side].nades.filter((n) => n.slot === f.slot && !isLate(n)).map((n) => n.kind).concat(extra);
    const nade = (k: Nade) => f.nades.length < NADES_MAX && f.nades.filter((x) => x === k).length < NADE_INFO[k].max && pay(k === 'molotov' && side === 'def' ? 'Incendiary' : NADE_INFO[k].name, nadeCost(k, side)) && (f.nades.push(k), true);
    const wants = (list: Nade[]) => { for (const k of new Set(list)) while (f.nades.filter((x) => x === k).length < list.filter((x) => x === k).length && nade(k)); };
    if (pistols) {
      wants(plan);
      if (role === 'Support') kit();
      if (role === 'Entry' || role === 'Lurker') vest(); else if (role === 'AWP') sidearm(GUNS.p250, 0);
      return wants(BAG[role]);
    }
    const guard = f.armor < 60 ? KEVLAR : 0, long = this.rifle(f);
    const awp = role === 'AWP' && (!f.main || f.main.gun.cost < 1800 || budget >= GUNS.awp.cost + 1500) && primary(GUNS.awp, guard);
    if (!awp && (f.main?.gun.cost ?? 0) < 1800) {
      const smg = ahead && role !== 'Captain' && role !== 'AWP' && primary(stock.smg, guard);
      if (!smg && !primary(long, guard) && !(role === 'AWP' && primary(GUNS.ssg08, guard)) && !primary(stock.light, guard)) primary(stock.smg, guard);
    }
    if (!f.main && !(role === 'Entry' && sidearm(GUNS.deagle, guard)) && !sidearm(stock.better, guard)) sidearm(GUNS.p250, 0);
    vest();
    if (side === 'atk') helmet();
    wants(plan); kit(); helmet(); wants(BAG[role]);
    if (f.main && f.side.gun.cost === 200 && budget > 1500) sidearm(role === 'Entry' ? GUNS.deagle : GUNS.p250, 0);
  }

  /** Buys again with the current money, for practice rounds. */
  restock() { this.buy(0, true); this.buy(1, true); }

  private sees(f: Fighter, e: Pt): boolean {
    if (f.blind > this.t) return false;
    const d = dist(f, e);
    let turn = Math.abs(atan2(e.y - f.y, e.x - f.x) - f.ang) % (Math.PI * 2);
    if (turn > Math.PI) turn = Math.PI * 2 - turn;
    if (turn > 1 && d > 3) return false;
    for (const s of this.smokes) {
      if ((s.z ?? 0) !== f.z && (s.z ?? 0) !== (e.z ?? 0)) continue;
      const k = Math.max(0, Math.min(1, ((s.x - f.x) * (e.x - f.x) + (s.y - f.y) * (e.y - f.y)) / (d * d || 1)));
      if (d > 2 && hypot(f.x + (e.x - f.x) * k - s.x, f.y + (e.y - f.y) * k - s.y) < SMOKE_R) return false;
    }
    return clear(this.arena, f, e);
  }

  /** Advances one tick. Returns false once the match is over. */
  step(): boolean {
    if (this.over) return false;
    this.t += DT;
    for (const f of this.f) { f.px = f.x; f.py = f.y; f.moving = false; }
    if (this.phase === 'end') {
      if (this.t > this.endT) { if (this.over) return false; this.startRound(); }
      return true;
    }
    const up = this.f.filter((f) => f.hp > 0);
    this.doors.forEach((d, i) => { if (d && this.t - d.t >= SWING * 0.6) setDoor(this.arena, i, true); });
    this.smokes = this.smokes.filter((s) => s.until > this.t); this.fires = this.fires.filter((s) => s.until > this.t);
    for (const n of this.air.filter((x) => x.t1 <= this.t)) this.land(n);
    this.air = this.air.filter((x) => x.t1 > this.t);
    if (this.tick % FIRE.every === 0) for (const f of up) { const fire = this.burning(f); f.burn = fire ? f.burn + 1 : 0; if (fire) this.hurt(f, Math.min(FIRE.most, f.burn * 2 - 1), fire.by, 'molotov', false); }
    for (const f of up) this.look(f, up);
    // Random order each tick, so neither team gets the first shot by default.
    for (const f of up.map((x) => [this.rng(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1])) if (f.hp > 0) this.act(f);
    if (this.tick++ % 4 === 0) this.listen(up);
    this.rules();
    return true;
  }
  get over() { return Math.max(...this.score) >= this.goal; }

  /** Running feet carry; walking ones do not. Anyone in range learns roughly where the runner is. */
  private listen(up: Fighter[]) {
    this.noises = this.noises.filter((n) => this.t - n.t < 1);
    for (const f of up) if (f.moving && !f.quiet && f.hp > 0) this.carry(f, up);
  }
  /** Lets everyone in range hear one player. */
  private carry(f: Fighter, up: Fighter[]) {
    let heard = false;
    for (const e of up) if (e.team !== f.team && e.hp > 0) {
      const d = dist(e, f);
      if (d > HEAR.open || (d > HEAR.wall && !clear(this.arena, e, f))) continue;
      heard = true;
      const off = 0.6 + d * (0.2 - this.stat(e, 'strategy') * 0.0012), old = this.heard[e.team].get(f);
      if (!old || this.t - old.t > 0.3) this.heard[e.team].set(f, { x: f.x + (this.rng() - 0.5) * off, y: f.y + (this.rng() - 0.5) * off, z: f.z, t: this.t });
    }
    this.noises.push({ x: f.x, y: f.y, z: f.z, t: this.t, by: f, heard });
  }
  /** The freshest footsteps this player personally could have heard. */
  private ear(f: Fighter, age: number): (Pt & { t: number }) | undefined {
    let best: (Pt & { t: number }) | undefined, bd: number = HEAR.open;
    for (const [e, s] of this.heard[f.team]) if (e.hp > 0 && this.t - s.t < age && dist(s, f) < bd) { best = s; bd = dist(s, f); }
    return best;
  }
  /** Walk instead of run: close to the enemy, before the push, and only when there is time. */
  private sneaks(f: Fighter): boolean {
    const c = this.charge, near = this.ear(f, 5) ?? this.lastCall(f), close = !!near && dist(near, f) < 14;
    if (f.stalk) return true;
    if (this.phase === 'set') { if (f.team === this.attackers || this.won(f)) return false; const need = f.kit ? DEFUSE.kit : DEFUSE.bare, d = dist(f, c); return d < 14 && c.t - this.t > need + d / (SPEED * WALK) + 6; }
    if (this.phase !== 'live') return false;
    if (f.team !== this.attackers) return this.t > 12 && !f.rotateTo && !f.rotateAt;
    const tac = this.sides[f.team].atk;
    if (tac.tempo === 'fast' || this.go || this.t > 46) return false;
    return close || (tac.tempo === 'slow' && f.leg > 0) || dist(f, siteCentre(this.arena, tac.site)) < 17;
  }

  /** Every attacker is dead and only the bomb is left. Players who read the game well notice sooner. */
  private won(f: Fighter): boolean {
    return this.phase === 'set' && f.team !== this.attackers && !this.alive(this.attackers).length && this.t - (this.kills.at(-1)?.t ?? 0) > 0.3 + (100 - this.stat(f, 'strategy')) * 0.015;
  }
  /** Whether a player makes the sensible choice under pressure. About half the time in Tier 4, nearly always in Tier S. */
  private smart(f: Fighter): boolean { return this.rng() < (this.stat(f, 'strategy') * 0.6 + this.stat(f, 'nerve') * 0.4 - 5) / 75; }
  /** The shortest way out of sight of every enemy this player knows about, or null if there is none close by. */
  private hideout(f: Fighter, reach = 7): Pt[] | null {
    const a = this.arena, foes: Pt[] = f.target ? [f.target] : [], ear = this.ear(f, 3); if (ear) foes.push(ear);
    for (const [e, s] of this.seen[f.team]) if (e !== f.target && e.hp > 0 && this.t - s.t < 5) foes.push(s);
    return foes.length ? this.nearest(f, (q) => foes.every((e) => !clear(a, e, q)), reach) : null;
  }
  /** The way to the closest spot, other than this one, that is free of fire and passes a check. */
  private nearest(f: Fighter, good: (q: Pt) => boolean, reach: number): Pt[] | null {
    const a = this.arena, W = a.w, N = W * a.h, from = f.z * N + Math.floor(f.y) * W + Math.floor(f.x), back = new Map<number, number>([[from, -1]]), queue = [from];
    const spot = (k: number): Pt => ({ x: ((k % N) % W) + 0.5, y: Math.floor((k % N) / W) + 0.5, z: Math.floor(k / N) });
    for (let i = 0; i < queue.length; i++) {
      const k = queue[i], q = spot(k);
      if (Math.abs(q.x - f.x) + Math.abs(q.y - f.y) > reach) continue;
      if (i && good(q) && !this.fires.some((x) => dist(x, q) < x.r + 0.5)) { const way: Pt[] = []; for (let n = k; n !== from; n = back.get(n)!) way.unshift(spot(n)); return way; }
      for (const [i, n] of [k + 1, k - 1, k + W, k - W].entries()) if (!back.has(n) && a.open[n] && !(a.block && (a.block[k] >> i) & 1)) { back.set(n, k); queue.push(n); }
      if (a.floors > 1) for (const n of joins(a, k)) if (!back.has(n)) { back.set(n, k); queue.push(n); }
    }
    return null;
  }
  /** Runs for cover, then waits there facing the danger until the gun is ready. */
  private duck(f: Fighter) {
    const a = this.arena, way = f.cover!;
    while (way.length > 1 && (way[1].z ?? 0) === f.z && free(a, f, way[1])) way.shift(); // cut corners where the way is open
    const to = way[0], l = flat(f, to), danger = f.target ?? this.lastCall(f) ?? this.ear(f, 5);
    if (l > 0.15) { const move = Math.min(l, SPEED * f.gun.pace * DT); this.walk(f, to, f.x + ((to.x - f.x) / l) * move, f.y + ((to.y - f.y) / l) * move); f.quiet = false; f.ang = atan2(to.y - f.y, to.x - f.x) || f.ang; }
    else if (way.length > 1) { way.shift(); if (onStairs(a, f)) f.z = way[0].z ?? 0; }
    else if (danger) f.ang = atan2(danger.y - f.y, danger.x - f.x);
  }

  /** How much white is still in front of someone's eyes, from 1 down to 0. Half of it is thin enough to see through again. */
  haze(f: Fighter): number { return f.daze > this.t ? Math.min(1, (f.daze - this.t) / (2 * (f.daze - f.blind))) : 0; }
  private look(f: Fighter, up: Fighter[]) {
    let best: Fighter | null = null, bd = Infinity; f.facing = 0;
    for (const e of up) if (e.team !== f.team && this.sees(f, e)) {
      f.facing++;
      const d = dist(f, e) - (e === f.target ? 3 : 0);
      if (d < bd) { bd = d; best = e; }
    }
    if (best && best !== f.target) {
      const told = this.seen[f.team].get(best), called = told && this.t - told.t < 2.5;
      f.react = 0.63 - this.stat(f, 'reflex') * 0.0036 - (called ? this.stat(f, 'teamplay') * 0.0042 : 0) - this.stat(f, 'strategy') * (f.moving ? 0.0008 : 0.0022) - (f.team !== this.attackers && this.phase === 'live' && !f.moving ? (dist(f, best) < 9 ? 0.3 : 0.21) : 0) + this.rng() * 0.42;
      // Fighting side by side: good team players split the angles and trade at once. Average ones gain nothing.
      if (up.some((x) => x !== f && x.team === f.team && dist(x, f) < 11)) f.react -= (this.stat(f, 'teamplay') - 60) * 0.003;
      const ear = this.heard[f.team].get(best);
      if (ear && this.t - ear.t < 1.2 && dist(f, best) < HEAR.open) f.react -= 0.12; // heard them coming
      f.react += this.haze(f) * 0.5; // still blinking
      if (f.peek && best.blind > this.t) f.react -= 0.2; // stepping out behind a flash, gun up
    }
    f.target = best;
    if (best) this.seen[f.team].set(best, { x: best.x, y: best.y, z: best.z, t: this.t });
  }

  private act(f: Fighter) {
    // A little carry-over keeps fast guns at their true rate; anything more would fire a burst at once.
    f.cool = Math.max(f.spray ? -0.03 : 0, f.cool - DT);
    if (!f.target) f.spray = 0;
    if (f.busy > this.t) return;
    const c = this.charge, working = c.by === f && c.work > 0, left = (f.kit ? DEFUSE.kit : DEFUSE.bare) - c.work, hand = inHand(f);
    // Too late to stop and fight: finish the defuse and hope.
    const mustDefuse = this.phase === 'set' && f.team !== this.attackers && working && (left < 0.8 || c.t - this.t < left + 2);
    // Standing in fire: get out, firing on the move if there is someone to shoot. Quick players notice sooner.
    const fire = this.burning(f), survives = working && left * FIRE.most * 5 < f.hp;
    if (fire && f.burn > 1 + (100 - this.stat(f, 'reflex')) / 30 && !mustDefuse && !survives) {
      if (working) c.work = 0;
      f.cover = null; this.escape(f, fire);
      if (f.target && hand.mag && !f.reload && f.gun !== GUNS.knife) { f.ang = atan2(f.target.y - f.y, f.target.x - f.x); f.react -= DT; if (f.react <= 0) while (f.cool <= 1e-6 && hand.mag > 0 && f.target.hp > 0) this.fire(f, f.target, hand); }
      return;
    }
    // Blind: stand still until there is something to see again. Hands still work, so a reload, a plant or a defuse goes on.
    const loaded = f.reload > 0 && this.t >= f.reload; if (loaded) { hand.mag = hand.gun.mag; hand.spare--; f.reload = 0; f.spray = 0; f.cool = 0; f.cover = null; }
    if (f.blind > this.t && !working) { f.cover = null; return; }
    if (f.reload) {
      if (f.target && hand.mag > 0) { f.reload = 0; f.cover = null; }
      else {
        if (f.target && f.spooked !== f.target) {
          // Caught reloading: get out of sight, or draw the pistol when the enemy is on top of them.
          f.spooked = f.target;
          if (this.smart(f)) { f.cover = this.hideout(f); if (f.main === hand && f.side.mag && (!f.cover || dist(f, f.target) < 6)) { f.cover = null; return this.swap(f, f.side); } }
        }
        if (f.cover) this.duck(f); else this.travel(f, 0.85, true);
        return;
      }
    }
    if (f.gun === GUNS.knife && !f.stalk && this.t > (f.target ? 0 : 3.5) && (f.main?.mag || f.main?.spare || f.side.mag || f.side.spare)) { const to = f.main ?? f.side; this.swap(f, to.mag || to.spare ? to : f.side); f.busy = this.t + 0.3; return; }
    if (f.target && !mustDefuse && this.knife(f, f.target)) return;
    if (f.target && !mustDefuse) {
      if (working) c.work = 0;
      f.ang = atan2(f.target.y - f.y, f.target.x - f.x);
      f.react -= DT;
      if (!hand.mag) {
        const other = f.main && hand === f.main ? f.side : f.main;
        if (hand.spare && f.spooked !== f.target) {
          // Out of bullets in a fight. The pistol is quicker up close; from further off, or against several, cover is better.
          f.spooked = f.target;
          if ((!other?.mag || dist(f, f.target) > 11 || f.facing > 1) && this.smart(f)) { const way = this.hideout(f); if (way && (way.length < 5 || !other?.mag)) { f.cover = way; f.reload = this.t + hand.gun.reload; return this.duck(f); } }
        }
        if (other?.mag && (other === f.main || dist(f, f.target) < 18)) this.swap(f, other); else if (hand.spare) f.reload = this.t + hand.gun.reload; else if (other?.spare) this.swap(f, other);
        else f.gun = GUNS.knife; // nothing left but the knife
        return;
      }
      if (f.react <= 0) while (f.cool <= 1e-6 && hand.mag > 0 && f.target.hp > 0) this.fire(f, f.target, hand);
      const rushing = f.team === this.attackers && this.sides[f.team].atk.tempo === 'fast' && this.phase === 'live';
      if (rushing && f.gun.kind !== 'sniper') this.travel(f, 0.4, false);
      return;
    }
    if (!working) {
      this.grab(f, 1.3);
      if (f.main && hand !== f.main && (f.main.mag || f.main.spare)) return this.swap(f, f.main);
      const call = this.lastCall(f);
      // Reloading throws away what is left in the magazine, so only do it when it is nearly empty and quiet.
      if (hand.spare && (!hand.mag || (hand.mag <= hand.gun.mag * 0.35 && !(call && this.t - call.t < 2.5)))) {
        f.reload = this.t + hand.gun.reload; f.spooked = null;
        // Someone may still be looking this way, so good players step behind something first.
        const near = call ?? this.ear(f, 3); f.cover = near && dist(near, f) < 24 && clear(this.arena, f, near) && this.smart(f) ? this.hideout(f) : null;
        if (f.cover) return this.duck(f);
      }
      if (f.nades.length && f.blind <= this.t && !f.reload && !(f.peek && this.t >= f.peek.from) && this.lob(f)) return;
    }
    this.travel(f, 1, true);
  }
  private away(e: Fighter, f: Pt) { const a = Math.abs(atan2(f.y - e.y, f.x - e.x) - e.ang) % (Math.PI * 2); return a > Math.PI ? Math.PI * 2 - a : a; }
  /** Sneaks up on someone who is looking the other way, or fights on with the knife when out of bullets. */
  private knife(f: Fighter, e: Fighter): boolean {
    const d = dist(f, e), back = this.away(e, f) > 1.7 && e.target !== f, dry = !f.side.mag && !f.side.spare && !(f.main?.mag || f.main?.spare);
    if (f.sized !== e) { f.sized = e; f.stalk = null; if (back && d < 6.5 && f.facing === 1 && this.rng() < 0.25 + this.stat(f, 'nerve') * 0.005) { f.stalk = e; f.gun = GUNS.knife; f.reload = 0; } }
    if (f.stalk !== e && !dry) return false;
    if (f.stalk && (!back || f.facing > 1) && d > 1.6 && !dry) { f.stalk = null; this.swap(f, f.main ?? f.side); return true; }
    f.ang = atan2(e.y - f.y, e.x - f.x); f.gun = GUNS.knife;
    if (d < 1.25) {
      if (f.cool > 0) return true;
      const raw = back ? BACKSTAB : GUNS.knife.dmg; f.cool = GUNS.knife.every;
      this.hurt(e, e.armor > 0 ? raw * GUNS.knife.pen : raw, f, 'knife', false);
      if (e.hp > 0) e.ang = atan2(f.y - e.y, f.x - e.x);
      if (!dry) { f.stalk = null; this.swap(f, f.main ?? f.side); }
      return true;
    }
    // Creep up on someone standing still; run down someone who is moving anyway.
    const h = heading(this.arena, f, e), l = flat(f, h) || 1, move = Math.min(l, SPEED * DT * (e.moving || dry ? 1 : WALK));
    this.walk(f, h, f.x + ((h.x - f.x) / l) * move, f.y + ((h.y - f.y) / l) * move); f.quiet = !e.moving && !dry;
    return true;
  }
  /** One step towards a place. Stairs are where the floor can change. */
  private walk(f: Fighter, to: Pt, x: number, y: number) {
    if (joined(this.arena, f, to.z ?? 0)) f.z = to.z ?? 0;
    const q = slide(this.arena, f, x, y); if (this.arena.doors.length && this.push(f, q)) return; if (this.arena.climb && this.leap(f, q)) return;
    Object.assign(f, q); f.moving = true;
  }
  /** Jumps onto a box, from there onto high ground, or back down. True while the player gets ready for it. Others hear them land. */
  private leap(f: Fighter, q: Pt): boolean {
    const a = this.arena; if (f.z) return false; const from = Math.floor(f.y) * a.w + Math.floor(f.x), to = Math.floor(q.y) * a.w + Math.floor(q.x), way = from === to ? 0 : jump(a, from, to); if (!way) return false;
    if (f.leap?.from !== from || f.leap.to !== to || this.t - f.leap.t > 1) { f.leap = { t: this.t, from, to, up: way > 0 }; this.carry(f, this.f.filter((e) => e.hp > 0)); }
    return way > 0 && this.t - f.leap.t < CROUCH;
  }
  /** Pushes open a closed door on the way. True while it is still swinging, so the player waits for it. */
  private push(f: Fighter, q: Pt): boolean {
    const a = this.arena, l = flat(f, q); if (!l) return false;
    for (const [i, d] of a.doors.entries()) {
      const was = this.doors[i]; if (d.z !== f.z || (was && (was.destroyed || this.t - was.t >= SWING))) continue;
      if (![0, 0.45, 0.9].some((k) => { const s = (l + k) / l; return d.cells.includes(f.z * a.w * a.h + Math.floor(f.y + (q.y - f.y) * s) * a.w + Math.floor(f.x + (q.x - f.x) * s)); })) continue;
      if (!was) { const t = (d.p.a * Math.PI) / 180; this.doors[i] = { t: this.t, front: (f.y - d.p.y) * cos(t) - (f.x - d.p.x) * sin(t) > 0 }; this.carry(f, this.f.filter((e) => e.hp > 0)); }
      return true;
    }
    return false;
  }
  private swap(f: Fighter, to: Held) { f.cover = null; f.gun = to.gun; f.busy = this.t + 0.4; f.reload = 0; f.spray = 0; }

  /** Picks up a better gun, a grenade with room for it, or a defuse kit, lying close by. */
  private grab(f: Fighter, reach: number) {
    const got = (what: string) => this.pickups.push({ t: this.t, by: f, what });
    for (const d of this.drops) {
      if (dist(d, f) > reach) continue;
      if (d.kit && !f.kit && f.team !== this.tr) { f.kit = true; d.kit = false; got('Defuse kit'); }
      if (d.nade && this.room(f, d.nade)) { f.nades.push(d.nade); got(NADE_INFO[d.nade].name); d.nade = null; }
      if (d.held && this.wants(f, d.held)) {
        // Swapping leaves the old gun on the floor for someone else.
        const { gun } = d.held, slot = gun.kind === 'pistol' ? 'side' : 'main', mine = f[slot];
        f[slot] = d.held; d.held = mine; got(gun.name);
        if (slot === 'main' || !f.main) { f.gun = gun; f.reload = 0; f.busy = this.t + 0.4; }
      }
    }
    this.drops = this.drops.filter((d) => d.held || d.kit || d.nade);
  }
  private room(f: Fighter, k: Nade) { return f.nades.length < NADES_MAX && f.nades.filter((x) => x === k).length < NADE_INFO[k].max; }
  private wants(f: Fighter, h: Held) {
    if (!h.mag && !h.spare) return false;
    if (h.gun.kind === 'pistol') return h.gun.cost > f.side.gun.cost || (!f.side.mag && !f.side.spare);
    return !f.main || (!f.main.mag && !f.main.spare) || (h.gun.cost >= f.main.gun.cost + 700 && (h.gun.kind !== 'sniper' || f.p.role === 'AWP'));
  }
  /** Like Counter-Strike, the dead leave their best gun, their best grenade and their kit. */
  private spill(e: Fighter) {
    const nade = (['molotov', 'smoke', 'he', 'flash'] as const).find((k) => e.nades.includes(k)) ?? null, turn = this.rng() * 6.28;
    const put = (d: Partial<Drop>, a: number) => { const x = e.x + cos(a) * 0.95, y = e.y + sin(a) * 0.95, ok = isOpen(this.arena, x, y, e.z); this.drops.push({ x: ok ? x : e.x, y: ok ? y : e.y, z: e.z, held: null, kit: false, nade: null, ...d }); };
    put({ held: e.main ?? e.side }, turn);
    if (nade) put({ nade }, turn + 2.1);
    if (e.kit) put({ kit: true }, turn + 4.2);
  }

  private fire(f: Fighter, e: Fighter, hand: Held) {
    const g = hand.gun, d = dist(f, e), mates = this.alive(f.team).length, foes = this.alive(e.team).length;
    f.cool += g.every; hand.mag--; f.spray++;
    const nerve = mates < foes ? 0.5 + this.stat(f, 'nerve') * 0.006 : 1, recoil = 1 / (1 + Math.max(0, f.spray - 4) * 0.02);
    const chance = Math.max(0.02, Math.min(0.93, (g.acc - g.fall * d) * (0.7 + this.stat(f, 'aim') * 0.0045) * nerve * recoil * (e.moving ? 0.86 : 1) * (1 - this.haze(f) * 0.5) * (f.moving ? (g.kind === 'pistol' || g.kind === 'smg' ? 0.9 : 0.7) : 1)));
    const hit = this.rng() < chance, miss = hit ? 0 : 0.7;
    this.shots.push({ a: { x: f.x, y: f.y, z: f.z }, b: { x: e.x + (this.rng() - 0.5) * miss * 2, y: e.y + (this.rng() - 0.5) * miss * 2, z: e.z }, t: this.t, hit, by: f, gun: g.id });
    if (this.shots.length > 90) this.shots.shift();
    if (!hit) return;
    // Armour covers the body, a helmet covers the head, and nothing covers the legs.
    const roll = this.rng(), head = roll < 0.12 + this.stat(f, 'aim') * 0.0012, legs = roll > 0.88, covered = !legs && e.armor > 0 && (!head || e.helmet);
    const raw = g.dmg * (head ? g.head : legs ? 0.75 : 1) * (0.94 + this.rng() * 0.06), dmg = covered ? raw * g.pen : raw;
    if (covered) { e.armor = Math.max(0, e.armor - (raw - dmg) * 0.5); if (!e.armor) e.helmet = false; }
    this.hurt(e, dmg, f, g.id, head);
    if (e.hp > 0 && !e.target) e.ang = atan2(f.y - e.y, f.x - e.x);
  }

  private hurt(e: Fighter, amount: number, f: Fighter, how: GunId | Nade, head: boolean) {
    if (e.hp <= 0) return;
    const dmg = Math.min(e.hp, amount);
    e.hp -= dmg;
    if (e.hp < 0.5) e.hp = 0;
    if (f.team !== e.team) f.dmg += dmg;
    if (e.hp > 0) return;
    e.d++;
    if (f.team !== e.team) {
      f.k++; this.pay(f, how in GUNS ? GUNS[how as GunId].reward : PAY.nade);
      if (e.team === this.tr) for (const x of this.f) if (x.team !== e.team) this.pay(x, PAY.teamKill);
    }
    this.kills.push({ t: this.t, round: this.round, by: f, who: e, gun: how, head, blind: e.blind > this.t }); f.stalk = null;
    if (f.team !== e.team) { const n = this.kills.filter((k) => k.round === this.round && k.by === f && k.who.team !== f.team).length; if (n > 3) this.feats.push({ kind: n > 4 ? 'Ace' : '4K', by: f, round: this.round, t: this.t, n }); }
    if (this.alive(e.team).length === 1) this.alone[e.team] = this.alive((1 - e.team) as 0 | 1).length;
    this.spill(e);
    this.seen[(1 - e.team) as 0 | 1].delete(e); this.heard[(1 - e.team) as 0 | 1].delete(e);
    if (this.charge.by === e) { if (this.charge.state === 'held') Object.assign(this.charge, { state: 'down', x: e.x, y: e.y, z: e.z }); this.charge.by = null; this.charge.work = 0; }
  }

  private pay(f: Fighter, n: number) { const was = f.money; f.money = Math.min(PAY.max, f.money + n); f.income += f.money - was; }

  private travel(f: Fighter, speed: number, turn: boolean) {
    const a = this.arena, out = this.peeks(f), goal = out ?? this.loot(f) ?? (f.team === this.attackers ? this.attack(f) : this.defend(f));
    if (!goal) return;
    const d = dist(f, goal.at);
    f.quiet = !out && this.sneaks(f);
    speed *= f.gun.pace * (f.quiet ? WALK : 1);
    if (d > 0.35) {
      const h = heading(a, f, goal.at), l = flat(f, h) || 1, move = Math.min(l, SPEED * speed * DT);
      const nx = f.x + ((h.x - f.x) / l) * move, ny = f.y + ((h.y - f.y) / l) * move, here = this.burning(f);
      const ahead = !here && this.fires.some((s) => (s.z ?? 0) === f.z && hypot(nx - s.x, ny - s.y) < s.r + 0.3);
      // Nobody walks into fire unless the round depends on it, and anyone caught in it gets out.
      if (ahead && !(this.phase === 'set' && f.team !== this.attackers && this.charge.t - this.t < 14)) { if (turn) f.ang = atan2(h.y - f.y, h.x - f.x); return; }
      if (here && dist(f, goal.at) < here.r + 1.5) return this.escape(f, here);
      this.walk(f, h, nx, ny);
      if (turn) f.ang = (out ? atan2(out.watch.y - f.y, out.watch.x - f.x) : atan2(h.y - f.y, h.x - f.x)) || f.ang;
    } else if (this.burning(f)) this.escape(f, this.burning(f)!);
    else if (turn) {
      // Hold the angle, unless a teammate has just called something in view.
      const call = [...this.seen[f.team].values()].filter((s) => this.t - s.t < 2 && dist(s, f) < 22 && clear(a, f, s))[0];
      const ear = this.ear(f, 1.5), w = call && this.rng() < 0.3 + this.stat(f, 'teamplay') * 0.006 ? call : ear && clear(a, f, ear) ? ear : goal.watch;
      if (w && dist(w, f) > 0.5) f.ang = atan2(w.y - f.y, w.x - f.x);
    }
  }

  /** Where to step out to for a look at a spot: the closest place with a view of it, or null when that is too far away or this player has something better to do. */
  private view(f: Fighter, see: Pt): Pt | null {
    const c = this.charge; if (f.hp <= 0 || f.blind > this.t || (c.by === f && (c.work > 0 || this.phase === 'live'))) return null;
    return clear(this.arena, f, see) ? { x: f.x, y: f.y, z: f.z } : this.nearest(f, (q) => dist(q, see) > 2.5 && clear(this.arena, q, see), 9)?.at(-1) ?? null;
  }
  /** A flash is only worth something if somebody uses it. Whoever threw it steps out just as it goes off, and so does the closest teammate when attacking. */
  private followUp(f: Fighter, see: Pt, lands: number, until: number) {
    const mate = f.team === this.attackers ? this.alive(f.team).filter((x) => x !== f && !x.target && dist(x, f) < 8).sort((p, q) => dist(p, f) - dist(q, f))[0] : undefined;
    for (const x of [f, mate]) if (x) { const old = x.peek && this.t < x.peek.until && clear(this.arena, x.peek.at, see) ? x.peek.at : null, at = old && x.hp > 0 && x.blind <= this.t ? old : this.view(x, see); if (at) x.peek = { at, see: { x: see.x, y: see.y, z: see.z ?? 0 }, from: Math.min(lands, lands + 0.1 - walkDist(this.arena, x, at) / (SPEED * x.gun.pace)), until }; }
  }
  private peeks(f: Fighter): { at: Pt; watch: Pt } | null {
    const p = f.peek; if (!p || this.t < p.from) return null;
    if (this.t > p.until || f.blind > this.t || this.burning(f)) { f.peek = null; return null; } return { at: p.at, watch: p.see };
  }
  /** Someone with only a pistol goes for a dropped rifle nearby; a defuser without a kit goes for a kit. */
  private loot(f: Fighter): { at: Pt; watch?: Pt } | null {
    const c = this.charge, kit = this.phase === 'set' && f.team !== this.attackers && !f.kit && c.by !== f && c.t - this.t > 12;
    if (!this.drops.length || (c.by === f && c.work > 0)) return null;
    if (this.won(f)) {
      // One defuses, taking a kit first if that is quicker. The others collect what is lying around, unless it is about to blow up.
      const lead = this.defuser(f.team), pick = (l: Drop[], reach: number) => l.map((d) => ({ at: snap(this.arena, d), d: walkDist(this.arena, f, snap(this.arena, d)) })).filter((q) => q.d < reach).sort((p, q) => p.d - q.d)[0];
      if (lead.f === f) return lead.via ? { at: lead.via } : null;
      if (lead.time > c.t - this.t) return null;
      const best = pick(this.drops.filter((d) => (d.held && d.held.gun.kind !== 'pistol' && this.wants(f, d.held)) || (d.nade && this.room(f, d.nade))), 30);
      return best ? { at: best.at } : null;
    }
    // Trading up for a better gun can wait until nobody is around.
    const call = this.lastCall(f), calm = this.phase === 'live' && !(call && this.t - call.t < 3);
    const near = this.drops.filter((d) => ((d.held && (!f.main || calm) && d.held.gun.kind !== 'pistol' && this.wants(f, d.held)) || (kit && d.kit) || (calm && d.nade && this.room(f, d.nade) && dist(d, f) < 4)) && dist(d, f) < 6 && !this.fires.some((x) => dist(x, d) < x.r + 1)).sort((a, b) => dist(a, f) - dist(b, f))[0];
    return near && walkDist(this.arena, f, snap(this.arena, near)) < 9 ? { at: snap(this.arena, near), watch: this.lastCall(f) } : null;
  }

  /** The next step of someone's route, or nothing once they are through with it. */
  private route(f: Fighter, path: Pt[], mid: Pt): { at: Pt; watch?: Pt } | null {
    if (f.leg >= path.length) return null;
    const next = path[f.leg];
    if (dist(f, next) < 1.2) {
      if (next.w && !f.wait) f.wait = this.t + next.w;
      if (this.t < f.wait) return { at: next, watch: heading(this.arena, f, mid) };
      f.leg++; f.wait = 0;
    }
    return f.leg < path.length ? { at: path[f.leg], watch: mid } : null;
  }

  private attack(f: Fighter): { at: Pt; watch?: Pt } | null {
    const a = this.arena, c = this.charge, tac = this.sides[f.team].atk, site = tac.site, mid = siteCentre(a, site);
    if (c.state === 'set') {
      // Nobody can defuse in time any more, so get clear of the blast.
      if (c.t - this.t < DEFUSE.kit && !c.work && dist(f, c) < 15) return { at: snap(a, a.atk), watch: a.atk };
      // A defuse can be heard: go and stop it instead of guarding a corner with no view of the bomb.
      if (c.by && c.work > 0.3 + (100 - this.stat(f, 'strategy')) * 0.012 && dist(f, c) < HEAR.shot / 2) {
        const by = { x: c.by.x, y: c.by.y, z: c.by.z }, smoky = this.smokes.some((q) => dist(q, by) < SMOKE_R + 1);
        // Take the shot from here, or from the closest spot that has one. Smoke means going right up to them.
        if (clear(a, f, by) && !smoky) return { at: { x: f.x, y: f.y, z: f.z }, watch: by };
        const way = smoky ? null : this.nearest(f, (q) => clear(a, q, by), 24);
        return { at: way?.at(-1) ?? snap(a, by), watch: by };
      }
      // In a plan you drew, players finish their route first, with its waits, unless they have a spot for after the plant.
      const way = tac.own && !tac.after?.[f.slot] ? this.route(f, tac.paths[f.slot], mid) : null; if (way) return way;
      if (!f.post) { f.post = guard(a, tac, f.slot, c); if (!Number.isFinite(walkDist(a, f, f.post))) f.post = guard(a, { ...tac, after: undefined }, f.slot, c); }
      // Cover the ways defenders come back, from their start and from the other site, or wherever a teammate last called one.
      return { at: f.post, watch: this.lastCall(f) ?? (f.slot % 2 && clear(a, f.post, c) ? { x: c.x, y: c.y, z: c.z } : heading(a, f.post, f.slot ? siteCentre(a, site === 'A' ? 'B' : 'A') : a.def, 9)) };
    }
    if (c.state === 'down') {
      const near = this.alive(f.team).reduce((m, x) => (dist(x, c) < dist(m, c) ? x : m));
      if (near === f) { if (dist(f, c) < 0.8) Object.assign(c, { state: 'held', by: f }); return { at: snap(a, c), watch: mid }; }
    }
    const path = tac.paths[f.slot];
    // When time runs short the rest of the route is dropped for good.
    if (this.t >= 56) f.leg = path.length;
    const way = this.route(f, path, mid); if (way) return way;
    if (!this.go && this.t < GO[tac.tempo] && this.t < 56) return { at: path.at(-1) ?? mid, watch: heading(a, f, mid) };
    this.go = true;
    if (c.by === f && inSite(a, site, f) && !f.target) {
      c.work += DT;
      if (c.work >= PLANT) {
        Object.assign(c, { state: 'set', x: f.x, y: f.y, z: f.z, by: null, t: this.t + FUSE, work: 0 });
        this.phase = 'set'; this.pay(f, PAY.plant);
      }
      return null;
    }
    const spread = [[-2.5, -2], [2.5, -1.5], [0, 0], [-1.5, 2.5], [2.5, 2]][f.slot];
    return { at: snap(a, { x: mid.x + spread[0], y: mid.y + spread[1], z: mid.z }), watch: a.holds[site][f.slot % a.holds[site].length] };
  }

  /** The fire someone is standing in. It does not reach through walls. */
  burning(f: Pt) { return this.fires.find((s) => dist(s, f) < s.r && (dist(s, f) < 1 || clear(this.arena, s, f))); }
  private escape(f: Fighter, fire: Pt) {
    const out = atan2(f.y - fire.y, f.x - fire.x);
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 2, -2, 3.1]) {
      const x = f.x + cos(out + turn) * SPEED * DT, y = f.y + sin(out + turn) * SPEED * DT;
      if (isOpen(this.arena, x, y, f.z) && (!this.arena.block || free(this.arena, f, { x, y, z: f.z }))) { const q = slide(this.arena, f, x, y); if (this.arena.climb && this.leap(f, q)) return; Object.assign(f, q); f.moving = true; f.ang = out + turn; return; }
    }
  }

  /** Throws a grenade if there is a planned or sensible one right now. */
  private lob(f: Fighter): boolean {
    const attacking = f.team === this.attackers, tac = this.sides[f.team][attacking ? 'atk' : 'def'], c = this.charge, call = this.lastCall(f), fresh = call && this.t - call.t < 2.5 ? call : undefined;
    const has = (k: Nade) => f.nades.includes(k), five = this.alive(f.team);
    // Once the bomb is down, what was planned for after the plant takes the place of throws that never happened.
    const down = attacking && c.state === 'set', keep = down && !!tac.keep?.[f.slot], late = down && (keep || tac.nades.some(isLate));
    for (const [i, n] of tac.nades.entries()) {
      // Throws for after the plant belong to the whole team: whoever has one and is close enough.
      if ((late || n.slot !== f.slot) && !isLate(n)) continue;
      if (f.thrown.has(i) || !has(n.kind) || dist(f, n.at) > REACH || !this.throwable(f, n.at)) continue;
      if (n.when === 'go' ? !(attacking ? this.go : fresh) : typeof n.when === 'number' ? this.t < n.when : !down || !this.due(f, n.when)) continue;
      // Leave it to the player picked for it, as long as they can still throw it.
      if (isLate(n) && n.by !== undefined && n.by !== f.slot && five.some((x) => x.slot === n.by && x.nades.includes(n.kind) && dist(x, n.at) <= REACH)) continue;
      if (this.taken(f.team, n.kind, n.at, 1.5)) continue;
      for (const x of isLate(n) ? five : [f]) x.thrown.add(i);
      return this.toss(f, n.kind, n.at);
    }
    // Keep anything the plan still needs, with one to spare in case its carrier dies, and leave a gap between improvised throws.
    const kept = (k: Nade) => { if (attacking && tac.nades.some((q, i) => q.kind === k && isLate(q) && q.by === f.slot && !f.thrown.has(i)) && f.nades.filter((x) => x === k).length < 2) return true; const n = attacking ? tac.nades.filter((q, i) => q.kind === k && isLate(q) && !f.thrown.has(i)).length : 0; return n > 0 && five.reduce((s, x) => s + x.nades.filter((q) => q === k).length, 0) <= n + 1; };
    const spare = (k: Nade) => has(k) && !kept(k) && (this.phase === 'set' || !tac.nades.some((n, i) => n.slot === f.slot && n.kind === k && !isLate(n) && !f.thrown.has(i)));
    if (this.t - this.lastThrow[f.team] < 1.3) return false;
    if (attacking && c.state === 'set' && c.work > 0.4 && dist(f, c) > 4 && dist(f, c) < REACH && this.throwable(f, c)) { const k = (keep ? (['molotov', 'he', 'flash'] as const) : (['molotov', 'he'] as const)).find((q) => has(q) && !this.taken(f.team, q, c, 2)); if (k) return this.toss(f, k, c); }
    if (keep) return false;
    if (fresh) {
      const d = dist(f, fresh), k = (['flash', 'he', 'molotov'] as const).find((q) => spare(q) && !this.taken(f.team, q, fresh, 3) && (q !== 'flash' || (d > 4 && d < 17 && this.throwable(f, fresh) && !!this.view(f, fresh))));
      if (k && d > (k === 'flash' ? 4 : 5) && d < 17 && this.throwable(f, fresh) && five.every((x) => k === 'flash' || dist(x, fresh) > 3.6)) return this.toss(f, k, fresh);
    }
    if (attacking && this.phase === 'live' && this.go) {
      const mid = siteCentre(this.arena, tac.site); if (dist(f, mid) >= 15 || !f.nades.some(spare)) return false;
      const posts = this.unseen(f.team, tac.site).filter((q) => dist(q, f) > 5 && dist(q, f) < REACH && this.throwable(f, q) && five.every((x) => dist(x, q) > 3.6)); if (!posts.length) return false;
      for (const k of ['smoke', 'flash', 'molotov'] as const) {
        const free = spare(k) ? (k === 'flash' && this.throwable(f, mid) && !five.some((x) => dist(x, mid) < 5 || this.sees(x, mid)) ? [mid] : posts).filter((q) => !this.taken(f.team, k, q, 4)) : [];
        if (free.length) return this.toss(f, k, free[Math.floor(this.rng() * free.length)]);
      }
    }
    return false;
  }
  /** Whether the team already has the same grenade working on a spot. Fire in smoke is a waste as well. */
  private taken(team: 0 | 1, kind: Nade, at: Pt, r: number) { return this.aims.some((q) => q.team === team && q.kind === kind && q.until > this.t && dist(q.at, at) < r) || (kind === 'molotov' && this.smokes.some((s) => s.until > this.t && dist(s, at) < SMOKE_R)); }
  /** The spots on a site where a defender could still be: nobody looked there lately, or an enemy was noticed close by. */
  private unseen(team: 0 | 1, site: Site): Pt[] {
    const posts = this.arena.holds[site], near = (l: Map<Fighter, Pt & { t: number }>, q: Pt, age: number) => [...l].some(([e, s]) => e.hp > 0 && this.t - s.t < age && dist(s, q) < 4);
    if (this.t - this.sweptAt > 0.2) { this.sweptAt = this.t; const five = this.alive(team); posts.forEach((q, i) => { if (five.some((x) => dist(x, q) < 2 || (dist(x, q) < 20 && this.sees(x, q)))) this.swept[i] = this.t; }); }
    return posts.filter((q, i) => this.t - (this.swept[i] ?? -99) > 8 || near(this.seen[team], q, 6) || near(this.heard[team], q, 3));
  }
  /** Whether the moment for a throw after the plant has come. */
  private due(f: Fighter, when: Throw['when']) { const c = this.charge, since = FUSE - (c.t - this.t); return when === 'defuse' ? !!c.by && c.work > 0.4 && dist(f, c) < HEAR.shot / 2 : since >= waits(when as Later); }
  /** Grenades go over walls, but not through a floor. */
  private throwable(f: Fighter, at: Pt) { return (at.z ?? 0) === f.z || clear(this.arena, f, at); }
  private toss(f: Fighter, kind: Nade, at: Pt): boolean {
    f.nades.splice(f.nades.indexOf(kind), 1);
    const skill = this.stat(f, 'utility'), d = dist(f, at), off = (100 - skill) * 0.0035 * d * this.rng(), turn = this.rng() * 6.28;
    const to = snap(this.arena, { x: at.x + cos(turn) * off, y: at.y + sin(turn) * off, z: at.z });
    this.aims.push({ team: f.team, kind, at: { x: at.x, y: at.y, z: at.z ?? 0 }, until: this.t + 0.45 + d * 0.035 + (kind === 'smoke' ? 7 + skill * 0.08 : kind === 'molotov' ? FIRE[f.team === this.tr ? 'atk' : 'def'].lasts : 2.5) });
    this.air.push({ kind, from: { x: f.x, y: f.y, z: f.z }, to, t0: this.t, t1: this.t + 0.45 + d * 0.035, by: f, skill });
    f.busy = this.t + (kind === 'flash' ? 0.25 : 0.4); f.ang = atan2(at.y - f.y, at.x - f.x); this.lastThrow[f.team] = this.t;
    if (kind === 'flash') { const lands = this.t + 0.45 + d * 0.035, foe = this.lastCall(f); this.followUp(f, foe && this.t - foe.t < 4 && dist(foe, at) < 6 ? foe : at, lands, lands + 1.8); }
    return true;
  }
  /** Check every panel against the same pre-blast walls before clearing any doorway. */
  private breakDoors(at: Pt) {
    const a = this.arena;
    const broken: number[] = [];
    a.doors.forEach(({ p, z, cells }, i) => {
      if (p.k !== 'yellowdoor' || this.doors[i]?.destroyed || z !== (at.z ?? 0)) return;
      if (cells.some(c => {
        const panel = { x: c % a.w + 0.5, y: Math.floor(c / a.w) % a.h + 0.5, z };
        return flat(at, panel) <= 3 && clear(a, at, panel);
      })) broken.push(i);
    });
    for (const i of broken) {
      this.doors[i] = { t: this.t, front: false, destroyed: true };
      setDoor(a, i, true);
    }
  }
  private land({ kind, to, by, skill }: Flying) {
    this.blasts.push({ kind, x: to.x, y: to.y, z: to.z ?? 0, t: this.t }); let hit = null as Fighter | null;
    if (kind === 'smoke') {
      this.smokes.push({ ...to, t: this.t, until: this.t + 7 + skill * 0.08 });
      this.fires = this.fires.filter((s) => dist(s, to) > SMOKE_R + 1); // smoke puts fire out
    } else if (kind === 'molotov') {
      if (!this.smokes.some((s) => dist(s, to) < SMOKE_R)) { const { r, lasts } = FIRE[by.team === this.tr ? 'atk' : 'def']; this.fires.push({ ...to, t: this.t, until: this.t + lasts, by, r }); }
    } else for (const e of this.f) {
      const d = dist(e, to), ally = e.team === by.team;
      if (e.hp <= 0 || (d > 1.5 && !clear(this.arena, e, to))) continue;
      if (kind === 'he') { if (d < BLAST.r && !ally) { const raw = BLAST.dmg * exp(-4.5 * (d / BLAST.r) * (d / BLAST.r)), dmg = e.armor ? raw * BLAST.armour : raw; if (e.armor) e.armor = Math.max(0, e.armor - (raw - dmg) * 0.5); this.hurt(e, dmg, by, 'he', false); } continue; }
      // A flash blinds everyone who can see it: longest up close and looking at it, briefly from behind. Teammates nearly always know it is coming.
      if (d > FLASH_R || e === by || (ally && this.rng() < 0.8 + skill * 0.0015)) continue;
      // A quick player sometimes sees it in the air and turns away in time. A well thrown one leaves less time for that.
      if (!ally && this.away(e, to) < FLASH.by[1][0] && this.rng() < Math.max(0.05, Math.min(0.4, 0.2 + (this.stat(e, 'reflex') - skill) * 0.005))) e.ang = atan2(e.y - to.y, e.x - to.x);
      const turned = this.away(e, to), [, white, all] = FLASH.by.find((q) => turned < q[0])!, near = 1 - d / FLASH_R, blind = this.t + ((white + all) / 2) * near;
      if (blind - this.t > 0.15) { if (blind > e.blind) { e.blind = blind; e.daze = this.t + all * near; } e.target = null; e.stalk = null; if (!ally && (!hit || e.blind > hit.blind)) hit = e; }
    }
    if (kind === 'he' && this.arena.doors.length) this.breakDoors(to);
    // Somebody is blind: go for them while it lasts.
    if (hit && by.hp > 0) this.followUp(by, hit, this.t, Math.min(hit.blind, this.t + 3));
  }

  /** Who can finish the defuse first, how long it takes them, and the kit to fetch on the way if that saves time. */
  private defuser(team: 0 | 1): { f: Fighter; time: number; via: Pt | null } {
    const a = this.arena, c = this.charge, spot = snap(a, c), kits = this.drops.filter((d) => d.kit).map((d) => snap(a, d));
    const plan = (f: Fighter) => {
      let time = walkDist(a, f, spot) / SPEED + (f.kit ? DEFUSE.kit : DEFUSE.bare) - (c.by === f ? c.work : 0), via: Pt | null = null;
      if (!f.kit && !(c.by === f && c.work > 0) && this.stat(f, 'strategy') > 35) for (const k of kits) { const t = (walkDist(a, f, k) + walkDist(a, k, spot)) / SPEED + DEFUSE.kit + 0.3; if (t < time) { time = t; via = k; } }
      return { f, time, via };
    };
    if (c.by && c.work > 0 && c.by.team === team) return plan(c.by);
    return this.alive(team).map(plan).reduce((m, x) => (x.time < m.time ? x : m));
  }

  private defend(f: Fighter): { at: Pt; watch?: Pt } | null {
    const a = this.arena, c = this.charge, me = this.sides[f.team];
    if (c.state === 'set') {
      const mates = this.alive(f.team), spot = snap(a, c), left = c.t - this.t;
      // Whoever can finish first goes for it, which is usually someone with a kit.
      const { f: lead, time, via } = this.defuser(f.team), foes = this.alive(this.attackers).length;
      const tooLate = !c.work && time > left + 0.5, hopeless = foes >= mates.length * 3 && !!f.main && f.main.gun.cost >= 2700 && !c.work;
      // Save the guns for next round when there is no time, or no real chance.
      if (tooLate || hopeless) return { at: walkDist(a, snap(a, a.def), spot) > 14 ? snap(a, a.def) : snap(a, a.atk), watch: c };
      if (lead === f && via && this.won(f)) return { at: via };
      if (lead === f && dist(f, c) < 1.1) {
        if (c.by !== f) { c.by = f; c.work = 0; }
        c.work += DT;
        return null;
      }
      // Gather nearby before going in together, if there is time and a reason to.
      const soon = left < (lead.kit ? 11 : 17) + 4 + (100 - me.know) * 0.02;
      // No waiting when the enemy is already dead, or clearly outnumbered by those who are here.
      const here = mates.filter((x) => dist(x, c) < 17).length, enough = !foes || (here > foes && this.stat(f, 'strategy') > 40);
      const wait = !soon && !enough && dist(f, c) < 15 && mates.length > 1 && mates.some((x) => walkDist(a, x, snap(a, c)) > 19);
      return { at: wait ? { x: f.x, y: f.y, z: f.z } : lead === f ? snap(a, c) : snap(a, { x: c.x + (f.slot - 2) * 1.5, y: c.y + (f.slot % 2 ? 2 : -2), z: c.z }), watch: c };
    }
    const own = me.def.paths[f.slot].at(-1)!, moved = snap(a, { x: own.x + f.shift.x, y: own.y + f.shift.y, z: own.z }), post = !me.def.eco && clear(a, own, moved) ? moved : own, A = siteCentre(a, 'A'), B = siteCentre(a, 'B');
    if (!f.rotateTo) {
      const count = { A: 0, B: 0 };
      for (const [e, s] of this.seen[f.team]) if (this.t - s.t < 4 && e.hp > 0) {
        const S: Site = dist(s, A) < dist(s, B) ? 'A' : 'B';
        if (dist(s, S === 'A' ? A : B) < 16) count[S] += c.by === e ? 2 : 1;
      }
      // Several sets of footsteps at one site are a reason to move too.
      for (const [e, s] of this.heard[f.team]) if (this.t - s.t < 3 && e.hp > 0 && !(this.t - (this.seen[f.team].get(e)?.t ?? -9) < 4)) {
        const S: Site = dist(s, A) < dist(s, B) ? 'A' : 'B';
        if (dist(s, S === 'A' ? A : B) < 16) count[S] += 0.4;
      }
      const hot: Site | null = count.A >= 2 && count.A > count.B ? 'A' : count.B >= 2 && count.B > count.A ? 'B' : null;
      if (hot && dist(post, hot === 'A' ? A : B) > 10) {
        f.rotateAt ||= this.t + 5.5 - this.stat(f, 'strategy') * 0.045 - me.know * 0.01;
        if (this.t >= f.rotateAt) f.rotateTo = hot;
      } else if (!hot) f.rotateAt = 0;
    }
    f.post = f.rotateTo ? snap(a, a.holds[f.rotateTo][f.slot % a.holds[f.rotateTo].length]) : post;
    return { at: f.post, watch: f.rotateTo ? this.lastCall(f) ?? siteCentre(a, f.rotateTo) : this.approach(f) };
  }

  /** Where a holding defender looks: the way attackers come in. Every other player covers the middle. */
  private approach(f: Fighter): Pt {
    const a = this.arena, ends = (['A', 'M', 'B'] as const).map((l) => snap(a, a.lanes[l].at(-1)!)), post = f.post!;
    const near = ends.reduce((m, q) => (walkDist(a, post, q) < walkDist(a, post, m) ? q : m)), eye = f.slot % 2 && near !== ends[1] && walkDist(a, post, ends[1]) < 24 ? ends[1] : near;
    const at = clear(a, post, eye) ? eye : heading(a, post, eye, 9), sway = sin(this.t * 0.9 + f.slot * 2) * 0.3, dx = at.x - f.x, dy = at.y - f.y;
    return { x: f.x + dx * cos(sway) - dy * sin(sway), y: f.y + dx * sin(sway) + dy * cos(sway) };
  }
  private lastCall(f: Fighter): (Pt & { t: number }) | undefined {
    let best: (Pt & { t: number }) | undefined;
    for (const s of this.seen[f.team].values()) if (this.t - s.t < 6 && (!best || s.t > best.t)) best = s;
    return best;
  }

  private rules() {
    const atk = this.attackers, def = (1 - atk) as 0 | 1, c = this.charge;
    if (c.by && c.state === 'held') { c.x = c.by.x; c.y = c.by.y; c.z = c.by.z; }
    if (this.phase === 'live') {
      this.clock = ROUND - this.t;
      if (!this.alive(atk).length) return this.end(def, 'Terrorists eliminated');
      if (!this.alive(def).length) return this.end(atk, 'Counter-Terrorists eliminated');
      if (this.clock <= 0) return this.end(def, 'Time ran out');
    } else {
      this.clock = c.t - this.t;
      if (c.by && c.work >= (c.by.kit ? DEFUSE.kit : DEFUSE.bare)) { this.pay(c.by, PAY.defuse); return this.end(def, 'Bomb defused'); }
      if (this.clock <= 0) {
        this.blasts.push({ kind: 'charge', x: c.x, y: c.y, z: c.z, t: this.t });
        for (const f of this.f) if (f.hp > 0) { f.hp = Math.max(0, f.hp - Math.max(0, 260 * (1 - dist(f, c) / 12)) * (f.armor ? 0.6 : 1)); if (f.hp < 0.5) { f.hp = 0; f.d++; } }
        return this.end(atk, 'Bomb exploded');
      }
      if (!this.alive(def).length) return this.end(atk, 'Counter-Terrorists eliminated');
    }
  }

  private end(w: 0 | 1, how: string) {
    const l = (1 - w) as 0 | 1;
    const planted = this.phase === 'set', prize = how.startsWith('Bomb') ? PAY.objective : PAY.win, consolation = PAY.loss[this.losses[l]] + (planted && l === this.tr ? PAY.planted : 0);
    for (const f of this.f) {
      if (f.team === w) this.pay(f, prize);
      // Attackers who are still alive when time runs out get nothing.
      else if (!(how === 'Time ran out' && f.hp > 0)) this.pay(f, consolation);
      if (f.hp > 0) this.grab(f, f.team === w ? 10 : 1.3);
    }
    // Only counts if they were still outnumbered when left alone, and won it.
    if (this.alone[w] > 1) { const by = this.alive(w)[0] ?? (this.kills.filter((k) => k.round === this.round && k.who.team === w).at(-1)?.who); if (by) this.feats.push({ kind: 'Clutch', by, round: this.round, t: this.t, n: this.alone[w] }); }
    this.losses[l] = Math.min(4, this.losses[l] + 1); this.losses[w] = Math.max(0, this.losses[w] - 1);
    this.score[w]++; const used = (t: 0 | 1) => this.sides[t][t === this.tr ? 'atk' : 'def'].id;
    const seen = this.kills.filter((k) => k.round === this.round && k.by.team !== k.who.team), tenth = (v: number) => Math.round(v * 10) / 10;
    this.log.push({ planted, first: seen[0]?.by.team ?? null, kills: [0, 1, 2, 3, 4].map((i) => seen.filter((k) => k.by.team === 0 && k.by.slot === i).length), falls: this.kills.filter((k) => k.round === this.round && k.who.team === 0).map((k) => [k.who.slot, tenth(k.who.x), tenth(k.who.y)]),
      winner: w, how, side: w === this.tr ? 'atk' : 'def', plan: [used(0), used(1)], value: [this.economy[0].value, this.economy[1].value] });
    // log grew, so `attackers` now describes the next round; the viewer uses `winner` until then.
    this.winner = w; this.message = how; this.phase = 'end'; this.endT = this.t + 3;
  }

  /** A player's highlights in this match, best first. A round with an ace does not also count as a 4K. */
  highlights(f: Fighter): string[] {
    const own = this.feats.filter((x) => x.by === f), aces = own.filter((x) => x.kind === 'Ace'), fours = own.filter((x) => x.kind === '4K' && !aces.some((a) => a.round === x.round));
    return [...aces.map(() => 'Ace'), ...own.filter((x) => x.kind === 'Clutch').sort((a, b) => b.n - a.n).map((x) => `1v${x.n} clutch`), ...fours.map(() => '4K')];
  }
  /** Runs to the end of the current round, or of the whole match. */
  skip(all: boolean) {
    const from = this.round;
    for (let i = 0; i < 200000 && !this.over && (all || this.round === from); i++) this.step();
    if (!all) while (this.phase === 'end' && !this.over) this.step();
  }
  rating(f: Fighter) { const n = Math.max(1, this.round); return 0.55 * (f.k / n) / 0.68 + 0.25 * (1 - f.d / n) / 0.32 + 0.2 * (f.dmg / n) / 75; }
}
