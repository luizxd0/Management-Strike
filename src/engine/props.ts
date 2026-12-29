import { cos, hypot, sin } from './exact.ts';
// What a map is made of besides its layout: objects, and materials for floors and walls.
export type PropGroup = 'Floors' | 'Walls and doors' | 'Cover' | 'Vehicles' | 'Details';
export interface PropInfo {
  name: string; group: PropGroup; w: number; h: number;
  /** Can be stretched to any size. */ free?: boolean;
  /** Whether people can walk across it and see across it. Left out for things that are only drawn. */ walk?: boolean; sight?: boolean;
  /** Makes a way through a wall instead of standing in the way. */ cuts?: boolean; /** Players jump onto it to reach high ground or a catwalk right next to it. */ climb?: boolean; /** Players jump down here from high ground, but nobody gets up. */ drop?: boolean; /** Its lower edge is raised, so players have to jump to get through. */ sill?: boolean;
  /** How many colours there are to pick from. */ colours?: number;
}
const thing = (group: PropGroup, walk?: boolean, sight?: boolean, cuts?: boolean) => (name: string, w: number, h: number, more: { free?: boolean; colours?: number } = {}): PropInfo => ({ name, group, w, h, ...more, ...(walk !== undefined && { walk, sight }), ...(cuts && { cuts }) });
/** Tall things hide whoever is behind them. Low ones have to be walked around, but everyone sees and shoots over them. */
const tall = thing('Cover', false, false), low = thing('Cover', false, true), detail = thing('Details'), free = { free: true }, painted = { free: true, colours: 6 };
export const PROP = {
  reactor: tall('Reactor vessel', 4, 4), hazard: detail('Hazard stripes', 4, 0.45, free),
  yellowdoor: thing('Walls and doors', true, false, true)('Yellow door (HE breakable)', 2, 1, free),
  door: thing('Walls and doors', true, false, true)('Closed door', 2, 1, painted), gate: thing('Walls and doors', true, true, true)('Open doors', 3, 1, painted), window: thing('Walls and doors', false, true, true)('Glass window', 2, 1, free), opening: { ...thing('Walls and doors', true, true, true)('Open window', 2, 1, painted), sill: true },
  panel: thing('Walls and doors', false, false)('Thin wall', 5, 0.6, free), railing: thing('Walls and doors', false, true)('Railing', 4, 0.4, free), pillar: thing('Walls and doors', false, false)('Pillar', 1, 1, free),
  crate: tall('Crate', 2, 2), bigcrate: tall('Big crate', 3, 3), stack: tall('Stacked crates', 2, 4), tarp: tall('Covered crates', 2, 2, painted), container: tall('Container', 3, 7, painted), rack: tall('Shelves', 4, 1, free), tank: tall('Tank', 3, 3, free), machine: tall('Machine', 3, 2, free), skip: tall('Skip', 4, 2, { colours: 6 }),
  smallcrate: low('Small crate', 1, 1), barrel: low('Barrel', 1, 1, { colours: 6 }), barrels: low('Barrels', 2, 2, { colours: 6 }), step: { ...low('Climbing box', 2, 2), climb: true }, drop: { ...thing('Floors')('Jump down', 3, 1, free), drop: true }, sandbags: low('Sandbags', 4, 1, free), block: low('Concrete block', 3, 1, free), table: low('Table', 3, 1.4, free), pipes: low('Pipes', 5, 1, free), tyres: low('Tyres', 1, 1), generator: low('Generator', 2, 1), boxes: low('Cardboard boxes', 2, 1), planter: low('Potted palm', 1, 1), fountain: low('Fountain', 3, 3),
  rail: detail('Railway track', 14, 2.5, free), boxcar: thing('Vehicles', false, false)('Freight car', 10, 2.4, { colours: 6 }), tanker: thing('Vehicles', false, false)('Tank car', 10, 2.4, { colours: 6 }),
  car: thing('Vehicles', false, true)('Car', 2.3, 4.6, { colours: 6 }), pickup: thing('Vehicles', false, true)('Pickup', 2.4, 5.4, { colours: 6 }), van: thing('Vehicles', false, false)('Van', 2.5, 5.4, { colours: 6 }), truck: thing('Vehicles', false, false)('Truck', 3, 7, { colours: 6 }), forklift: thing('Vehicles', false, true)('Forklift', 1.6, 3, { colours: 6 }),
  steps: detail('Steps', 3, 3, free), ramp: detail('Ramp', 3, 4, free), palm: detail('Palm', 2.4, 2.4), bush: detail('Dry bush', 1.6, 1.6), rubble: detail('Rubble', 2, 2), cracks: detail('Cracks', 3, 3), drain: detail('Drain', 1, 1), line: detail('Painted line', 6, 0.3, painted), canopy: detail('Canopy', 3, 2.4, painted), rug: detail('Rug', 3, 2, painted),
} satisfies Record<string, PropInfo> as Record<PropKind, PropInfo>;
/** The smallest and largest an object can be made. Open doors need room for two leaves and a way between them. */
export const limits = (k: PropKind): { w: [number, number]; h: [number, number] } => { const i = PROP[k]; return i.cuts ? { w: [k === 'gate' ? 3 : 1, 20], h: [1, 4] } : i.free ? { w: [Math.min(i.w, 0.5), 60], h: [Math.min(i.h, 0.5), 60] } : { w: [i.w * 0.5, i.w * 4], h: [i.h * 0.5, i.h * 4] }; };
/** Open doors: how many cells each leaf shuts off, and how many are left free between them. */
/** The same for the shutters of an open window. One of up to two cells is free all the way. */
export const leaves = (p: { w: number; k?: PropKind }) => { const sill = p.k && PROP[p.k].sill, w = Math.max(sill ? 1 : 3, Math.round(p.w)), leaf = sill ? (w < 3 ? 0 : Math.max(1, Math.floor(w / 4))) : Math.max(1, Math.floor(w / 3)); return { w, leaf, gap: w - leaf * 2 }; };
export type PropKind = 'reactor' | 'hazard' | 'yellowdoor' | 'door' | 'gate' | 'window' | 'opening' | 'panel' | 'railing' | 'pillar' | 'crate' | 'bigcrate' | 'stack' | 'tarp' | 'container' | 'rack' | 'tank' | 'machine' | 'skip' | 'smallcrate' | 'barrel' | 'barrels' | 'step' | 'drop' | 'sandbags' | 'block' | 'table' | 'pipes' | 'tyres' | 'generator' | 'boxes' | 'planter' | 'fountain'
  | 'rail' | 'boxcar' | 'tanker' | 'car' | 'pickup' | 'van' | 'truck' | 'forklift' | 'steps' | 'ramp' | 'palm' | 'bush' | 'rubble' | 'cracks' | 'drain' | 'line' | 'canopy' | 'rug';
export const isDoor = (p: Prop) => p.k === 'door' || p.k === 'yellowdoor';
export const PROPS = Object.keys(PROP) as PropKind[];
/** One object: its centre, its size before turning, how far it is turned in degrees, and its colour. `z` is 1 on the floor below. */
export interface Prop { k: PropKind; x: number; y: number; w: number; h: number; a: number; z?: number; c?: number }
/** Materials are one letter per cell. The same letter means one thing on a floor and another on a wall; a dot is the usual one for the look of the map. */
export const FLOORS: Record<string, string> = { '.': 'Standard', s: 'Stone slabs', c: 'Concrete', t: 'Tiles', w: 'Wood', m: 'Metal', a: 'Asphalt', d: 'Dirt', g: 'Grass' };
export const WALLS: Record<string, string> = { '.': 'Standard', b: 'Brick', p: 'Plaster', c: 'Concrete', t: 'Roof tiles', w: 'Wood', m: 'Metal' };

/** The cells an object takes up: those whose centre it covers. Even the thinnest one takes up a line of them, without gaps at any angle. */
export function footprint(p: Prop): [x: number, y: number][] {
  const t = (p.a * Math.PI) / 180, c = cos(t), s = sin(t), least = p.w < 1.5 && p.h < 1.5 ? 0.5 : 0.5 * (Math.abs(c) + Math.abs(s)), hw = Math.max(least, p.w / 2 - 0.15), hh = Math.max(least, p.h / 2 - 0.15), r = hypot(hw, hh) + 0.01, out: [number, number][] = [];
  for (let y = Math.floor(p.y - r); y <= p.y + r; y++) for (let x = Math.floor(p.x - r); x <= p.x + r; x++) {
    const dx = x + 0.5 - p.x, dy = y + 0.5 - p.y, u = dx * c + dy * s + 1e-6, v = dy * c - dx * s + 1e-6; if (u > -hw + 3e-6 && u <= hw + 3e-6 && v > -hh + 3e-6 && v <= hh + 3e-6) out.push([x, y]);
  }
  return out;
}
/** The cells of a pair of open doors or of an open window: those behind a leaf, and those between them. */
export function doorway(p: Prop): { shut: [number, number][]; free: [number, number][] } {
  const { w, gap } = leaves(p), t = (p.a * Math.PI) / 180, c = cos(t), s = sin(t), all = footprint({ ...p, w }), mid = ([x, y]: [number, number]) => Math.abs((x + 0.5 - p.x) * c + (y + 0.5 - p.y) * s) <= gap / 2;
  return { shut: all.filter((q) => !mid(q)), free: all.filter(mid) };
}
/** Whether a point is on an object, with a little room to spare for a pointer. */
export function onProp(p: Prop, q: { x: number; y: number }, room = 0.15) {
  const t = (p.a * Math.PI) / 180, c = cos(t), s = sin(t), dx = q.x - p.x, dy = q.y - p.y;
  return Math.abs(dx * c + dy * s) <= Math.max(0.4, p.w / 2) + room && Math.abs(dy * c - dx * s) <= Math.max(0.4, p.h / 2) + room;
}
