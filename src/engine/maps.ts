// Original arenas. Everything starts as solid wall; rooms are carved out, then cover is added.
export const MW = 64, MH = 40;
export interface Pt { x: number; y: number; /** Seconds to wait here, on a tactic route. */ w?: number }
export type Rect = [x: number, y: number, w: number, h: number];
export type Site = 'A' | 'B';
export type Lane = 'A' | 'M' | 'B';
export const THEMES = ['desert', 'plant', 'village', 'yard', 'snow', 'night'] as const;
export type Theme = (typeof THEMES)[number];
/** Plain data, safe to store in a save file. `cells` is one digit per cell: 0 wall, 1 floor, 2 cover. */
export interface ArenaDef {
  id: string; name: string; about: string; theme: Theme; cells: string; sites: Record<Site, Rect>; atk: Pt; def: Pt;
  lanes: Record<Lane, Pt[]>; holds: Record<Lane, Pt[]>; labels: [string, number, number][]; custom?: boolean;
}
export interface Arena extends ArenaDef { open: Uint8Array }
const p = (x: number, y: number): Pt => ({ x, y });
export const build = (d: ArenaDef): Arena => ({ ...d, open: Uint8Array.from(d.cells, (v) => +(v === '1')) });

function arena(base: Omit<ArenaDef, 'cells'> & { cover: Rect[] }, carve: Rect[]): Arena {
  const cells = new Uint8Array(MW * MH), { cover, ...rest } = base;
  const fill = ([x, y, w, h]: Rect, v: number) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i > 0 && j > 0 && i < MW - 1 && j < MH - 1) cells[j * MW + i] = v;
  };
  carve.forEach((r) => fill(r, 1)); cover.forEach((r) => fill(r, 2));
  return build({ ...rest, cells: cells.join('') });
}
const containers: Rect[] = [20, 25, 30, 35, 40].flatMap((x) => [11, 17, 23].map((y): Rect => [x, y, 3, 4]));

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
    id: 'coldstack', name: 'Coldstack', about: 'Two sites back to back. Defenders rotate fast, so smokes and timing decide it.', theme: 'plant',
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
  arena({
    id: 'freightyard', name: 'Freight Yard', about: 'Rows of containers full of small gaps. Patience and good calls pay off.', theme: 'yard',
    cover: [...containers, [28, 15, 2, 1], [33, 21, 2, 1], [9, 17, 2, 3], [53, 17, 2, 3], [6, 22, 2, 1], [56, 22, 2, 1]],
    sites: { A: [6, 15, 8, 7], B: [50, 15, 8, 7] }, atk: p(32, 5), def: p(32, 36),
    lanes: { A: [p(14, 5), p(8, 6), p(8, 11)], M: [p(33, 9), p(33, 15), p(28, 21)], B: [p(50, 5), p(56, 6), p(56, 11)] },
    holds: { A: [p(5, 24), p(11, 24), p(10, 27), p(14, 24)], M: [p(28, 28), p(34, 28), p(23, 28)], B: [p(58, 24), p(52, 24), p(53, 27), p(49, 24)] },
    labels: [['West Rail', 15, 3.9], ['East Rail', 49, 3.9], ['The Stacks', 32, 30.4], ['Office', 32, 37.6]],
  }, [[24, 2, 16, 6], [16, 8, 32, 24], [28, 7, 8, 3], [6, 3, 19, 4], [6, 3, 4, 11], [39, 3, 19, 4], [54, 3, 4, 11], [4, 12, 13, 14], [47, 12, 13, 14], [24, 33, 16, 6], [29, 31, 6, 3], [8, 34, 17, 4], [8, 25, 4, 10], [39, 34, 17, 4], [52, 25, 4, 10]]),
  arena({
    id: 'sandgate', name: 'Sandgate', about: 'A long open wall walk, a gate in the middle and dark cellars. The defence starts between the sites.', theme: 'desert',
    cover: [[24, 6, 2, 2], [36, 3, 2, 2], [51, 6, 3, 2], [47, 11, 2, 1], [57, 9, 2, 2], [24, 17, 3, 5], [41, 3, 2, 3], [31, 31, 2, 2], [34, 33, 2, 2], [33, 15, 2, 1], [22, 30, 2, 2], [43, 31, 3, 2], [39, 35, 2, 1], [49, 28, 2, 1], [9, 18, 2, 1]],
    sites: { A: [48, 4, 8, 7], B: [40, 29, 8, 7] }, atk: p(6, 21), def: p(56, 19),
    lanes: { A: [p(6, 7), p(20, 5), p(40, 6)], M: [p(17, 20), p(29, 21), p(36, 18)], B: [p(7, 32), p(18, 34), p(33, 33)] },
    holds: { A: [p(60, 12), p(46, 12.5), p(60, 4.5), p(57, 13)], M: [p(49.5, 21.5), p(52.5, 17.5), p(37.5, 20.5)], B: [p(37.5, 27.5), p(50, 34), p(37.5, 35.5), p(50.5, 28)] },
    labels: [['Wall Walk', 27, 3.9], ['Gate', 40.5, 17.4], ['Well Square', 28, 23], ['Cellars', 14, 36.4], ['Steps', 41, 11.4]],
  }, [[2, 15, 11, 12], [4, 3, 5, 13], [8, 4, 6, 3], [13, 3, 32, 6], [44, 3, 18, 11], [12, 18, 8, 4], [19, 14, 19, 10], [37, 17, 10, 4], [36, 12, 9, 3], [46, 15, 15, 9], [52, 13, 6, 3], [4, 26, 5, 11], [8, 32, 12, 5], [19, 28, 11, 9], [24, 23, 4, 6], [29, 31, 8, 4], [36, 26, 16, 11], [41, 20, 4, 7], [51, 23, 5, 7]]),
  arena({
    id: 'sunfort', name: 'Sunfort', about: 'Attack from below: a long climb on the right, cellars on the left, and a gate in the middle.', theme: 'desert',
    cover: [[8, 6, 2, 2], [14, 10, 2, 1], [51, 6, 3, 2], [47, 11, 2, 1], [57, 20, 2, 2], [54, 28, 2, 2], [25, 23, 2, 2], [27, 16, 3, 2], [7, 26, 2, 1], [14, 18, 2, 2], [30, 4, 2, 2], [38, 14, 1, 2], [24, 33, 2, 2]],
    sites: { A: [48, 4, 8, 7], B: [5, 4, 8, 7] }, atk: p(36, 34), def: p(34, 6),
    lanes: { A: [p(47, 33), p(58, 28), p(58, 23)], M: [p(29, 29), p(29, 21), p(30.5, 15)], B: [p(10, 33), p(8, 28), p(8.5, 22)] },
    holds: { A: [p(54.5, 12), p(60, 11), p(45.5, 11.5), p(58, 4)], M: [p(25, 8.5), p(33, 8.5), p(40, 9)], B: [p(4.5, 12.5), p(16.5, 12.5), p(4.5, 4.5), p(17, 4.5)] },
    labels: [['The Climb', 58.5, 24.5], ['Gate', 28.5, 11], ['Cellars', 12.5, 22.6], ['Short Way', 37, 19.3], ['Camp', 28, 37.3]],
  }, [[20, 31, 20, 7], [6, 31, 15, 5], [6, 23, 5, 9], [6, 17, 13, 7], [8, 14, 3, 3], [3, 3, 16, 11], [18, 20, 8, 3], [25, 12, 7, 20], [27, 9, 3, 4], [22, 2, 16, 8], [18, 5, 5, 4], [31, 17, 10, 4], [38, 8, 4, 11], [38, 7, 7, 4], [37, 3, 8, 3], [44, 3, 17, 10], [39, 31, 12, 5], [50, 32, 3, 3], [52, 26, 9, 10], [57, 13, 4, 3], [56, 16, 5, 12]]),
];
export const ARENA = new Map(ARENAS.map((a) => [a.id, a]));
/** Replaces the player-made maps in the pool. */
export function setCustom(defs: ArenaDef[]) {
  const kept = ARENAS.filter((a) => !a.custom);
  ARENAS.length = 0; ARENAS.push(...kept, ...defs.map((d) => build({ ...d, custom: true })));
  ARENA.clear(); for (const a of ARENAS) ARENA.set(a.id, a);
  fields.clear(); snaps.clear();
}

export const isOpen = (a: Arena, x: number, y: number) => x >= 0 && y >= 0 && x < MW && y < MH && a.open[Math.floor(y) * MW + Math.floor(x)] === 1;
export const inSite = (a: Arena, s: Site, q: Pt) => { const [x, y, w, h] = a.sites[s]; return q.x >= x && q.y >= y && q.x < x + w && q.y < y + h; };
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Centre of the nearest walkable cell. */
export function snap(a: Arena, q: Pt): Pt {
  if (isOpen(a, q.x, q.y)) return { x: Math.floor(q.x) + 0.5, y: Math.floor(q.y) + 0.5 };
  const key = `${a.id}:${Math.round(q.x * 2)}:${Math.round(q.y * 2)}`, known = snaps.get(key);
  if (known) return { ...known };
  let best: Pt = a.atk, bd = Infinity;
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    if (!a.open[y * MW + x]) continue;
    const d = (x + 0.5 - q.x) ** 2 + (y + 0.5 - q.y) ** 2;
    if (d < bd) { bd = d; best = { x: x + 0.5, y: y + 0.5 }; }
  }
  snaps.set(key, best);
  return { ...best };
}
export const siteCentre = (a: Arena, s: Site): Pt => { const [x, y, w, h] = a.sites[s]; return snap(a, { x: x + w / 2, y: y + h / 2 }); };

export function clear(a: Arena, from: Pt, to: Pt): boolean {
  const n = Math.ceil(dist(from, to) * 3);
  for (let i = 1; i < n; i++) if (!isOpen(a, from.x + ((to.x - from.x) * i) / n, from.y + ((to.y - from.y) * i) / n)) return false;
  return true;
}

/** Move a body toward a spot: it slides along walls and never overlaps them. */
export function slide(a: Arena, from: Pt, x: number, y: number, r = 0.3): Pt {
  if (!isOpen(a, x, y)) { if (isOpen(a, x, from.y)) y = from.y; else if (isOpen(a, from.x, y)) x = from.x; else return snap(a, from); }
  const cx = Math.floor(x), cy = Math.floor(y), shut = (i: number, j: number) => !isOpen(a, cx + i, cy + j);
  if (shut(-1, 0)) x = Math.max(x, cx + r); if (shut(1, 0)) x = Math.min(x, cx + 1 - r);
  if (shut(0, -1)) y = Math.max(y, cy + r); if (shut(0, 1)) y = Math.min(y, cy + 1 - r);
  for (const i of [0, 1]) for (const j of [0, 1]) if (shut(i * 2 - 1, j * 2 - 1)) {
    const dx = x - cx - i, dy = y - cy - j, d = Math.hypot(dx, dy);
    if (d < r && d > 0) { x = cx + i + (dx / d) * r; y = cy + j + (dy / d) * r; }
  }
  return { x, y };
}

// Distance fields are shared by everyone walking to the same cell, so pathing is a cheap lookup.
const N8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [1, -1, 1.42], [-1, 1, 1.42], [-1, -1, 1.42]];
const cell = (q: Pt) => Math.floor(q.y) * MW + Math.floor(q.x);
export function field(a: Arena, to: Pt): Float32Array {
  const start = cell(to);
  if (a !== lastArena || !fields.size) { lastArena = a; byCell = []; }
  let f = byCell[start];
  if (f) return f;
  const key = `${a.id}:${start}`;
  f = fields.get(key);
  if (f) return (byCell[start] = f);
  f = new Float32Array(MW * MH).fill(Infinity);
  f[start] = 0;
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    for (const [dx, dy, cost] of N8) {
      const n = c + dy * MW + dx;
      if (!a.open[n] || (dx && dy && (!a.open[c + dx] || !a.open[c + dy * MW]))) continue;
      if (f[c] + cost < f[n] - 0.001) { f[n] = f[c] + cost; queue.push(n); }
    }
  }
  if (fields.size > 3000) { fields.clear(); byCell = []; }
  fields.set(key, f); byCell[start] = f;
  return f;
}
export const walkDist = (a: Arena, from: Pt, to: Pt) => field(a, to)[cell(from)];

/** The furthest point along the shortest path that is still in a straight clear line. */
export function heading(a: Arena, from: Pt, to: Pt, look = 7): Pt {
  const f = field(a, to);
  let c = cell(from), best: Pt = to;
  if (f[c] < 1.5) return to;
  let after = steps.get(f);
  if (!after) steps.set(f, (after = new Int16Array(MW * MH).fill(-1)));
  for (let i = 0; i < look; i++) {
    let n = after[c];
    if (n < 0) {
      n = c;
      for (const [dx, dy] of N8) {
        const k = c + dy * MW + dx;
        if (!a.open[k] || (dx && dy && (!a.open[c + dx] || !a.open[c + dy * MW]))) continue;
        if (f[k] < f[n]) n = k;
      }
      after[c] = n;
    }
    if (n === c) break;
    const q = { x: (n % MW) + 0.5, y: Math.floor(n / MW) + 0.5 };
    if (i > 0 && !clear(a, from, q)) break;
    best = q; c = n;
  }
  return best;
}

/** Cells along the shortest path. */
export function trace(a: Arena, from: Pt, to: Pt): Pt[] {
  const f = field(a, to), out: Pt[] = [];
  let c = cell(from);
  if (!Number.isFinite(f[c])) return out;
  while (f[c] > 0) {
    let n = c;
    for (const [dx, dy] of N8) { const k = c + dy * MW + dx; if (a.open[k] && !(dx && dy && (!a.open[c + dx] || !a.open[c + dy * MW])) && f[k] < f[n]) n = k; }
    if (n === c) break;
    out.push({ x: (n % MW) + 0.5, y: Math.floor(n / MW) + 0.5 }); c = n;
  }
  return out;
}

/** What still stops a map from being playable. Empty means ready. */
export function problems(d: ArenaDef): string[] {
  const a = build(d), out: string[] = [], [ax, ay, aw, ah] = d.sites.A, [bx, by, bw, bh] = d.sites.B;
  if (!isOpen(a, d.atk.x, d.atk.y)) out.push('Put the attack start on open floor.');
  if (!isOpen(a, d.def.x, d.def.y)) out.push('Put the defence start on open floor.');
  if (out.length) return out;
  if (ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah) out.push('Sites A and B overlap.');
  fields.clear(); snaps.clear();
  for (const s of ['A', 'B'] as const) {
    const [x, y, w, h] = d.sites[s];
    let n = 0; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) n += +isOpen(a, i, j);
    if (n < 12) { out.push(`Site ${s} needs more open floor.`); continue; }
    const c = siteCentre(a, s), walk = walkDist(a, snap(a, d.atk), c);
    if (!Number.isFinite(walk)) out.push(`Attackers cannot reach site ${s}.`); else if (walk < 14) out.push(`Site ${s} is too close to the attack start.`);
    if (!Number.isFinite(walkDist(a, snap(a, d.def), c))) out.push(`Defenders cannot reach site ${s}.`);
  }
  fields.clear(); snaps.clear();
  return out;
}

/** Works out attack routes, and any defensive positions that were not placed by hand. */
export function autoLayout(d: ArenaDef, manual: Partial<Record<Lane, Pt[]>> = {}): ArenaDef {
  fields.clear(); snaps.clear();
  const a = build(d), atk = snap(a, d.atk), def = snap(a, d.def), lanes = {} as Record<Lane, Pt[]>, holds = {} as Record<Lane, Pt[]>;
  const aim: Record<Lane, Pt> = { A: siteCentre(a, 'A'), B: siteCentre(a, 'B'), M: def };
  for (const l of ['A', 'B', 'M'] as const) {
    const path = trace(a, atk, aim[l]), stop = l === 'M' ? path.length * 0.5 : path.findLastIndex((q) => walkDist(a, q, aim[l]) >= 9);
    const end = Math.max(1, Math.floor(stop)), at = (k: number) => path[Math.min(path.length - 1, Math.floor(end * k))] ?? atk;
    lanes[l] = [at(0.4), at(0.75), at(1)];
    const centre = l === 'M' ? path[Math.floor(path.length * 0.68)] ?? def : aim[l], gate = lanes[l][2], found: Pt[] = (manual[l] ?? []).map((q) => snap(a, q));
    const spots: { q: Pt; v: number }[] = [];
    for (let y = 1; y < MH - 1; y++) for (let x = 1; x < MW - 1; x++) {
      if (!a.open[y * MW + x]) continue;
      const q = { x: x + 0.5, y: y + 0.5 }, w = walkDist(a, q, centre);
      if (w > 12) continue;
      const wall = [1, -1, MW, -MW].filter((o) => !a.open[y * MW + x + o]).length;
      spots.push({ q, v: Math.min(16, walkDist(a, q, gate)) * 0.5 - w * 0.35 + Math.min(2, wall) * 1.4 + (clear(a, q, gate) ? 3 : 0) });
    }
    spots.sort((m, n) => n.v - m.v);
    for (const gap of [5, 3, 1]) for (const s of spots) if (found.length < (l === 'M' ? 3 : 4) && found.every((q) => dist(q, s.q) >= gap)) found.push(s.q);
    holds[l] = found.length ? found : [centre];
  }
  return { ...d, lanes, holds };
}

export function isArenaDef(d: any): d is ArenaDef {
  const pt = (q: any) => Number.isFinite(q?.x) && Number.isFinite(q?.y) && q.x >= 0 && q.y >= 0 && q.x < MW && q.y < MH;
  const rect = (r: any) => Array.isArray(r) && r.length === 4 && r.every((v) => Number.isInteger(v) && v >= 0 && v <= MW);
  const lists = (o: any) => !!o && ['A', 'M', 'B'].every((l) => Array.isArray(o[l]) && o[l].length && o[l].every(pt));
  return !!d && typeof d.id === 'string' && typeof d.name === 'string' && typeof d.about === 'string' && THEMES.includes(d.theme) && typeof d.cells === 'string' && d.cells.length === MW * MH && /^[012]+$/.test(d.cells)
    && rect(d.sites?.A) && rect(d.sites?.B) && pt(d.atk) && pt(d.def) && lists(d.lanes) && lists(d.holds) && Array.isArray(d.labels);
}
