// Built-in arenas. Rooms are carved out of solid walls before cover is added.
import dust2 from './arenas/dust2.json' with { type: 'json' };
import inferno from './arenas/inferno.json' with { type: 'json' };
import nuke from './arenas/nuke.json' with { type: 'json' };
import mirage from './arenas/mirage.json' with { type: 'json' };
import { PROP, PROPS, doorway, footprint, type Prop } from './props.ts';
/** The usual map size. A map can bring its own, up to the largest. */
export const MW = 64, MH = 40, SIZE = { minW: 40, minH: 28, maxW: 96, maxH: 72 };
/** `z` is 1 on the floor below the ground, 2 on the upper floor, and left out or 0 on the ground. */
export interface Pt { x: number; y: number; /** Seconds to wait here, on a tactic route. */ w?: number; z?: number }
export type Rect = [x: number, y: number, w: number, h: number];
export type Site = 'A' | 'B';
export type Lane = 'A' | 'M' | 'B';
export const THEMES = ['desert', 'plant', 'village', 'yard', 'snow', 'night', 'sunny', 'facility'] as const;
export type Theme = (typeof THEMES)[number];
/** What a cell can be. A slanted wall is solid too, but drawn as half a cell. Stairs belong to both floors and join them.
 * High ground is still the ground, only raised: everyone sees over its edge, but the way up is a ramp. Ramps say which way is up. */
export const WALL = '0', FLOOR = '1', COVER = '2', SLANT = '3', STAIRS = '4', HIGH = '5', RAMPS = ['6', '7', '8', '9'] as const;
/** Up, right, down and left, in the order of the ramps. */
const RISE = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/** Plain data, safe to store in a save file. `cells` is one digit per cell, and `under` is the same for the floor below. */
export interface ArenaDef {
  id: string; name: string; about: string; theme: Theme; cells: string; sites: Record<Site, Rect>; atk: Pt; def: Pt;
  lanes: Record<Lane, Pt[]>; holds: Record<Lane, Pt[]>; labels: [text: string, x: number, y: number, z?: number][]; custom?: boolean;
  w?: number; h?: number; under?: string; /** Catwalks and rooms above the ground. A 0 is thin air there, and stairs lead down to the ground. */ upper?: string; /** Materials of each floor, one letter per cell. */ mat?: string; underMat?: string; upMat?: string; props?: Prop[]; /** Sites that are on the floor below. */ low?: Site[]; /** Routes and holding spots were chosen for this map by hand. */ tuned?: boolean;
}
/** A map in play. Cells are numbered row by row, with the floor below after the ground, and the upper floor after that: `open` can be walked on, `see` can be seen across. */
export interface Arena extends ArenaDef { w: number; h: number; open: Uint8Array; readonly see: Uint8Array; /** 1 for stairs, 2 for low ground that runs on underneath high ground. */ readonly link: Uint8Array; /** The same between the ground and the upper floor: 1 for stairs, 2 where high ground or the top of a ramp runs on onto it. */ readonly lift: Uint8Array; /** Where the upper floor hangs over the ground. */ readonly deck: Uint8Array; readonly floors: 1 | 2 | 3;
  /** How high each cell lies, from 0 to 1, and the edges nobody can walk across, one bit for each neighbour. Null on level maps. */ readonly rise: Float32Array | null; readonly block: Uint8Array | null;
  /** The tops of boxes that players jump onto, half as high as high ground. Null on maps where nobody jumps up or down. */ readonly climb: Uint8Array | null;
  /** Doors that start each round closed. */ readonly doors: { p: Prop; z: number; cells: number[] }[] }
const p = (x: number, y: number): Pt => ({ x, y });
/** Where low ground runs on underneath high ground, and the walls it passes on the way in: a wall up to three cells thick may stand over the way in. `may` names more walls that could have a way underneath. */
export function passages(d: Pick<ArenaDef, 'w' | 'cells' | 'under'>, may = (_: number) => false): { mouths: Set<number>; walls: Set<number> } {
  const w = d.w ?? MW, mouths = new Set<number>(), walls = new Set<number>(), u = d.under; if (!u?.includes(FLOOR)) return { mouths, walls };
  for (let i = 0; i < u.length; i++) if (d.cells[i] === HIGH && u[i] === FLOOR) for (const o of [1, -1, w, -w]) {
    let k = i + o; while (Math.abs(k - i) <= 3 * Math.abs(o) && d.cells[k] === WALL && (u[k] === FLOOR || may(k))) k += o;
    if (d.cells[k] === FLOOR) { mouths.add(k); for (let j = i + o; j !== k; j += o) walls.add(j); }
  }
  return { mouths, walls };
}
/** The cells where players get through open windows in the walls of the ground floor. */
export function sills(d: { cells: string; w?: number; props?: Prop[] }): Set<number> { const w = d.w ?? MW, s = new Set<number>(); for (const p of d.props ?? []) if (PROP[p.k].sill && !p.z) for (const [x, y] of doorway(p).free) if (d.cells[y * w + x] === WALL || d.cells[y * w + x] === SLANT) s.add(y * w + x); return s; }
export function build(d: ArenaDef): Arena {
  const w = d.w ?? MW, h = d.h ?? MH, n = w * h, low = !!d.under?.includes(FLOOR), up = !!d.upper?.includes(FLOOR), floors = up ? 3 : low ? 2 : 1, all = d.cells + (low ? d.under : up ? WALL.repeat(n) : '') + (up ? d.upper : '');
  const open = Uint8Array.from(all, (v) => +(v === FLOOR || v >= STAIRS)), link = new Uint8Array(n), lift = new Uint8Array(n), deck = new Uint8Array(n), doors: Arena['doors'] = [], cut = new Set<number>(), climb = new Uint8Array(n), drops = new Set<number>(), sill = sills(d);
  if (low) for (let i = 0; i < n; i++) if (d.cells[i] === STAIRS) link[i] = open[n + i] = 1;
  // A way underneath high ground is level with the low ground beside it, so it needs no stairs.
  for (const i of passages(d).mouths) { link[i] = 2; open[n + i] = 1; }
  // High ground lies level with the upper floor, so one leads straight onto the other. So does the top of a ramp.
  if (up) for (let i = 0; i < n; i++) {
    const v = d.cells[i], over = d.upper![i], next = (o: number) => d.upper![i + o] === FLOOR, k = v > HIGH ? +v - 6 : -1, o = k < 0 ? 0 : RISE[k][1] * w + RISE[k][0]; if (over === FLOOR) deck[i] = 1;
    if (over === STAIRS) lift[i] = open[2 * n + i] = open[i]; else if (v === HIGH ? over === FLOOR || [1, -1, w, -w].some(next) : k >= 0 && d.cells[i + o] !== v && next(o)) { lift[i] = 2; open[2 * n + i] = 1; deck[i] = 0; }
  }
  const see = open.slice();
  // Beside the upper floor there is only air to look across, unless a wall stands there.
  if (up) for (let i = 0; i < n; i++) if (d.cells[i] !== WALL && d.cells[i] !== SLANT) see[2 * n + i] = 1;
  for (const p of d.props ?? []) {
    const { walk, sight } = PROP[p.k], z = p.z === 2 && up ? 2 * n : p.z === 1 && low ? n : 0; if (PROP[p.k].drop && !z) for (const [x, y] of footprint(p)) drops.add(y * w + x); if (walk === undefined) continue;
    // Doors and windows cut through walls. Everything else only takes room away.
    const inner = ([x, y]: [number, number]) => x > 0 && y > 0 && x < w - 1 && y < h - 1, at = ([x, y]: [number, number]) => z + y * w + x;
    // The two leaves of open doors are as solid as a wall, and so are shutters. Only the gap between them is a way through.
    if (p.k === 'gate' || PROP[p.k].sill) { const { shut, free } = doorway(p); for (const q of shut.filter(inner)) { open[at(q)] = see[at(q)] = 0; cut.add(at(q)); } for (const q of free.filter(inner)) { open[at(q)] = see[at(q)] = 1; cut.add(at(q)); } continue; }
    const cells = footprint(p).filter(inner).map(at);
    // A box to climb leads up when it stands on low ground right beside something higher. Anywhere else it is just in the way.
    if (PROP[p.k].climb) {
      const above = (i: number) => d.cells[i] === HIGH || sill.has(i) || (up && d.upper![i] === FLOOR), top = z ? [] : cells.filter((i) => d.cells[i] === FLOOR && open[i] && !(up && d.upper![i] !== WALL)), leads = top.some((i) => [1, -1, w, -w].some((o) => above(i + o)));
      for (const i of cells) if (leads && top.includes(i)) { climb[i] = 1; if (up && [1, -1, w, -w].some((o) => d.upper![i + o] === FLOOR)) { lift[i] = 1; open[2 * n + i] = 1; } } else open[i] = 0; continue;
    }
    if (p.k === 'door') doors.push({ p, z: z / n, cells });
    for (const i of cells) if (PROP[p.k].cuts) { open[i] = +walk; see[i] = +sight!; cut.add(i); } else { open[i] &= +walk; see[i] &= +sight!; }
  }
  return hidden({ ...d, w, h, open }, { see, link, lift, deck, floors, ...heights(d.cells, w, h, open, cut, up, climb, drops, sill), climb: climb.includes(1) || drops.size || sill.size ? climb : null, doors });
}
/** Adds what is worked out from the rest, so that it is never copied or saved along with it. */
function hidden(d: object, more: Pick<Arena, 'see' | 'link' | 'lift' | 'deck' | 'floors' | 'rise' | 'block' | 'climb' | 'doors'>): Arena { for (const [k, value] of Object.entries(more)) Object.defineProperty(d, k, { value }); return d as Arena; }

/** How high every cell of the ground lies, and where its edges are too steep to walk across. */
function heights(cells: string, w: number, h: number, open: Uint8Array, cut: Set<number>, up: boolean, climb: Uint8Array, drops: Set<number>, sill: Set<number>): { rise: Float32Array | null; block: Uint8Array | null } {
  if (!up && !sill.size && !/[5-9]/.test(cells)) return { rise: null, block: null };
  const n = w * h, rise = new Float32Array(n), block = new Uint8Array(open.length), slope = (i: number) => (cells[i] >= '6' ? +cells[i] - 6 : -1), half = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (cells[i] === HIGH) rise[i] = 1; else if (climb[i]) rise[i] = 0.5; const s = slope(i); if (s < 0) continue;
    const o = RISE[s][1] * w + RISE[s][0]; let below = 0, above = 0; while (cells[i - o * (below + 1)] === cells[i]) below++; while (cells[i + o * (above + 1)] === cells[i]) above++;
    half[i] = 0.5 / (below + above + 1); rise[i] = (below + 0.5) * half[i] * 2;
  }
  // A doorway or window is as high as the floor it opens onto.
  for (const i of cut) if (i < n && '03'.includes(cells[i])) rise[i] = Math.max(...[1, -1, w, -w].map((o) => ('03'.includes(cells[i + o] ?? '0') ? 0 : rise[i + o])));
  // The sill of an open window is level with high ground beside it. Between two low sides it is only as high as a box, so players get over it without one.
  for (const i of sill) if (rise[i] < 0.5) { rise[i] = 0.5; climb[i] = 1; }
  /** The height at one side of a cell. Along a ramp, one end is higher than the other. */
  const side = (i: number, dx: number, dy: number) => { const s = slope(i); return s < 0 ? rise[i] : rise[i] + half[i] * (dx * RISE[s][0] + dy * RISE[s][1]); };
  const steep = (i: number, dx: number, dy: number) => Math.abs(side(i, dx, dy) - side(i + dy * w + dx, -dx, -dy)) > 0.3;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; N8.forEach(([dx, dy], k) => { if (dx && dy ? steep(i, dx, 0) || steep(i, 0, dy) || steep(i + dx, 0, dy) || steep(i + dy * w, dx, 0) : steep(i, dx, dy) && !((climb[i] || climb[i + dy * w + dx]) && Math.abs(rise[i] - rise[i + dy * w + dx]) < 0.6)) block[i] |= 1 << k; }); }
  // Where players jump down, the edge is open one way: from high ground straight onto the low ground beside it.
  for (const i of drops) for (let k = 0; k < 4; k++) { const [dx, dy] = N8[k], j = i + dy * w + dx, [top, foot, way] = cells[i] === HIGH ? [i, j, k] : [j, i, k ^ 1]; if (cells[top] === HIGH && open[top] && open[foot] && rise[foot] < 0.3) block[top] &= ~(1 << way); }
  // From a window players also jump down to whatever is lower.
  for (const i of sill) for (let k = 0; k < 4; k++) { const [dx, dy] = N8[k], j = i + dy * w + dx; if (open[i] && open[j] && rise[j] < rise[i]) block[i] &= ~(1 << k); }
  return { rise, block };
}
/** A jump between two cells next to each other: 1 up onto a box or from there onto high ground, -1 back down or over an edge, and 0 for an ordinary step. */
export const jump = (a: Arena, from: number, to: number) => { const { climb, rise } = a; if (!climb || !rise) return 0; const d = rise[to] - rise[from]; return d > 0.3 ? 1 : d < -0.3 ? -1 : 0; };
/** What a jump costs on the way, in cells walked. */
const effort = (a: Arena, from: number, to: number) => { const j = jump(a, from, to); return j > 0 ? 1.8 : j ? 0.5 : 0; };
/** The opposite of each of the eight neighbours. */
const BACK = [1, 0, 3, 2, 7, 6, 5, 4];
/** Which of the eight neighbours a step goes to. */
const way = (dx: number, dy: number) => (dx && dy ? 4 + (dx < 0 ? 2 : 0) + (dy < 0 ? 1 : 0) : dx ? (dx > 0 ? 0 : 1) : dy > 0 ? 2 : 3);
/** Whether an edge between two neighbouring cells is too steep to walk across. */
export const ledge = (a: Arena, c: number, dx: number, dy: number) => !!a.block && (dx !== 0 || dy !== 0) && ((a.block[c] >> way(dx, dy)) & 1) === 1;
/** A map of its own for one match, whose doors can be opened. */
export const withDoors = (a: Arena): Arena => { const { see, link, lift, deck, floors, rise, block, climb, doors } = a; return doors.length ? hidden({ ...a }, { see: see.slice(), link, lift, deck, floors, rise, block, climb, doors }) : a; };
export const setDoor = (a: Arena, i: number, open: boolean) => { for (const c of a.doors[i].cells) a.see[c] = +open; };

function arena(base: Omit<ArenaDef, 'cells'> & { cover: Rect[] }, carve: Rect[]): Arena {
  const cells = new Uint8Array(MW * MH), { cover, ...rest } = base;
  const fill = ([x, y, w, h]: Rect, v: number) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i > 0 && j > 0 && i < MW - 1 && j < MH - 1) cells[j * MW + i] = v;
  };
  carve.forEach((r) => fill(r, 1)); cover.forEach((r) => fill(r, 2));
  return build({ ...rest, cells: cells.join('') });
}

const N8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [1, -1, 1.42], [-1, 1, 1.42], [-1, -1, 1.42]];
const snaps = new Map<string, Pt>(), fields = new Map<string, Float32Array>();
/** The next cell along the way for each distance field, filled in as it is needed. */
const steps = new WeakMap<Float32Array, Int16Array>();
let lastArena: Arena | null = null, byCell: (Float32Array | undefined)[] = [];
export const ARENAS: Arena[] = [
  arena({
    id: 'saltmarket', name: 'Saltmarket', about: 'A long open street, a covered bazaar and a courtyard between them.', theme: 'desert',
    cover: [[30, 33, 2, 2], [45, 35, 3, 1], [24, 32, 2, 2], [9, 30, 2, 2], [13, 34, 2, 1], [23, 8, 2, 2], [27, 10, 2, 1], [40, 4, 3, 2], [34, 20, 3, 3], [48, 7, 2, 1]],
    sites: { A: [5, 27, 8, 7], B: [20, 5, 8, 7] }, atk: p(57, 20), def: p(8, 14),
    lanes: { A: [p(56, 30), p(40, 34), p(20, 34)], M: [p(46, 22), p(38, 24), p(32, 24)], B: [p(56, 8), p(44, 6), p(33, 5)] },
    holds: { A: [p(8, 30), p(14, 26), p(5, 35), p(9, 22)], M: [p(30, 15), p(20, 22), p(24, 21)], B: [p(19, 13), p(28, 13), p(20, 4), p(16, 9)] },
    labels: [['Salt Road', 38, 36.4], ['Bazaar', 46, 3.9], ['Courtyard', 31.5, 26.2], ['Customs', 9, 11.5]],
  }, [[52, 16, 10, 9], [54, 24, 5, 10], [14, 32, 46, 5], [3, 25, 14, 12], [54, 3, 5, 14], [26, 3, 32, 5], [18, 3, 13, 12], [40, 20, 13, 4], [28, 17, 13, 10], [27, 14, 4, 4], [30, 26, 4, 7], [16, 20, 13, 4], [13, 16, 5, 6], [3, 10, 12, 10], [6, 19, 5, 7], [14, 8, 5, 4]]),
  arena({
    id: 'coldstack', name: 'Coldstack', about: 'Two sites back to back. Counter-Terrorists rotate fast, so smokes and timing decide it.', theme: 'plant',
    cover: [[37, 10, 3, 3], [33, 12, 1, 2], [41, 7, 2, 1], [38, 27, 3, 3], [34, 30, 2, 2], [42, 32, 2, 1], [16, 18, 2, 2], [18, 5, 2, 1], [18, 34, 2, 2], [26, 17, 2, 2]],
    sites: { A: [34, 8, 8, 7], B: [36, 25, 8, 7] }, atk: p(6, 20), def: p(57, 19),
    lanes: { A: [p(6, 6), p(20, 4), p(29, 6)], M: [p(14, 20), p(23, 20), p(27, 14)], B: [p(6, 30), p(16, 33), p(30, 34)] },
    holds: { A: [p(40, 12), p(39, 17), p(31, 3), p(47, 14)], M: [p(39, 25), p(39, 17), p(38, 21)], B: [p(37, 26), p(45, 33), p(41, 30), p(45, 28)] },
    labels: [['Gantry', 14, 3.9], ['Pump Hall', 18, 21.4], ['Drain', 11, 36.4], ['Control', 56.5, 14.5]],
  }, [[2, 14, 9, 12], [4, 3, 5, 12], [8, 3, 24, 5], [30, 6, 15, 12], [10, 17, 16, 5], [24, 12, 7, 15], [28, 23, 6, 4], [4, 25, 5, 11], [4, 32, 29, 5], [32, 22, 15, 13], [36, 17, 4, 6], [51, 13, 11, 13], [44, 12, 8, 4], [46, 23, 6, 4]]),
  arena({
    id: 'oldquarter', name: 'Old Quarter', about: 'A costly narrow street, or a slower way round through houses and gardens.', theme: 'village',
    cover: [[14, 31, 3, 2], [20, 34, 2, 2], [44, 8, 3, 2], [39, 9, 1, 2], [42, 24, 1, 2], [32, 33, 2, 1], [55, 18, 2, 2], [25, 7, 2, 2], [9, 19, 1, 2]],
    sites: { A: [8, 28, 8, 7], B: [40, 5, 8, 7] }, atk: p(56, 33), def: p(9, 9),
    lanes: { A: [p(46, 33), p(36, 32), p(27, 33)], M: [p(41, 28), p(40, 21), p(29, 21)], B: [p(57, 26), p(57, 14), p(53, 8)] },
    holds: { A: [p(13, 30), p(19, 31), p(12, 29), p(9, 22)], M: [p(27, 20), p(30, 20), p(24, 24)], B: [p(37, 8), p(38, 8), p(40, 4), p(40, 7)] },
    labels: [['Main Street', 38, 36.2], ['Gardens', 56.5, 11.5], ['Houses', 31, 19], ['Chapel', 10, 5.5]],
  }, [[50, 29, 11, 9], [24, 31, 27, 4], [5, 26, 20, 11], [36, 3, 15, 11], [54, 8, 5, 22], [50, 6, 9, 4], [40, 13, 4, 19], [24, 20, 17, 3], [20, 20, 5, 7], [4, 4, 12, 12], [7, 15, 4, 12], [15, 6, 22, 4], [15, 12, 5, 11]]),
  ...[dust2, inferno, nuke, mirage].map(d => build(d as ArenaDef)),
];
export const ARENA = new Map(ARENAS.map((a) => [a.id, a]));
/** Maps that can be trained on, but are not played in matches. */
export const TRAINING = new Set<string>();
/** The maps matches are played on. Each team bans one, so there are never fewer than three. */
export const pool = (): Arena[] => { const l = ARENAS.filter((a) => !TRAINING.has(a.id)); return l.length > 2 ? l : ARENAS.filter((a) => !a.custom); };
/** Replaces the player-made maps. */
export function setCustom(defs: ArenaDef[]) {
  const kept = ARENAS.filter((a) => !a.custom);
  ARENAS.length = 0; ARENAS.push(...kept, ...defs.map((d) => build({ ...d, custom: true })));
  ARENA.clear(); for (const a of ARENAS) ARENA.set(a.id, a);
  fields.clear(); snaps.clear();
}

const at = (a: Arena, x: number, y: number, z = 0) => x >= 0 && y >= 0 && x < a.w && y < a.h && z < a.floors ? z * a.w * a.h + Math.floor(y) * a.w + Math.floor(x) : -1;
export const isOpen = (a: Arena, x: number, y: number, z = 0) => a.open[at(a, x, y, z)] === 1;
/** Whether light gets through a place: over low cover and through windows, but not through closed doors. */
export const isLit = (a: Arena, x: number, y: number, z = 0) => a.see[at(a, x, y, z)] === 1;
/** Whether a place is on stairs between the floors. */
export const onStairs = (a: Arena, q: Pt) => a.floors > 1 && joins(a, cell(a, q)).length > 0;
/** Whether someone can go straight to another floor from here. */
export const joined = (a: Arena, q: Pt, z: number) => { const c = at(a, q.x, q.y), from = q.z ?? 0; return a.floors > 1 && from !== z && (from + z === 1 ? a.link[c] : from + z === 2 ? a.lift[c] : 0) > 0; };
/** The same cell on the floors it leads to. */
export function joins(a: Arena, c: number): number[] {
  if (a.floors < 2) return NONE;
  const n = a.w * a.h, k = c % n;
  if (!a.link[k] && !a.lift[k]) return NONE;
  // A basement corridor can pass directly under a flight up to the catwalk.
  if (c >= 2 * n) return a.lift[k] ? [k] : NONE;
  if (c >= n) return a.link[k] ? [k] : NONE;
  return [...(a.link[k] ? [k + n] : []), ...(a.lift[k] ? [k + 2 * n] : [])];
}
const NONE: number[] = [];
export const siteFloor = (a: ArenaDef, s: Site) => +!!a.low?.includes(s);
export const inSite = (a: Arena, s: Site, q: Pt) => { const [x, y, w, h] = a.sites[s]; return q.x >= x && q.y >= y && q.x < x + w && q.y < y + h && ((q.z ?? 0) === siteFloor(a, s) || joined(a, q, siteFloor(a, s))); };
/** Distance across the map, whichever floor. */
export const flat = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
/** Distance between two places. A floor in between counts as six cells, so nothing on the other floor is ever within reach. */
export const dist = (a: Pt, b: Pt) => { const d = Math.hypot(a.x - b.x, a.y - b.y); return (a.z ?? 0) === (b.z ?? 0) ? d : d + 6; };
/** The centre of a cell. Only maps with two floors say which one. */
const centre = (a: Arena, i: number): Pt => { const n = a.w * a.h, k = i % n, q: Pt = { x: (k % a.w) + 0.5, y: Math.floor(k / a.w) + 0.5 }; if (a.floors > 1) q.z = Math.floor(i / n); return q; };

/** Centre of the nearest walkable cell on the same floor. */
export function snap(a: Arena, q: Pt): Pt {
  const z = a.floors > 1 ? q.z ?? 0 : 0, i = at(a, q.x, q.y, z);
  if (a.open[i]) return centre(a, i);
  const key = `${a.id}:${Math.round(q.x * 2)}:${Math.round(q.y * 2)}:${z}`, known = snaps.get(key);
  if (known) return { ...known };
  let best: Pt = a.atk, bd = Infinity;
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
    const c = z * a.w * a.h + y * a.w + x; if (!a.open[c]) continue;
    const d = (x + 0.5 - q.x) ** 2 + (y + 0.5 - q.y) ** 2;
    if (d < bd) { bd = d; best = centre(a, c); }
  }
  snaps.set(key, best);
  return { ...best };
}
export const siteCentre = (a: Arena, s: Site): Pt => { const [x, y, w, h] = a.sites[s]; return snap(a, { x: x + w / 2, y: y + h / 2, z: siteFloor(a, s) }); };

/** Whether one place can be seen from another. Between floors that takes stairs on the way, with a view on both sides of them. */
export function clear(a: Arena, from: Pt, to: Pt): boolean {
  if (a.rise) return over(a, a.rise, from, to);
  const n = Math.ceil(flat(from, to) * 3), { w, h, open, see, link } = a, N = w * h, z0 = a.floors > 1 && from.z ? N : 0, z1 = a.floors > 1 && to.z ? N : 0;
  // Whoever stands in a doorway sees out of it, so an end only blocks when it is inside something solid.
  const c0 = Math.floor(from.y) * w + Math.floor(from.x), c1 = Math.floor(to.y) * w + Math.floor(to.x), same = z0 === z1;
  let here = true, there = same || !!link[c0];
  for (let i = 1; i < n; i++) {
    const x = from.x + ((to.x - from.x) * i) / n, y = from.y + ((to.y - from.y) * i) / n; if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const c = Math.floor(y) * w + Math.floor(x); const end = (c === c0 && open[z0 + c]) || (c === c1 && open[z1 + c]);
    if (same) { if (!see[z0 + c] && !end) return false; continue; }
    if (end) continue;
    if (here && !see[z0 + c]) here = false;
    if (here && link[c]) there = true; else if (there && !see[z1 + c]) there = false;
    if (!here && !there) return false;
  }
  return there || (here && !!link[c1]);
}
/** How far above the ground eyes and guns are, where high ground lies at 1. */
const EYE = 0.62;
/** The ceiling of a way underneath high ground. */
const CEILING = 0.8;
/** The same on a map with high ground. The line runs from eye to eye, so an edge hides whoever stands close below it, and ways underneath high ground can be seen through. */
function over(a: Arena, rise: Float32Array, from: Pt, to: Pt): boolean {
  const n = Math.ceil(flat(from, to) * 3), { w, h, open, see, link, deck } = a, N = w * h, two = a.floors > 1, z0 = two ? from.z ?? 0 : 0, z1 = two ? to.z ?? 0 : 0, low0 = z0 === 1, low1 = z1 === 1, air = a.floors > 2 ? 2 * N : 0;
  const c0 = Math.floor(from.y) * w + Math.floor(from.x), c1 = Math.floor(to.y) * w + Math.floor(to.x), h0 = z0 ? z0 - 1 : rise[c0], h1 = z1 ? z1 - 1 : rise[c1];
  let top = !low0 || !!link[c0], sub = two && (low0 || !!link[c0]), was = h0 + EYE >= 1, last = c0;
  for (let i = 1; i < n; i++) {
    const t = i / n, x = from.x + (to.x - from.x) * t, y = from.y + (to.y - from.y) * t; if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const c = Math.floor(y) * w + Math.floor(x), eye = h0 + (h1 - h0) * t + EYE, end = c === c0 || c === c1;
    // Above the edge of high ground the line runs through the air, and it cannot pass through the upper floor on its way there.
    const high = eye >= 1; if (top && ((!see[c + (high ? air : 0)] && !(end && (open[c] || (air && open[air + c])))) || rise[c] > eye || (high !== was && (deck[c] || deck[last])))) top = false; was = high; last = c;
    if (sub && ((!see[N + c] && !(end && open[N + c])) || (eye > CEILING && link[c] !== 2))) sub = false;
    if (link[c] === 2) top = sub = top || sub; else if (link[c] && low0 !== low1) { if (low0) top ||= sub; else sub ||= top; }
    if (!top && !sub) return false;
  }
  if (h1 + EYE >= 1 !== was && (deck[c1] || deck[last])) top = false;
  return link[c1] ? top || sub : low1 ? sub : top;
}
/** How far someone sees in one direction. */
export function sight(a: Arena, q: Pt, dx: number, dy: number, far: number, step: number, near = 0): number {
  const z = q.z ?? 0; let d = 0; if (!a.rise) { while (d < far && (d < near || isLit(a, q.x + dx * d, q.y + dy * d, z))) d += step; return d; }
  const c0 = at(a, q.x, q.y), h0 = z ? z - 1 : a.rise[c0] ?? 0, N = a.w * a.h, high = h0 > 0.9, air = high && a.floors > 2 ? 2 * N : 0; let top = z !== 1 || a.link[c0] > 0, sub = a.floors > 1 && (z === 1 || a.link[c0] > 0), out = false, steepest = -Infinity, low = -Infinity, roof = Infinity, last = 0;
  for (; d < far && (top || sub || out); d += step) {
    const c = at(a, q.x + dx * d, q.y + dy * d); if (c < 0) break; if (d < near) { last = d; continue; }
    if (sub && !a.see[N + c]) sub = false; if (top && !a.see[air + c]) top = false; if (out && !a.see[c]) out = false; const r = high && a.deck[c] ? 1 : a.rise[c], up = (r - h0) / d, edge = (r - h0 - EYE) / d;
    // Out of a passage the ground is in view again, as far up as its ceiling allows.
    if (a.link[c] === 2) { if (sub) { out = true; low = -Infinity; } else if (top && up >= steepest) sub = h0 < 0.5; } else if (sub) roof = Math.min(roof, (CEILING - h0 - EYE) / d);
    if (sub || (top && up >= steepest) || (out && up >= low && up <= roof)) last = d;
    if (top) steepest = Math.max(steepest, edge); if (out) low = Math.max(low, edge);
  }
  return Math.min(far, last + step);
}
/** Whether someone can walk straight there without leaving the floor. */
export function free(a: Arena, from: Pt, to: Pt): boolean {
  const n = Math.ceil(flat(from, to) * 3);
  for (let i = 1; i < n; i++) if (!isOpen(a, from.x + ((to.x - from.x) * i) / n, from.y + ((to.y - from.y) * i) / n, from.z)) return false;
  if (a.block && !from.z) for (let i = 1, x = Math.floor(from.x), y = Math.floor(from.y); i <= n; i++) { const X = Math.floor(from.x + ((to.x - from.x) * i) / n), Y = Math.floor(from.y + ((to.y - from.y) * i) / n); if (ledge(a, y * a.w + x, X - x, Y - y)) return false; x = X; y = Y; }
  return true;
}

/** Move a body toward a spot: it slides along walls and never overlaps them. */
export function slide(a: Arena, from: Pt, x: number, y: number, r = 0.3): Pt {
  const z = from.z ?? 0;
  const steep = a.block && !z, X = Math.floor(from.x), Y = Math.floor(from.y), on = (x: number, y: number) => isOpen(a, x, y, z) && !(steep && ledge(a, Y * a.w + X, Math.floor(x) - X, Math.floor(y) - Y));
  if (!on(x, y)) { if (on(x, from.y)) y = from.y; else if (on(from.x, y)) x = from.x; else return snap(a, from); }
  const cx = Math.floor(x), cy = Math.floor(y), shut = (i: number, j: number) => !isOpen(a, cx + i, cy + j, z) || !!(steep && ledge(a, cy * a.w + cx, i, j));
  if (shut(-1, 0)) x = Math.max(x, cx + r); if (shut(1, 0)) x = Math.min(x, cx + 1 - r);
  if (shut(0, -1)) y = Math.max(y, cy + r); if (shut(0, 1)) y = Math.min(y, cy + 1 - r);
  for (const i of [0, 1]) for (const j of [0, 1]) if (shut(i * 2 - 1, j * 2 - 1)) {
    const dx = x - cx - i, dy = y - cy - j, d = Math.hypot(dx, dy);
    if (d < r && d > 0) { x = cx + i + (dx / d) * r; y = cy + j + (dy / d) * r; }
  }
  return { x, y };
}

// Distance fields are shared by everyone walking to the same cell, so pathing is a cheap lookup.
const cell = (a: Arena, q: Pt) => (a.floors > 1 && q.z ? q.z * a.w * a.h : 0) + Math.floor(q.y) * a.w + Math.floor(q.x);
export function field(a: Arena, to: Pt): Float32Array {
  const start = cell(a, to), W = a.w;
  if (a !== lastArena || !fields.size) { lastArena = a; byCell = []; }
  let f = byCell[start];
  if (f) return f;
  const key = `${a.id}:${start}`;
  f = fields.get(key);
  if (f) return (byCell[start] = f);
  f = new Float32Array(a.open.length).fill(Infinity);
  f[start] = 0;
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    for (let k = 0; k < 8; k++) {
      const [dx, dy, step] = N8[k], n = c + dy * W + dx, cost = a.climb ? step + effort(a, n, c) : step;
      if (a.block && (a.climb ? a.block[n] >> BACK[k] : a.block[c] >> k) & 1) continue; // an edge can be open one way only
      if (!a.open[n] || (dx && dy && (!a.open[c + dx] || !a.open[c + dy * W]))) continue;
      if (f[c] + cost < f[n] - 0.001) { f[n] = f[c] + cost; queue.push(n); }
    }
    if (a.floors > 1) for (const o of joins(a, c)) if (f[c] + 0.5 < f[o] - 0.001) { f[o] = f[c] + 0.5; queue.push(o); }
  }
  if (fields.size > 3000) { fields.clear(); byCell = []; }
  fields.set(key, f); byCell[start] = f;
  return f;
}
export const walkDist = (a: Arena, from: Pt, to: Pt) => field(a, to)[cell(a, from)];
/** The neighbour one step closer, or the same cell when there is none. */
function closer(a: Arena, f: Float32Array, c: number): number {
  let n = c;
  // With boxes to climb the nearest neighbour can be the harder way, so the jump counts too.
  if (a.climb) { let best = Infinity; for (let i = 0; i < 8; i++) { const [dx, dy, step] = N8[i], k = c + dy * a.w + dx; if (!a.open[k] || (a.block && (a.block[c] >> i) & 1) || (dx && dy && (!a.open[c + dx] || !a.open[c + dy * a.w])) || f[k] >= f[c]) continue; const v = f[k] + step + effort(a, c, k); if (v < best - 0.001) { best = v; n = k; } } }
  else for (let i = 0; i < 8; i++) { const [dx, dy] = N8[i], k = c + dy * a.w + dx; if (a.open[k] && !(a.block && (a.block[c] >> i) & 1) && !(dx && dy && (!a.open[c + dx] || !a.open[c + dy * a.w])) && f[k] < f[n]) n = k; }
  if (a.floors > 1) for (const o of joins(a, c)) if (f[o] < f[n]) n = o;
  return n;
}

/** The furthest point along the shortest path that is still in a straight clear line. On stairs it can be on the other floor. */
export function heading(a: Arena, from: Pt, to: Pt, look = 7): Pt {
  const f = field(a, to), N = a.w * a.h;
  let c = cell(a, from), best: Pt = to, start = from;
  if (f[c] < 1.5) return to;
  let after = steps.get(f);
  if (!after) steps.set(f, (after = new Int16Array(a.open.length).fill(-1)));
  for (let i = 0; i < look; i++) {
    let n = after[c];
    if (n < 0) after[c] = n = closer(a, f, c);
    if (n === c) break;
    const q = centre(a, n);
    if (n % N === c % N) { if (i) break; start = { x: from.x, y: from.y, z: q.z }; best = q; c = n; continue; } // changes floor right here
    if (i > 0 && !free(a, start, q)) break;
    best = q; c = n;
  }
  return best;
}

/** Cells along the shortest path. */
export function trace(a: Arena, from: Pt, to: Pt): Pt[] {
  const f = field(a, to), out: Pt[] = [];
  let c = cell(a, from);
  if (!Number.isFinite(f[c])) return out;
  while (f[c] > 0) { const n = closer(a, f, c); if (n === c) break; out.push(centre(a, n)); c = n; }
  return out;
}

/** What still stops a map from being playable. Empty means ready. */
export function problems(d: ArenaDef): string[] {
  const a = build(d), out: string[] = [], [ax, ay, aw, ah] = d.sites.A, [bx, by, bw, bh] = d.sites.B;
  if (!isOpen(a, d.atk.x, d.atk.y, d.atk.z)) out.push('Put the T spawn on open floor.');
  if (!isOpen(a, d.def.x, d.def.y, d.def.z)) out.push('Put the CT spawn on open floor.');
  if (out.length) return out;
  if (siteFloor(a, 'A') === siteFloor(a, 'B') && ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah) out.push('Sites A and B overlap.');
  fields.clear(); snaps.clear();
  for (const s of ['A', 'B'] as const) {
    const [x, y, w, h] = d.sites[s], z = siteFloor(a, s);
    let n = 0; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) n += +isOpen(a, i, j, z);
    if (n < 12) { out.push(`Site ${s} needs more open floor.`); continue; }
    const c = siteCentre(a, s), walk = walkDist(a, snap(a, d.atk), c);
    if (!Number.isFinite(walk)) out.push(`Terrorists cannot reach site ${s}.`); else if (walk < 14) out.push(`Site ${s} is too close to the T spawn.`);
    if (!Number.isFinite(walkDist(a, snap(a, d.def), c))) out.push(`Counter-Terrorists cannot reach site ${s}.`);
  }
  if (a.floors > 1) {
    const f = field(a, snap(a, d.atk)), N = a.w * a.h, reached = (z: number) => a.open.subarray(z * N, (z + 1) * N).some((v, i) => v && Number.isFinite(f[z * N + i]));
    if (d.under?.includes(FLOOR) && !reached(1)) out.push('Nobody can get to the floor below. Add stairs where it should begin.'); if (a.floors > 2 && !reached(2)) out.push('Nobody can get to the upper floor. Add stairs up, a ramp that ends at it, or a climbing box right next to it.');
  }
  if (a.rise) { const f = field(a, snap(a, d.atk)); if (d.cells.includes(HIGH) && ![...d.cells].some((v, i) => v === HIGH && Number.isFinite(f[i]))) out.push('Nobody can get up to the high ground. Add a ramp, or a climbing box right next to it.'); }
  fields.clear(); snaps.clear();
  return out;
}

/** Works out attack routes and defensive positions, for the ready-made plans. */
export function autoLayout(d: ArenaDef): ArenaDef {
  fields.clear(); snaps.clear();
  const a = build(d), atk = snap(a, d.atk), def = snap(a, d.def), lanes = {} as Record<Lane, Pt[]>, holds = {} as Record<Lane, Pt[]>;
  const aim: Record<Lane, Pt> = { A: siteCentre(a, 'A'), B: siteCentre(a, 'B'), M: def };
  for (const l of ['A', 'B', 'M'] as const) {
    const path = trace(a, atk, aim[l]), stop = l === 'M' ? path.length * 0.5 : path.findLastIndex((q) => walkDist(a, q, aim[l]) >= 9);
    const end = Math.max(1, Math.floor(stop)), at = (k: number) => path[Math.min(path.length - 1, Math.floor(end * k))] ?? atk;
    lanes[l] = [at(0.4), at(0.75), at(1)];
    const mid = l === 'M' ? path[Math.floor(path.length * 0.68)] ?? def : aim[l], gate = lanes[l][2], found: Pt[] = [];
    const spots: { q: Pt; v: number }[] = [];
    for (let z = 0; z < a.floors; z++) for (let y = 1; y < a.h - 1; y++) for (let x = 1; x < a.w - 1; x++) {
      const c = z * a.w * a.h + y * a.w + x; if (!a.open[c]) continue;
      const q = centre(a, c), w = walkDist(a, q, mid);
      if (w > 12) continue;
      const wall = [1, -1, a.w, -a.w].filter((o) => !a.open[c + o]).length;
      spots.push({ q, v: Math.min(16, walkDist(a, q, gate)) * 0.5 - w * 0.35 + Math.min(2, wall) * 1.4 + (clear(a, q, gate) ? 3 : 0) });
    }
    spots.sort((m, n) => n.v - m.v);
    for (const gap of [5, 3, 1]) for (const s of spots) if (found.length < (l === 'M' ? 3 : 4) && found.every((q) => dist(q, s.q) >= gap)) found.push(s.q);
    // Someone watches a site from the upper floor, where there is one with a view of it.
    if (a.floors > 2 && l !== 'M' && found.length) { let best = Infinity; const N = a.w * a.h; for (let i = 0; i < N; i++) if (a.deck[i] && a.open[2 * N + i]) { const q = centre(a, 2 * N + i), v = Math.abs(flat(q, mid) - 4); if (v < best && Number.isFinite(walkDist(a, def, q)) && clear(a, q, mid)) { best = v; found[1] = q; } } }
    holds[l] = found.length ? found : [mid];
  }
  return { ...d, lanes, holds };
}

/** Gives a map its routes and holding spots. Those chosen by hand stay for as long as they still fit the map. */
/** A box to climb, moved to stand right against what it leads up to instead of on top of that edge, with its arrow pointing there. It only shrinks where there is no room. Anything else stays as it is. */
export function tuck(d: { cells: string; w?: number; upper?: string; props?: Prop[] }, p: Prop): Prop {
  if (!PROP[p.k].climb || p.a % 90 || p.z) return p;
  const w = d.w ?? MW, f = footprint(p), X = f.map((c) => c[0]), Y = f.map((c) => c[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), side = p.a % 180 !== 0, M = 0.17; // half as wide as the ledge is drawn
  if (f.some(([x, y]) => d.cells[y * w + x] !== FLOOR)) return p;
  const sill = sills(d), high = ([x, y]: number[]) => d.cells[y * w + x] === HIGH || sill.has(y * w + x) || d.upper?.[y * w + x] === FLOOR, wall = ([x, y]: number[]) => d.cells[y * w + x] === WALL || d.cells[y * w + x] === SLANT;
  const next = [X.map((x) => [x, y0 - 1]), Y.map((y) => [x1 + 1, y]), X.map((x) => [x, y1 + 1]), Y.map((y) => [x0 - 1, y])], up = next.map((l) => l.some(high)), stop = next.map((l, i) => up[i] || l.some(wall));
  if (!up.includes(true)) return p;
  const room = (lo: number, hi: number, a: number, b: number) => (hi + 1 - (stop[b] ? M : 0) - lo - (stop[a] ? M : 0)) / 2, hw = (side ? p.h : p.w) / 2, hh = (side ? p.w : p.h) / 2, k = Math.min(1, stop[1] && stop[3] ? room(x0, x1, 3, 1) / hw : 1, stop[0] && stop[2] ? room(y0, y1, 0, 2) / hh : 1);
  const at = (c: number, half: number, lo: number, hi: number, a: number, b: number) => { const from = lo + M + half, to = hi + 1 - M - half; if (up[a] !== up[b]) return up[a] ? from : to; if (stop[a]) c = Math.max(c, from); return stop[b] ? Math.min(c, to) : c; };
  const turn = ((p.a / 90) % 4 + 4) % 4, square = Math.abs(p.w - p.h) < 0.01;
  return { ...p, x: at(p.x, hw * k, x0, x1, 3, 1), y: at(p.y, hh * k, y0, y1, 0, 2), w: p.w * k, h: p.h * k, a: up[turn] || !square ? p.a : up.indexOf(true) * 90 };
}

/** How many cells of an object lie on an edge where high ground drops to low ground right, left, below and above it. Give `open` to leave out cells where something stands in the way. */
export function edges(cells: string, w: number, p: Prop, open?: Uint8Array): number[] {
  const n = [0, 0, 0, 0];
  for (const [x, y] of footprint(p)) for (let k = 0; k < 4; k++) { const i = y * w + x, j = i + N8[k][1] * w + N8[k][0], [top, foot, way] = cells[i] === HIGH ? [i, j, k] : [j, i, k ^ 1]; if (cells[top] === HIGH && (cells[foot] === FLOOR || cells[foot] === STAIRS) && (!open || (open[top] && open[foot]))) n[way]++; }
  return n;
}

export function layout(d: ArenaDef): ArenaDef {
  if (d.tuned) {
    const a = build(d), near = (q: Pt, s: Site) => walkDist(a, snap(a, q), siteCentre(a, s)) < 26, on = (q: Pt) => isOpen(a, q.x, q.y, q.z); fields.clear(); snaps.clear();
    const fits = [...Object.values(d.lanes), ...Object.values(d.holds)].flat().every((q) => on(q) && Number.isFinite(walkDist(a, q, snap(a, d.atk)))) && d.holds.A.every((q) => near(q, 'A')) && d.holds.B.every((q) => near(q, 'B')) && d.lanes.A[0] && walkDist(a, d.lanes.A[0], snap(a, d.atk)) < 40;
    fields.clear(); snaps.clear(); if (fits) return d;
  }
  const { tuned: _, ...rest } = d; return autoLayout(rest);
}

export function isArenaDef(d: any): d is ArenaDef {
  const w = d?.w ?? MW, h = d?.h ?? MH, whole = (v: unknown, from: number, to: number) => Number.isInteger(v) && (v as number) >= from && (v as number) <= to;
  if (!whole(w, SIZE.minW, SIZE.maxW) || !whole(h, SIZE.minH, SIZE.maxH)) return false;
  const pt = (q: any) => Number.isFinite(q?.x) && Number.isFinite(q?.y) && q.x >= 0 && q.y >= 0 && q.x < w && q.y < h && [undefined, 0, 1, 2].includes(q.z);
  const rect = (r: any) => Array.isArray(r) && r.length === 4 && r.every((v) => whole(v, 0, w)) && r[0] + r[2] <= w && r[1] + r[3] <= h, grid = (v: any, of = /^[01234]+$/) => typeof v === 'string' && v.length === w * h && of.test(v), skin = (v: any) => v === undefined || grid(v, /^[.a-z]+$/);
  const prop = (p: any) => PROPS.includes(p?.k) && pt(p) && [p.w, p.h].every((v) => Number.isFinite(v) && v >= 0.2 && v <= SIZE.maxW) && Number.isFinite(p.a) && (p.c === undefined || whole(p.c, 0, 5));
  const lists = (o: any) => !!o && ['A', 'M', 'B'].every((l) => Array.isArray(o[l]) && o[l].length && o[l].every(pt));
  return !!d && typeof d.id === 'string' && typeof d.name === 'string' && typeof d.about === 'string' && THEMES.includes(d.theme) && grid(d.cells, /^[0-9]+$/) && (d.under === undefined || grid(d.under)) && (d.upper === undefined || grid(d.upper, /^[014]+$/)) && skin(d.mat) && skin(d.underMat) && skin(d.upMat)
    && (d.props === undefined || (Array.isArray(d.props) && d.props.length <= 400 && d.props.every(prop))) && (d.low === undefined || (Array.isArray(d.low) && d.low.every((s: unknown) => s === 'A' || s === 'B')))
    && rect(d.sites?.A) && rect(d.sites?.B) && pt(d.atk) && pt(d.def) && lists(d.lanes) && lists(d.holds) && Array.isArray(d.labels) && d.labels.length <= 80 && d.labels.every((l: any) => Array.isArray(l) && typeof l[0] === 'string' && l[0].length <= 40 && Number.isFinite(l[1]) && Number.isFinite(l[2]));
}
