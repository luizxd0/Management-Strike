// Map editor: shape floors and walls, pick materials, place objects, and join the ground to a floor below it.
// It only builds the map. Routes and places to hold belong to Tactics.
import { tr } from './i18n.ts';
import { COVER, FLOOR, HIGH, RAMPS, SIZE, SLANT, STAIRS, THEMES, WALL, build, edges, layout, passages, problems, tuck, type ArenaDef, type Pt, type Rect, type Site, type Theme } from './engine/maps.ts';
import { FLOORS, PROP, PROPS, WALLS, doorway, leaves, limits, onProp, type Prop, type PropGroup, type PropKind } from './engine/props.ts';
import { useMaps } from './engine/types.ts';
import * as C from './engine/career.ts';
import * as S from './community.ts';
import { FONT, PX, canvas as sheet, round } from './art.ts';
import { THEME_NAME, forgetMap, paintMap, palette, rooms, swatch } from './mapart.ts';
import { PAINTS, WOOD, drawProp, layer } from './propart.ts';
import { History, btn, choose, h, head, toast, type Ctx, type Kid } from './ui.ts';

type Draft = C.OwnMap;
/** `floor:s` paints a floor of material s, `wall:b` a wall, `prop:car` places a car. The rest are single tools. */
type Tool = 'select' | 'erase' | 'high' | 'level' | 'ramp' | 'deck' | 'rise' | 'stairs' | 'slant' | 'pass' | 'tag' | 'atk' | 'def' | Site | `floor:${string}` | `wall:${string}` | `prop:${PropKind}`;
type Sel = { kind: 'prop' | 'tag'; i: number } | null;
type Held = { kind: 'prop' | 'tag' | 'atk' | 'def' | Site; i: number; dx: number; dy: number; /** Its size when it was picked up: a box shrinks where there is no room, and grows back. */ size?: { w: number; h: number } };
const TABS = ['Floors', 'Walls and doors', 'Cover', 'Vehicles', 'Details', 'Spawns and sites'] as const;
type Tab = (typeof TABS)[number];
const THIS: Record<string, [name: string, how: string]> = {
  select: [tr('Select'), tr('Click something to change it. Drag it to move it, or drag its corners to resize it.')], erase: [tr('Erase'), tr('Click or drag over objects, stairs, ramps and names to remove them.')],
  high: [tr('High ground'), tr('Drag where the ground is raised. Players see and shoot over its edge, but need a ramp to get up.')], level: [tr('Normal height'), tr('Drag over high ground or ramps to bring them back down.')], ramp: [tr('Ramp'), tr('Drag from the bottom of the ramp to the top. The top should touch high ground.')],
  stairs: [tr('Stairs down'), tr('Drag where players walk between the ground and the floor below. Both floors need open floor next to them.')],
  deck: [tr('Catwalk'), tr('Drag to hang a catwalk or a room over the ground. Players walk on it and below it, and see over its edge.')], rise: [tr('Stairs up'), tr('Drag over open ground next to the catwalk, where players should climb up to it. A ramp that ends at the catwalk works too.')], pass: [tr('Go under'), tr('Drag a box from one side to the other. It gets as wide as you draw it. Under high ground players walk straight through. Under normal ground you get stairs at both ends.')],
  slant: [tr('Slanted corner'), tr('Click or drag over cells where a wall should run at an angle.')], tag: [tr('Name'), tr('Click to write the name of a place on the map.')],
  atk: [tr('Terrorist spawn'), tr('Click where the Terrorists start.')], def: [tr('Counter-Terrorist spawn'), tr('Click where the Counter-Terrorists start.')], A: [tr('Bomb site A'), tr('Drag a box where the bomb can be planted.')], B: [tr('Bomb site B'), tr('Drag a box where the bomb can be planted.')],
};
let d: Draft | null = null, tool: Tool = 'floor:.', tab: Tab = 'Floors', z: 0 | 1 | 2 = 0, size = 3, box = true, sel: Sel = null, hist = new History(), dirty = false, verdict = '', run = 0, saving = false;
/** Picked up from the map with the right button: the floor on raised ground, and the text of a name. */
let coat: string | null = null, word = tr('Name'), /** Where the pointer was when that happened. */ hover: Pt | null = null;
/** The painted map, kept until something changes. */
let rev = 0, base: { rev: number; z: number; c: HTMLCanvasElement } | null = null, view = { x: 0.5, y: 0.5, k: 1 }, grid = true;
let trace: { img: ImageBitmap; a: number } | null = null;
/** New objects take the angle and colour of the last one of their kind. */
const last = new Map<PropKind, Partial<Prop>>(), pictures = new Map<string, HTMLCanvasElement>();
/** Where each floor keeps its cells and its materials. */
const CELLS = ['cells', 'under', 'upper'] as const, MATS = ['mat', 'underMat', 'upMat'] as const, ONLY: Partial<Record<Tool, 0 | 1 | 2>> = { high: 0, level: 0, ramp: 0, deck: 2, rise: 2, 'prop:drop': 0, 'prop:opening': 0 };
/** The tab a tool is found under. */
const home = (t: Tool): Tab => { const [mode, k] = t.split(':'); return mode === 'wall' || t === 'slant' ? 'Walls and doors' : mode === 'prop' ? PROP[k as PropKind].group : t === 'tag' ? 'Details' : t === 'atk' || t === 'def' || t === 'A' || t === 'B' ? 'Spawns and sites' : 'Floors'; };
const undoable = { undo: () => {}, redo: () => {}, turn: (_: number) => {}, remove: () => {}, copy: () => {}, nudge: (_x: number, _y: number) => {}, stop: () => {} };

const open = (a: ArenaDef) => { const { open: _, ...rest } = structuredClone(a) as any; d = { ...rest, ...(rest.props && { props: rest.props.map((p: Prop) => tuck(rest, p)) }) }; hist = new History(); dirty = false; verdict = ''; sel = null; z = 0; tool = 'floor:.'; tab = 'Floors'; rev++; view = { x: 0.5, y: 0.5, k: 1 }; trace = null; };
/** The map as it is stored: without what only the editor needs, and without floors that were never used. */
const plain = (a: ArenaDef): ArenaDef => {
  const { open: _, ...r } = structuredClone(a) as any;
  if (!r.under?.includes(FLOOR)) { delete r.under; delete r.underMat; delete r.low; for (const k of ['atk', 'def']) if (r[k].z === 1) delete r[k].z; r.props = r.props?.filter((p: Prop) => p.z !== 1); r.labels = r.labels.filter((l: ArenaDef['labels'][number]) => l[3] !== 1); }
  if (!r.upper?.includes(FLOOR)) { delete r.upper; delete r.upMat; for (const k of ['atk', 'def']) if (r[k].z === 2) delete r[k].z; r.props = r.props?.filter((p: Prop) => p.z !== 2); r.labels = r.labels.filter((l: ArenaDef['labels'][number]) => l[3] !== 2); }
  for (const k of MATS) if (r[k] && !/[^.]/.test(r[k])) delete r[k];
  return r;
};

export const editing = () => !!d;
/** The built-in or official map that is being changed for everyone, and the version it was when it was opened. */
let live: { id: number | string; mark: string } | null = null;
/** Opens a map in the editor. A fresh one still has to be saved. */
export const edit = (a: ArenaDef, fresh = false) => { open(a); dirty = fresh; live = null; };
/** Opens a built-in or official map itself. Only for admins. */
export const editLive = (a: ArenaDef, id: number | string) => { const { key: _k, pub: _p, twin: _t, by: _b, mark: _m, official: _o, ...d } = a as any; edit({ ...d, ...(!a.custom && { tuned: true }) }); live = { id, mark: S.mark(a) }; };
export const editorPage = (x: Ctx): Kid => editor(x, d!);

/** A small picture of an object, drawn once. */
function picture(k: PropKind, theme: Theme, c?: number) {
  const key = `${k}/${theme}/${c ?? ''}`; let p = pictures.get(key); if (p) return p;
  const { w, h: high } = PROP[k], lying = high > w * 1.6, [cv, g] = sheet(108, 68), W = (lying ? high : w) * PX, H = Math.max(lying ? w : high, 0.6) * PX, s = Math.min(98 / W, 58 / H, 1.7);
  g.translate(54, 34); g.scale(s, s); drawProp(g, { k, x: 0, y: 0, w, h: high, a: lying ? 90 : 0, ...(c !== undefined && { c }) }, palette(theme), true); pictures.set(key, (p = cv)); return p;
}

function editor(x: Ctx, m: Draft): Kid {
  const W = m.w ?? 64, H = m.h ?? 40, canvas = h('canvas', { tabindex: 0, 'aria-label': tr`Editing ${m.name}` }) as HTMLCanvasElement, g = canvas.getContext('2d')!, bad = problems(m), props = (m.props ??= []);
  m.under ??= WALL.repeat(W * H); m.upper ??= WALL.repeat(W * H);
  const [mode, what] = tool.split(':') as [string, string], brush = mode === 'floor' || mode === 'wall' || tool === 'high' || tool === 'level' || tool === 'deck' || tool === 'rise' || tool === 'stairs' || tool === 'slant', kind = mode === 'prop' ? (what as PropKind) : null;
  if (sel && !(sel.kind === 'prop' ? props : m.labels)[sel.i]) sel = null;
  const chosen = sel?.kind === 'prop' ? props[sel.i] : undefined, pal = palette(m.theme);
  let work = [...m[CELLS[z]]!], mats = [...(m[MATS[z]] ?? '.'.repeat(W * H))], stairs = [...m.cells], from: Pt | null = null, to: Pt | null = null, held: Held | null = null, moved = false, pan: { x: number; y: number } | null = null, over: Pt | null = hover;
  const picked = !!hover; hover = null;

  // --- Changing the map ---
  const show = () => { over = null; x.show(); };
  const change = (fn: () => void) => { hist.mark(m); fn(); rev++; dirty = true; verdict = ''; run++; show(); };
  const swap = (n: Draft | null) => { if (n) { d = n; rev++; dirty = true; verdict = ''; run++; show(); } };
  const cell = (q: Pt) => Math.floor(q.y) * W + Math.floor(q.x), inside = (i: number, j: number) => i > 0 && j > 0 && i < W - 1 && j < H - 1;
  const put = (i: number, j: number) => {
    if (!inside(i, j)) return; const c = j * W + i;
    if (tool === 'stairs') stairs[c] = STAIRS;
    else if (tool === 'slant') work[c] = SLANT;
    else if (tool === 'deck') { if (work[c] !== FLOOR) mats[c] = '.'; work[c] = FLOOR; } else if (tool === 'rise') { if (m.cells[c] !== WALL && m.cells[c] !== SLANT) work[c] = STAIRS; }
    else if (tool === 'high') { work[c] = HIGH; if (coat) mats[c] = coat; }
    else if (tool === 'level') { if (work[c] >= HIGH) work[c] = FLOOR; }
    else { mats[c] = what; if (z === 1 && m.cells[c] === STAIRS) return; if (mode === 'wall') work[c] = WALL; else if (work[c] < HIGH) work[c] = FLOOR; } // a new material keeps the height
  };
  const wide = () => (tool === 'slant' ? 1 : size);
  const stroke = (a: Pt, b: Pt) => { const n = Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) * 2)), s = wide(), r = Math.floor(s / 2); for (let i = 0; i <= n; i++) { const cx = Math.floor(a.x + ((b.x - a.x) * i) / n), cy = Math.floor(a.y + ((b.y - a.y) * i) / n); for (let q = 0; q < s; q++) for (let k = 0; k < s; k++) put(cx - r + k, cy - r + q); } };
  const boxed = brush && box && tool !== 'slant';
  const rect = (a: Pt, b: Pt): Rect => { const x0 = Math.floor(Math.min(a.x, b.x)), y0 = Math.floor(Math.min(a.y, b.y)); return [x0, y0, Math.floor(Math.max(a.x, b.x)) - x0 + 1, Math.floor(Math.max(a.y, b.y)) - y0 + 1]; };
  const commit = () => change(() => {
    // A wall across the way into a passage stands on top of it. Players still walk in underneath.
    if (!z && tool !== 'stairs') { const u = [...m.under!], now = work.join(''); for (const c of passages(m).walls) if (work[c] === FLOOR) u[c] = WALL; for (const c of passages({ ...m, cells: now }, (c) => m.cells[c] === FLOOR).walls) u[c] = FLOOR; m.under = u.join(''); }
    if (tool === 'stairs') m.cells = stairs.join(''); else { m[CELLS[z]] = work.join(''); m[MATS[z]] = mats.join(''); } });
  /** Whether a way under would run below high ground, where it needs no stairs. */
  const bridged = (r: Rect) => { let n = false; each(r, (c) => { if (m.cells[c] === HIGH) n = true; }); return n; };
  /** Stairs, a tunnel, and stairs again, along the longer side of the drag. It is as wide as the drag. */
  const tunnel = (a: Pt, b: Pt): { stairs: Rect[]; floor: Rect; long: number } => { const [x, y, w, k] = rect(a, b), flat = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y), l = Math.min(3, flat ? w : k); return { stairs: flat ? [[x, y, l, k], [x + w - l, y, l, k]] : [[x, y, w, l], [x, y + k - l, w, l]], floor: [x, y, w, k], long: flat ? w : k }; };
  /** The ramp a drag makes: which cells, and which way is up. */
  const sloped = (a: Pt, b: Pt): { r: Rect; up: number } => { const dx = b.x - a.x, dy = b.y - a.y; return { r: rect(a, b), up: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0 }; };
  const each = ([rx, ry, rw, rh]: Rect, fn: (c: number) => void) => { for (let j = ry; j < ry + rh; j++) for (let i = rx; i < rx + rw; i++) if (inside(i, j)) fn(j * W + i); };

  // --- Objects ---
  const own = (p: { z?: number }) => (p.z ?? 0) === z, level = z ? { z } : {};
  /** Lines the edges of an object up with the cells. Alt turns that off. */
  const settle = (p: Prop, free = false): Prop => { if (free) return p; const side = p.a % 180 === 90, fit = (v: number, s: number) => { const r = Math.max(1, Math.round(s)); return Math.round(v - r / 2) + r / 2; }; return p.a % 90 ? { ...p, x: Math.round(p.x * 2) / 2, y: Math.round(p.y * 2) / 2 } : tuck(m, { ...p, x: fit(p.x, side ? p.h : p.w), y: fit(p.y, side ? p.w : p.h) }); };
  /** The object a click or drag makes. Long ones run along the drag, others are stretched to fill it. */
  const made = (k: PropKind, a: Pt, b: Pt, free: boolean): Prop => {
    const i = PROP[k], was = last.get(k), p: Prop = { k, x: b.x, y: b.y, w: was?.w ?? i.w, h: was?.h ?? i.h, a: was?.a ?? 0, ...level, ...(was?.c !== undefined && { c: was.c }) }, dx = Math.floor(b.x) - Math.floor(a.x), dy = Math.floor(b.y) - Math.floor(a.y);
    if (i.cuts && !dx && !dy) { const c = cell(b), s = m[CELLS[z]]!, solid = (n: number) => s[n] === WALL; p.a = solid(c - W) && solid(c + W) && !(solid(c - 1) && solid(c + 1)) ? 90 : 0; }
    if (!i.free || (!dx && !dy)) return settle(p, free);
    if (i.h <= 1) { const part = i.cuts || i.drop ? 2 : 12, t = (Math.round((Math.atan2(dy, dx) * part) / Math.PI) * (180 / part) + 180) % 180, len = t % 90 ? Math.hypot(dx, dy) + 1 : Math.max(Math.abs(dx), Math.abs(dy)) + 1; return { ...p, w: Math.max(limits(k).w[0], Math.round(len * 2) / 2), a: t, x: t === 90 ? Math.floor(a.x) + 0.5 : Math.floor(a.x) + 0.5 + dx / 2, y: t === 0 ? Math.floor(a.y) + 0.5 : Math.floor(a.y) + 0.5 + dy / 2 }; }
    const [rx, ry, rw, rh] = rect(a, b); return { ...p, a: 0, x: rx + rw / 2, y: ry + rh / 2, w: rw, h: rh };
  };
  /** Puts a way down on the edge right next to it, along that edge and with its arrows pointing down. */
  const aim = (p: Prop, turns: number[]): Prop => {
    let best = p, most = 0;
    for (const a of turns) for (const by of [0, 1, -1]) { const side = a % 180 === 90, q = settle({ ...p, a, x: p.x + (side ? by : 0), y: p.y + (side ? 0 : by) }), n = edges(m.cells, W, q), [one, two] = side ? [n[0], n[1]] : [n[2], n[3]]; if (Math.max(one, two) > most) { most = Math.max(one, two); best = { ...q, a: side ? (one > two ? 270 : 90) : one >= two ? 0 : 180 }; } }
    return best;
  };
  const laid = (k: PropKind, a: Pt, b: Pt, free: boolean): Prop => { const p = made(k, a, b, free); return !PROP[k].drop || free ? p : cell(a) === cell(b) ? aim({ ...p, a: 0, x: b.x, y: b.y }, [0, 90]) : aim(p, [p.a]); };
  const tagAt = (q: Pt, z0: number = z) => m.labels.findIndex(([t, tx, ty, on]) => (on ?? 0) === z0 && Math.abs(q.y - ty) < 0.6 * t.split('|').length && Math.abs(q.x - tx) < Math.max(...t.split('|').map((s) => s.length)) * 0.27 + 0.3);
  const propAt = (q: Pt, z0: number = z, room = 0.15) => props.map((p, i) => ({ p, i })).filter(({ p }) => (p.z ?? 0) === z0 && onProp(p, q, room)).sort((a, b) => layer(b.p) - layer(a.p) || b.i - a.i)[0]?.i ?? -1;
  const hit = (q: Pt): Held | null => {
    const at = (kind: Held['kind'], i: number, p: Pt): Held => ({ kind, i, dx: p.x - q.x, dy: p.y - q.y });
    for (const s of ['atk', 'def'] as const) if (own(m[s]) && Math.abs(q.x - m[s].x) < 2 && Math.abs(q.y - m[s].y) < 0.8) return at(s, 0, m[s]);
    const t = tagAt(q); if (t >= 0) return at('tag', t, { x: m.labels[t][1], y: m.labels[t][2] });
    const p = propAt(q); if (p >= 0) return at('prop', p, props[p]);
    for (const s of ['A', 'B'] as const) { const [sx, sy, sw, sh] = m.sites[s]; if (+!!m.low?.includes(s) === z && q.x >= sx && q.y >= sy && q.x < sx + sw && q.y < sy + sh) return at(s, 0, { x: sx, y: sy }); }
    return null;
  };
  /** Picks up what is at a spot, so the next left click draws the same again. What lies on top goes first. */
  const pick = (q: Pt) => {
    const c = cell(q), take = (t: Tool, on: 0 | 1 | 2, more: { sel?: Sel; coat?: string } = {}) => { tool = t; z = on; sel = more.sel ?? null; coat = more.coat ?? null; tab = home(t); hover = q; show(); };
    const look = (on: 0 | 1 | 2): void => {
      for (const s of ['atk', 'def'] as const) if ((m[s].z ?? 0) === on && Math.abs(q.x - m[s].x) < 2 && Math.abs(q.y - m[s].y) < 0.8) return take(s, on);
      const above = m.upper![c] !== WALL; if (!on && above) return look(2);
      const t = tagAt(q, on); if (t >= 0) { word = m.labels[t][0]; return take('tag', on, { sel: { kind: 'tag', i: t } }); }
      const i = propAt(q, on, 0); if (i >= 0) { const { k, a, c: colour, w, h: high } = props[i]; last.set(k, { a, c: colour, w, h: high }); return take(`prop:${k}`, on, { sel: { kind: 'prop', i } }); }
      if (on === 2 && !above) return look(0);
      // A bomb site is picked up by its edge or its letter. Anywhere else it is the floor that counts.
      for (const s of ['A', 'B'] as const) { const [x0, y0, w, k] = m.sites[s], dx = Math.min(q.x - x0, x0 + w - q.x), dy = Math.min(q.y - y0, y0 + k - q.y), [lx, ly] = m.theme === 'sunny' ? [x0 + w / 2, y0 + k / 2] : [x0 + w - 1.6, y0 + 2]; if (+!!m.low?.includes(s) === on && Math.min(dx, dy) >= 0 && (Math.min(dx, dy) < 0.35 || Math.hypot(q.x - lx, q.y - ly) < 1.2)) return take(s, on); }
      const v = on === 1 && m.cells[c] === STAIRS ? STAIRS : m[CELLS[on]]![c], mat = m[MATS[on]]?.[c] ?? '.', floor = mat in FLOORS ? mat : '.';
      if (v === WALL) return take(`wall:${mat in WALLS ? mat : '.'}`, on); if (v === SLANT) return take('slant', on); if (v === STAIRS) return take(on === 2 ? 'rise' : 'stairs', on);
      if (v === COVER) { // crates that belong to the ground itself, on the original maps
        const is = (x: number, y: number) => m.cells[y * W + x] === COVER, X = Math.floor(q.x), Y = Math.floor(q.y); let x0 = X, x1 = X, y0 = Y, y1 = Y; while (is(x0 - 1, Y)) x0--; while (is(x1 + 1, Y)) x1++; while (is(X, y0 - 1)) y0--; while (is(X, y1 + 1)) y1++;
        last.set('crate', { a: 0, w: Math.min(8, x1 - x0 + 1), h: Math.min(8, y1 - y0 + 1) }); return take('prop:crate', on);
      }
      if (on === 2) return take(floor === '.' ? 'deck' : `floor:${floor}`, on);
      if (v === HIGH) return take('high', on, { coat: floor }); if (v > HIGH) return take('ramp', on, { coat: floor });
      take(`floor:${floor}`, on);
    };
    look(z);
  };
  const shift = (k: Held, q: Pt, free: boolean) => {
    const px = q.x + k.dx, py = q.y + k.dy, lim = (v: number, n: number) => Math.max(0.5, Math.min(n - 0.5, v));
    if (k.kind === 'prop') { k.size ??= { w: props[k.i].w, h: props[k.i].h }; const o = { ...props[k.i], ...k.size, x: lim(px, W), y: lim(py, H) }, p = PROP[o.k].drop && !free && !(o.a % 90) ? aim(settle(o), [o.a, (o.a + 90) % 360]) : settle(o, free); Object.assign(props[k.i], { x: p.x, y: p.y, a: p.a, w: p.w, h: p.h }); }
    else if (k.kind === 'tag') { m.labels[k.i][1] = Math.round(lim(px, W) * 2) / 2; m.labels[k.i][2] = Math.round(lim(py, H) * 2) / 2; }
    else if (k.kind === 'atk' || k.kind === 'def') m[k.kind] = { x: Math.floor(lim(px, W)) + 0.5, y: Math.floor(lim(py, H)) + 0.5, ...level };
    else { const s = m.sites[k.kind]; s[0] = Math.max(1, Math.min(W - 1 - s[2], Math.round(px))); s[1] = Math.max(1, Math.min(H - 1 - s[3], Math.round(py))); }
  };
  const drop = (k: NonNullable<Sel>) => { if (k.kind === 'prop') props.splice(k.i, 1); else m.labels.splice(k.i, 1); sel = null; };
  const rub = (q: Pt) => { const t = tagAt(q), p = propAt(q), c = cell(q), s = m[CELLS[z]]!; if (z === 2 && t < 0 && p < 0) { if (s[c] === WALL) return false; if (!moved) { hist.mark(m); moved = true; } m.upper = `${s.slice(0, c)}${WALL}${s.slice(c + 1)}`; rev++; return true; } if (t < 0 && p < 0 && !(s[c] >= COVER && s[c] !== HIGH) && m.cells[c] !== STAIRS) return false; if (!moved) { hist.mark(m); moved = true; } if (t >= 0) drop({ kind: 'tag', i: t }); else if (p >= 0) drop({ kind: 'prop', i: p }); else if (m.cells[c] === STAIRS || !z) m.cells = `${m.cells.slice(0, c)}${m.cells[c] === SLANT ? WALL : FLOOR}${m.cells.slice(c + 1)}`; else m.under = `${s.slice(0, c)}${s[c] === SLANT ? WALL : FLOOR}${s.slice(c + 1)}`; rev++; return true; };
  const adjust = (more: Partial<Prop>) => { const i = sel!.i; change(() => { Object.assign(props[i], more); Object.assign(props[i], tuck(m, props[i])); if (more.c === undefined && 'c' in more) delete props[i].c; const { a, w, h: high, c } = props[i]; last.set(props[i].k, { a, c, w, h: high }); }); };

  /** The eight places an object can be pulled by. On small ones only the corners. */
  const grips = (p: Prop) => { const t = (p.a * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), small = Math.min(p.w, p.h) * PX * scale() < 44 * (canvas.width / canvas.clientWidth || 1); return [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]].filter(([hx, hy]) => (hx && hy) || !small || (hy === 0 && p.w > 3)).map(([hx, hy]) => { const u = hx * (p.w / 2 + 0.17), v = hy * (Math.max(p.h, 0.5) / 2 + 0.17); return { hx, hy, x: p.x + u * c - v * s, y: p.y + u * s + v * c }; }); };
  const gripAt = (p: Prop, q: Pt) => { const r = (11 * (canvas.width / canvas.clientWidth)) / (scale() * PX); return grips(p).map((k) => ({ k, d: Math.hypot(k.x - q.x, k.y - q.y) })).filter((k) => k.d < r).sort((a, b) => a.d - b.d)[0]?.k; };
  /** An object pulled by one of those places. The other side stays where it is, and corners keep the shape of things that have one, like cars. */
  const pulled = (p: Prop, hx: number, hy: number, q: Pt, free: boolean): Pick<Prop, 'x' | 'y' | 'w' | 'h'> => {
    const i = PROP[p.k], t = (p.a * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), ax = p.x - ((hx * p.w) / 2) * c + ((hy * p.h) / 2) * s, ay = p.y - ((hx * p.w) / 2) * s - ((hy * p.h) / 2) * c, L = limits(p.k);
    const step = free ? 0.05 : i.cuts ? 1 : i.free ? 0.5 : 0.1, fit = (v: number, [lo, hi]: [number, number]) => Math.max(lo, Math.min(hi, Math.round(v / step) * step)); let w = hx ? ((q.x - ax) * c + (q.y - ay) * s) * hx : p.w, k = hy ? ((q.y - ay) * c - (q.x - ax) * s) * hy : p.h;
    if (hx && hy && !i.free) { const by = Math.max(w / p.w, k / p.h); w = fit(p.w * by, L.w); k = Math.max(L.h[0], Math.min(L.h[1], (p.h * w) / p.w)); } else { if (hx) w = fit(w, L.w); if (hy) k = fit(k, L.h); }
    return { x: ax + ((hx * w) / 2) * c - ((hy * k) / 2) * s, y: ay + ((hx * w) / 2) * s + ((hy * k) / 2) * c, w: Math.round(w * 100) / 100, h: Math.round(k * 100) / 100 };
  };
  let grip: { i: number; hx: number; hy: number; was: Prop } | null = null;
  /** Repaints the map without the object being moved or resized, so it is not seen twice. */
  const lift = (i: number) => { base = { rev, z, c: paintMap({ ...m, props: props.filter((_, k) => k !== i) }, z) }; };

  // --- Drawing ---
  const surface = mode === 'floor' || mode === 'wall' ? swatch(mode, what, m.theme) : tool === 'high' && coat ? swatch('floor', coat, m.theme) : null;
  const scale = () => Math.min(canvas.width / (W * PX), canvas.height / (H * PX)) * view.k;
  const place = (e: { clientX: number; clientY: number }): Pt => { const r = canvas.getBoundingClientRect(), s = scale() * PX, q = canvas.width / r.width; return { x: Math.max(0, Math.min(W - 0.01, view.x * W + ((e.clientX - r.left) * q - canvas.width / 2) / s)), y: Math.max(0, Math.min(H - 0.01, view.y * H + ((e.clientY - r.top) * q - canvas.height / 2) / s)) }; };
  const draw = () => {
    if (!canvas.width) return; const s = scale(), VW = W * PX, VH = H * PX;
    const hold = (v: number, room: number, n: number) => (room >= n ? 0.5 : Math.max(room / n / 2, Math.min(1 - room / n / 2, v))); view.x = hold(view.x, canvas.width / s, VW); view.y = hold(view.y, canvas.height / s, VH);
    if (!base || base.rev !== rev || base.z !== z) base = { rev, z, c: paintMap(m, z) };
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#12131c'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.setTransform(s, 0, 0, s, canvas.width / 2 - view.x * VW * s, canvas.height / 2 - view.y * VH * s); g.imageSmoothingQuality = 'high'; g.drawImage(base.c, 0, 0);
    if (trace) { g.globalAlpha = trace.a; g.drawImage(trace.img, 0, 0, VW, VH); g.globalAlpha = 1; }
    if (z === 1) { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 2; g.setLineDash([7, 7]); g.stroke(rooms(m)); g.setLineDash([]); }
    // What is being painted, before the button is let go.
    const now = m[CELLS[z]]!, show = (c: number, col: string) => { g.fillStyle = col; g.fillRect((c % W) * PX, Math.floor(c / W) * PX, PX, PX); };
    if (from && brush) for (let c = 0; c < work.length; c++) { if (tool === 'stairs') { if (stairs[c] !== m.cells[c]) show(c, 'rgba(255,210,90,.75)'); } else if (work[c] !== now[c] || mats[c] !== (m[MATS[z]]?.[c] ?? '.')) show(c, work[c] === HIGH && tool === 'high' ? 'rgba(143,208,255,.7)' : work[c] === STAIRS ? 'rgba(255,210,90,.75)' : work[c] === WALL ? 'rgba(32,34,47,.75)' : 'rgba(244,232,200,.72)'); }
    if (grid) { const step = s * PX > 13 ? 1 : 2; g.strokeStyle = 'rgba(20,20,34,.13)'; g.lineWidth = 1 / s; g.beginPath(); for (let i = 0; i <= W; i += step) { g.moveTo(i * PX, 0); g.lineTo(i * PX, VH); } for (let i = 0; i <= H; i += step) { g.moveTo(0, i * PX); g.lineTo(VW, i * PX); } g.stroke(); }
    const frame = ([a, b, w, k]: Rect, col = '#ffffff', text = `${w} x ${k}`) => { g.strokeStyle = col; g.lineWidth = 3; g.setLineDash([8, 6]); g.strokeRect(a * PX, b * PX, w * PX, k * PX); g.setLineDash([]); g.globalAlpha = 0.16; g.fillStyle = col; g.fillRect(a * PX, b * PX, w * PX, k * PX); g.globalAlpha = 1; g.font = `700 ${14 / Math.min(1, s)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 4; g.strokeStyle = 'rgba(10,10,18,.8)'; g.strokeText(text, (a + w / 2) * PX, (b + k / 2) * PX); g.fillStyle = '#fff'; g.fillText(text, (a + w / 2) * PX, (b + k / 2) * PX); };
    /** The material itself, where the next click or this drag puts it. */
    const skin = ([a, b, w, k]: Rect) => { if (!surface) return; g.globalAlpha = 0.88; g.fillStyle = g.createPattern(surface, 'repeat')!; g.fillRect(a * PX, b * PX, w * PX, k * PX); g.globalAlpha = 1; if (mode === 'wall') { g.strokeStyle = '#2b1d18'; g.lineWidth = 3; g.strokeRect(a * PX + 1.5, b * PX + 1.5, w * PX - 3, k * PX - 3); } };
    if (from && to && boxed) skin(rect(from, to));
    if (from && to && (boxed || tool === 'A' || tool === 'B')) frame(rect(from, to));
    if (from && to && tool === 'pass') { const t = tunnel(from, to), flat = bridged(t.floor); frame(t.floor, '#8fd0ff', flat ? tr('Passage') : tr('Tunnel')); if (!flat) for (const q of t.stairs) frame(q, '#ffd25a', tr('Stairs')); }
    if (from && to && tool === 'ramp') { const { r, up } = sloped(from, to); frame(r, '#8fd0ff', ['↑', '→', '↓', '←'][up] + ' ' + tr('up')); }
    if (!from && !held && !grip && over && brush) { const n = boxed ? 1 : wide(), r = Math.floor(n / 2); skin([Math.floor(over.x) - r, Math.floor(over.y) - r, n, n]); g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect((Math.floor(over.x) - r) * PX, (Math.floor(over.y) - r) * PX, n * PX, n * PX); }
    if (kind && over && !held) { g.globalAlpha = from ? 0.95 : 0.65; drawProp(g, laid(kind, from ?? over, to ?? over, alt), pal); g.globalAlpha = 1; }
    for (const [q, t, col] of [[m.atk, tr('TERRORIST SPAWN'), '#ff8a4c'], [m.def, tr('COUNTER-TERRORIST SPAWN'), '#5cc0ff']] as const) { const u = Math.max(1, (0.95 * Math.min(2, devicePixelRatio || 1)) / s); g.globalAlpha = own(q) ? 1 : 0.35; g.font = `800 ${14 * u}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = g.measureText(t).width + 18 * u; g.fillStyle = '#12131cee'; round(g, q.x * PX - w / 2, q.y * PX - 13 * u, w, 26 * u, 6 * u); g.fill(); g.strokeStyle = col; g.lineWidth = 3; g.stroke(); g.fillStyle = '#fff'; g.fillText(t, q.x * PX, q.y * PX + 1); g.globalAlpha = 1; }
    const p = held?.kind === 'prop' ? props[held.i] : chosen;
    if (p && own(p)) { if ((held || grip) && moved) drawProp(g, p, pal); g.save(); g.translate(p.x * PX, p.y * PX); g.rotate((p.a * Math.PI) / 180); const w = p.w * PX + 8, k = Math.max(p.h * PX, 12) + 8; g.strokeStyle = '#12131c'; g.lineWidth = 5; round(g, -w / 2, -k / 2, w, k, 5); g.stroke(); g.strokeStyle = '#ffd25a'; g.lineWidth = 2.5; g.stroke(); g.restore(); if (!(held && moved)) { const u = (5.5 * (canvas.width / canvas.clientWidth)) / s; for (const k of grips(p)) { g.fillStyle = '#fff'; g.strokeStyle = '#12131c'; g.lineWidth = u * 0.4; g.beginPath(); g.rect(k.x * PX - u, k.y * PX - u, u * 2, u * 2); g.fill(); g.stroke(); } } if (grip && moved) { g.font = `700 ${14 / Math.min(1, s)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 4; g.strokeStyle = 'rgba(10,10,18,.85)'; const t = `${p.w} x ${p.h}`; g.strokeText(t, p.x * PX, p.y * PX); g.fillStyle = '#fff'; g.fillText(t, p.x * PX, p.y * PX); } }
    const tag = sel?.kind === 'tag' && m.labels[sel.i]; if (tag && (tag[3] ?? 0) === z) { const w = Math.max(...tag[0].split('|').map((t) => t.length)) * 13 + 12, k = tag[0].split('|').length * 20 + 8; g.strokeStyle = '#ffd25a'; g.lineWidth = 2.5; round(g, tag[1] * PX - w / 2, tag[2] * PX - k / 2, w, k, 5); g.stroke(); }
    if (held && moved && held.kind !== 'prop' && held.kind !== 'atk' && held.kind !== 'def') { if (held.kind === 'tag') { const [t, tx, ty] = m.labels[held.i]; g.font = `700 18px ${FONT}`; g.textAlign = 'center'; g.fillStyle = '#c2410c'; g.fillText(t.replace('|', ' ').toUpperCase(), tx * PX, ty * PX); } else frame(m.sites[held.kind], '#ffb02e', held.kind); }
  };

  // --- Pointer ---
  let alt = false;
  canvas.onpointerdown = (e) => {
    e.preventDefault(); canvas.focus({ preventScroll: true }); canvas.setPointerCapture(e.pointerId); alt = e.altKey; moved = false;
    if (e.button === 1) { pan = { x: e.clientX, y: e.clientY }; return; }
    const q = place(e); over = q;
    if (e.button === 2) return pick(q);
    if (chosen && own(chosen)) { const k = gripAt(chosen, q); if (k) { grip = { i: sel!.i, hx: k.hx, hy: k.hy, was: { ...chosen } }; return; } }
    if (tool === 'select' || (kind && chosen && own(chosen) && onProp(chosen, q)) || (tool === 'tag' && sel?.kind === 'tag' && tagAt(q) === sel.i)) { held = kind ? { kind: 'prop', i: sel!.i, dx: chosen!.x - q.x, dy: chosen!.y - q.y } : hit(q); sel = held && (held.kind === 'prop' || held.kind === 'tag') ? { kind: held.kind, i: held.i } : null; if (!held) { if (view.k > 1) pan = { x: e.clientX, y: e.clientY }; } return draw(); }
    if (tool === 'erase') { from = q; rub(q); return draw(); }
    if (tool === 'atk' || tool === 'def') { const s = tool; return change(() => { m[s] = { x: Math.floor(q.x) + 0.5, y: Math.floor(q.y) + 0.5, ...level }; }); }
    if (tool === 'tag') return change(() => { m.labels.push([word, Math.round(q.x * 2) / 2, Math.round(q.y * 2) / 2, ...(z ? [z] : [])] as ArenaDef['labels'][number]); sel = { kind: 'tag', i: m.labels.length - 1 }; tool = 'select'; setTimeout(() => (document.querySelector('.mapedit .tagname') as HTMLInputElement | null)?.select()); });
    from = to = q; if (brush && !boxed) stroke(q, q); draw();
  };
  canvas.onpointermove = (e) => {
    alt = e.altKey; const q = place(e);
    if (pan) { const s = scale() * PX, r = canvas.width / canvas.clientWidth; view.x -= ((e.clientX - pan.x) * r) / s / W; view.y -= ((e.clientY - pan.y) * r) / s / H; pan = { x: e.clientX, y: e.clientY }; return draw(); }
    if (grip) { if (!moved) { hist.mark(m); moved = true; lift(grip.i); } Object.assign(props[grip.i], pulled(grip.was, grip.hx, grip.hy, q, alt)); return draw(); }
    if (!from && !held) { const k = chosen && own(chosen) ? gripAt(chosen, q) : undefined; canvas.style.cursor = k ? (k.hx && k.hy ? ((k.x > chosen!.x) === (k.y > chosen!.y) ? 'nwse-resize' : 'nesw-resize') : Math.abs(k.x - chosen!.x) > Math.abs(k.y - chosen!.y) ? 'ew-resize' : 'ns-resize') : ''; }
    if (held) { if (!moved && Math.hypot(q.x + held.dx - at0().x, q.y + held.dy - at0().y) < 0.3) return; if (!moved) { hist.mark(m); moved = true; if (held.kind === 'prop') lift(held.i); } shift(held, q, alt); return draw(); }
    if (from && tool === 'erase') { rub(q); return draw(); }
    if (from && brush && !boxed) stroke(to!, q); if (from) to = q; over = q; draw();
  };
  const at0 = (): Pt => { const k = held!; return k.kind === 'prop' ? props[k.i] : k.kind === 'tag' ? { x: m.labels[k.i][1], y: m.labels[k.i][2] } : k.kind === 'atk' || k.kind === 'def' ? m[k.kind] : { x: m.sites[k.kind][0], y: m.sites[k.kind][1] }; };
  canvas.onpointerleave = () => { if (!from && !held) { over = null; draw(); } };
  canvas.onpointerup = () => {
    if (pan) { pan = null; return; }
    if (grip && moved) { Object.assign(props[grip.i], tuck(m, props[grip.i])); const { k, a, c, w, h: high } = props[grip.i]; last.set(k, { a, c, w, h: high }); }
    if (held || grip || tool === 'erase') { const did = moved; held = grip = null; from = null; moved = false; if (did) { rev++; dirty = true; verdict = ''; run++; } return show(); }
    if (!from || !to) return; const a = from, b = to, r = rect(a, b); from = to = null;
    if (brush) { if (boxed) for (let j = 0; j < r[3]; j++) for (let i = 0; i < r[2]; i++) put(r[0] + i, r[1] + j); return commit(); }
    if (kind) { const p = laid(kind, a, b, alt); if (PROP[kind].drop && !edges(m.cells, W, p).some(Boolean)) toast(tr('There is no edge here. Put it where high ground meets normal ground.')); return change(() => { props.push(p); sel = { kind: 'prop', i: props.length - 1 }; }); }
    if (tool === 'ramp') { const { r: q, up } = sloped(a, b); if (Math.max(q[2], q[3]) < 2) { draw(); return toast(tr('Drag further. A ramp is at least two cells long.')); } return change(() => { const c = [...m.cells], k = [...mats]; each(q, (i) => { c[i] = RAMPS[up]; if (coat) k[i] = coat; }); m.cells = c.join(''); m.mat = k.join(''); }); }
    if (tool === 'pass' && bridged(tunnel(a, b).floor)) return change(() => { const t = tunnel(a, b).floor, c = [...m.cells], u = [...m.under!]; each(t, (i) => { if (c[i] === HIGH || c[i] === WALL) u[i] = FLOOR; }); const { walls } = passages({ ...m, cells: c.join(''), under: u.join('') }); each(t, (i) => { if ((c[i] === WALL && !walls.has(i)) || c[i] === SLANT) { c[i] = FLOOR; u[i] = WALL; } }); m.cells = c.join(''); m.under = u.join(''); });
    if (tool === 'pass') { const t = tunnel(a, b), open = (c: number) => m.cells[c] === FLOOR || m.cells[c] === STAIRS; if (t.long < 9) { draw(); return toast(tr('Drag further. A way under needs at least nine cells.')); } if (t.stairs.some((q) => { let n = 0; each(q, (c) => { if (open(c)) n++; }); return n < (q[2] * q[3]) / 2; })) { draw(); return toast(tr('Start and end on open ground, so players can walk in.')); } return change(() => { const c = [...m.cells], u = [...m.under!]; each(t.floor, (i) => { u[i] = FLOOR; }); for (const q of t.stairs) each(q, (i) => { c[i] = STAIRS; }); m.cells = c.join(''); m.under = u.join(''); }); }
    if (r[2] < 4 || r[3] < 4 || r[2] > 16 || r[3] > 16) { draw(); return toast(tr('A bomb site is between 4 and 16 cells on each side.')); }
    if (z === 2) { draw(); return toast(tr('A bomb site goes on the ground or under it. Pick one of those floors first.')); }
    const s = tool as Site; change(() => { m.sites[s] = r; m.low = [...(m.low ?? []).filter((q) => q !== s), ...(z ? [s] : [])]; });
  };
  const zoom = (by: number, at?: Pt) => { const k = Math.max(1, Math.min(6, view.k * by)), q = at ?? { x: view.x * W, y: view.y * H }, f = 1 - view.k / k; view.x += (q.x / W - view.x) * f; view.y += (q.y / H - view.y) * f; view.k = k; draw(); };
  canvas.onwheel = (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0014), place(e)); };
  // The picture follows the size of the space it has.
  const fit = new ResizeObserver(() => { const r = Math.min(2, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * r), k = Math.round(canvas.clientHeight * r); if (w && k && (canvas.width !== w || canvas.height !== k)) { canvas.width = w; canvas.height = k; } draw(); }); fit.observe(canvas);

  // --- Keys ---
  Object.assign(undoable, {
    undo: () => swap(hist.undo(m)), redo: () => swap(hist.redo(m)), stop: () => { sel = null; tool = 'select'; show(); },
    // Doors and windows sit in walls, so they only turn by quarters.
    turn: (by: number) => { const k = chosen?.k ?? kind; if (k && PROP[k].cuts) by = Math.sign(by) * 90; if (chosen) adjust({ a: (chosen.a + by + 360) % 360 }); else if (kind) { last.set(kind, { ...last.get(kind), a: ((last.get(kind)?.a ?? 0) + by + 360) % 360 }); draw(); } },
    remove: () => { if (sel) { const k = sel; change(() => drop(k)); } }, copy: () => { if (chosen) change(() => { props.push({ ...structuredClone(chosen), x: Math.min(W - 1, chosen.x + 1), y: Math.min(H - 1, chosen.y + 1) }); sel = { kind: 'prop', i: props.length - 1 }; }); },
    nudge: (dx: number, dy: number) => { if (chosen) adjust({ x: Math.max(0.5, Math.min(W - 0.5, chosen.x + dx)), y: Math.max(0.5, Math.min(H - 0.5, chosen.y + dy)) }); },
  });

  // --- Pickers ---
  const pickTool = (t: Tool) => { coat = null; word = tr('Name'); tool = t; z = ONLY[t] ?? z; if (t !== 'select') sel = null; show(); };
  /** The name and the picture of the tool in use, taken from its tile. */
  const mine: { name?: string; pic?: HTMLCanvasElement } = {};
  const tile = (t: Tool, name: string, pic: HTMLCanvasElement) => (t === tool && Object.assign(mine, { name, pic }), btn([pic, h('span', {}, name)], () => pickTool(t), { class: 'tile', 'aria-pressed': tool === t }));
  const icon = (paint: (g: CanvasRenderingContext2D) => void) => { const [c, k] = sheet(108, 68); paint(k); return c; };
  const objects = (group: PropGroup) => PROPS.filter((k) => PROP[k].group === group).map((k) => tile(`prop:${k}`, tr(PROP[k].name), picture(k, m.theme, last.get(k)?.c ?? (PROP[k].colours && k !== 'line' && k !== 'canopy' && k !== 'rug' && k !== 'forklift' && k !== 'opening' ? 1 : undefined))));
  const letter = (t: string, col: string) => icon((k) => { k.fillStyle = `${col}33`; round(k, 14, 6, 80, 56, 6); k.fill(); k.strokeStyle = col; k.lineWidth = 4; k.setLineDash([9, 6]); k.stroke(); k.fillStyle = col; k.font = `800 ${t.length > 1 ? 24 : 36}px ${FONT}`; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(t, 54, 36); });
  const steps = (y0: number, y1: number, k: CanvasRenderingContext2D, x0: number, x1: number, down: number) => { for (let i = 0; i < 6; i++) { const v = 214 - (down > 0 ? i : 5 - i) * 24; k.fillStyle = `rgb(${v},${v - 8},${v - 22})`; k.fillRect(x0 + ((x1 - x0) * i) / 6, y0, (x1 - x0) / 6 + 0.5, y1 - y0); } };
  const PICKS: Record<Tab, () => Kid> = {
    Floors: () => [h('h3', {}, tr('Material')), h('div', { class: 'tiles' }, Object.entries(FLOORS).map(([k, n]) => tile(`floor:${k}`, tr(n), swatch('floor', k, m.theme)))), h('h3', {}, tr('Height')), h('div', { class: 'tiles' }, tile('high', tr('High ground'), icon((k) => { k.fillStyle = '#d9c597'; k.fillRect(0, 0, 108, 68); k.fillStyle = 'rgba(60,35,25,.45)'; k.fillRect(30, 18, 60, 42); k.fillStyle = '#fbf1d6'; k.strokeStyle = '#4a3527'; k.lineWidth = 4; k.fillRect(22, 8, 60, 42); k.strokeRect(22, 8, 60, 42); })), tile('ramp', tr('Ramp'), icon((k) => { k.fillStyle = '#d9c597'; k.fillRect(0, 0, 108, 68); const q = k.createLinearGradient(14, 0, 94, 0); q.addColorStop(0, '#a48c62'); q.addColorStop(1, '#fbf1d6'); k.fillStyle = q; k.fillRect(14, 14, 80, 40); k.strokeStyle = 'rgba(60,35,25,.6)'; k.lineWidth = 3; k.beginPath(); for (const x of [32, 54, 76]) { k.moveTo(x - 6, 24); k.lineTo(x + 4, 34); k.lineTo(x - 6, 44); } k.stroke(); })), tile('prop:drop', tr('Jump down'), icon((k) => { k.fillStyle = '#d9c597'; k.fillRect(0, 0, 108, 68); k.fillStyle = 'rgba(60,35,25,.45)'; k.fillRect(0, 30, 108, 14); k.fillStyle = '#fbf1d6'; k.fillRect(0, 0, 108, 30); k.lineCap = k.lineJoin = 'round'; k.strokeStyle = '#4a3527'; k.lineWidth = 4; k.beginPath(); k.moveTo(0, 30); k.lineTo(108, 30); k.stroke(); for (const [c, n] of [['#22252d', 10], ['#ffd25a', 5]] as const) { k.strokeStyle = c; k.lineWidth = n; k.beginPath(); for (const x of [30, 54, 78]) for (const y of [24, 38]) { k.moveTo(x - 8, y); k.lineTo(x, y + 8); k.lineTo(x + 8, y); } k.stroke(); } })), tile('level', tr('Normal height'), icon((k) => { k.fillStyle = '#e8d7ae'; k.fillRect(0, 0, 108, 68); k.strokeStyle = 'rgba(60,35,25,.6)'; k.lineWidth = 4; k.setLineDash([8, 6]); k.strokeRect(22, 12, 64, 44); }))), h('h3', {}, tr('Floor above')), h('div', { class: 'tiles' }, tile('deck', tr('Catwalk'), icon((k) => { k.fillStyle = '#d9c597'; k.fillRect(0, 0, 108, 68); k.fillStyle = 'rgba(40,25,25,.5)'; k.fillRect(8, 32, 100, 24); k.fillStyle = '#98a2a7'; k.fillRect(0, 18, 108, 24); k.strokeStyle = 'rgba(25,35,42,.5)'; k.lineWidth = 1.5; k.beginPath(); for (let x = 12; x < 108; x += 16) { k.moveTo(x, 18); k.lineTo(x, 42); } k.stroke(); k.strokeStyle = '#22252d'; k.lineWidth = 4; k.beginPath(); k.moveTo(0, 18); k.lineTo(108, 18); k.moveTo(0, 42); k.lineTo(108, 42); k.stroke(); })), tile('rise', tr('Stairs up'), icon((k) => { k.fillStyle = '#d9c597'; k.fillRect(0, 0, 108, 68); steps(14, 54, k, 14, 74, -1); k.fillStyle = '#98a2a7'; k.fillRect(74, 14, 34, 40); }))), h('h3', {}, tr('Floor below')), h('div', { class: 'tiles' }, tile('pass', tr('Go under'), icon((k) => { k.fillStyle = '#e8d7ae'; k.fillRect(0, 0, 108, 68); k.fillStyle = '#7d7f84'; k.fillRect(34, 18, 40, 32); steps(18, 50, k, 8, 36, 1); steps(18, 50, k, 72, 100, -1); k.strokeStyle = '#2a2430'; k.lineWidth = 2.5; k.setLineDash([6, 4]); k.strokeRect(34, 18, 40, 32); })), tile('stairs', tr('Stairs down'), icon((k) => { k.fillStyle = '#e8d7ae'; k.fillRect(0, 0, 108, 68); steps(12, 56, k, 22, 86, 1); })))],
    'Walls and doors': () => [h('h3', {}, tr('Walls')), h('div', { class: 'tiles' }, Object.entries(WALLS).map(([k, n]) => tile(`wall:${k}`, tr(n), swatch('wall', k, m.theme))), tile('slant', tr('Slanted corner'), icon((k) => { k.fillStyle = '#e8d7ae'; k.fillRect(0, 0, 108, 68); k.fillStyle = '#b98f63'; k.strokeStyle = '#4a3527'; k.lineWidth = 3; k.beginPath(); k.moveTo(0, 0); k.lineTo(84, 0); k.lineTo(30, 68); k.lineTo(0, 68); k.closePath(); k.fill(); k.stroke(); }))), h('h3', {}, tr('Doors and dividers')), h('div', { class: 'tiles' }, objects('Walls and doors'))],
    Cover: () => h('div', { class: 'tiles' }, objects('Cover')), Vehicles: () => h('div', { class: 'tiles' }, objects('Vehicles')),
    Details: () => [h('p', { class: 'soft' }, tr('Only for looks. Players walk over them.')), h('div', { class: 'tiles' }, tile('tag', tr('Name'), icon((k) => { k.fillStyle = '#e8d7ae'; k.fillRect(0, 0, 108, 68); k.fillStyle = '#2a1f1b'; k.font = `800 24px ${FONT}`; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(tr('Name'), 54, 36); })), objects('Details'))],
    'Spawns and sites': () => h('div', { class: 'tiles two2' }, tile('atk', THIS.atk[0], letter(tr('TR'), '#ff8a4c')), tile('def', THIS.def[0], letter(tr('CT'), '#5cc0ff')), tile('A', THIS.A[0], letter('A', '#ffb02e')), tile('B', THIS.B[0], letter('B', '#ffb02e'))),
  };
  /** What the next left click draws. */
  const inHand = () => {
    if (tool === 'select' || tool === 'erase') return h('div', { class: 'inhand' }, h('span', { class: 'bare' }, h('small', {}, tr('Left click')), h('b', {}, tool === 'select' ? tr('Selects') : tr('Erases'))));
    PICKS[home(tool)](); const pic = mine.pic!, [copy, k] = sheet(pic.width, pic.height); k.drawImage(pic, 0, 0); // the tile keeps its own picture
    const name = mode === 'floor' ? tr`Floor: ${mine.name}` : mode === 'wall' ? tr`Wall: ${mine.name}` : tool === 'tag' && word !== 'Name' ? tr`Name: ${word.replaceAll('|', ' ')}` : coat && coat !== '.' ? `${mine.name}: ${FLOORS[coat]}` : mine.name!;
    return h('div', { class: `inhand${picked ? ' picked' : ''}`, role: 'status' }, copy, h('span', {}, h('small', {}, tr('Left click draws')), h('b', { title: name }, name)));
  };
  // After picking something up, its tile comes into view.
  if (picked) requestAnimationFrame(() => { const t = document.querySelector('.shelf .tile[aria-pressed="true"]'), s = t?.closest('.shelf'); if (!t || !s || s.scrollHeight <= s.clientHeight) return; const a = t.getBoundingClientRect(), b = s.getBoundingClientRect(); if (a.top < b.top || a.bottom > b.bottom) s.scrollTop += a.top - b.top - (b.height - a.height) / 2; });
  const how = mode === 'floor' || mode === 'wall' ? (mode === 'floor' ? (z === 2 ? tr('Drag to lay a catwalk or a room above the ground.') : z ? tr('Drag to dig rooms and tunnels under the ground. The dashed lines show the ground above.') : tr('Drag to lay open floor. Dragging over existing floor changes its material.')) : z === 2 ? tr('Drag to take the upper floor away again.') : z ? tr('Drag to put walls back.') : tr('Drag to put walls back. Across the way into a passage, players still walk in underneath.')) : kind ? (PROP[kind].drop ? tr('Drag along the edge of high ground, or click on it. Players jump down there, but nobody gets back up.') : PROP[kind].sill ? tr('Click on a wall, or drag along it to make it wider. Players climb through. Up to high ground they need a climbing box below it.') : PROP[kind].cuts ? tr('Click on a wall, or drag along it to make the opening wider.') : PROP[kind].free ? tr('Click to place it, or drag to choose its size.') : tr('Click to place it. Drag its corners to resize it. R turns it.')) : THIS[tool][1];

  // --- Leaving, saving, checking ---
  const leave = () => { if (dirty && !confirm(tr('Leave without saving this map?'))) return; d = null; run++; x.show(); };
  const save = () => { const p = plain(m), done = bad.length ? p : layout(p); C.saveMap(x.c, done); forgetMap(m.id); x.save(); dirty = false; toast(bad.length ? tr('Saved as a draft. You can train on it once it is ready.') : tr('Map saved.')); x.show(); };
  const saveLive = async () => {
    if (bad.length) return toast(tr`Not ready yet: ${bad[0]}`); const to = live!, was = d, done = layout(plain(m)); saving = true; show();
    try { to.mark = (await S.change(to.id, done, to.mark)).mark; if (d === was) dirty = false; await S.refresh(x.c); forgetMap(m.id); x.save(); toast(tr('Saved. Every player has the new version.')); } catch (e) { toast((e as Error).message); } finally { saving = false; if (document.querySelector('.mapedit')) x.show(); }
  };
  const check = async () => {
    const id = ++run, say = (t: string) => { verdict = t; const el = document.querySelector('.verdict'); if (el) el.textContent = t; }, test = { ...layout(plain(m)), id: 'map:check', custom: true };
    let r = { atk: 0, rounds: 0 };
    const games = C.balance(test.id, 12);
    for (let i = 0; i < 12; i++) {
      // The draft is only in the pool while one test match runs.
      useMaps([test]); try { r = games.next().value ?? r; } finally { C.syncMaps(x.c); }
      if (id !== run) return;
      say(tr`Testing, match ${i + 1} of 12.`);
      await new Promise((ok) => setTimeout(ok, 10));
    }
    const p = Math.round(r.atk * 100); say(tr`Terrorists won ${p}% of ${r.rounds} rounds. ${p > 60 ? tr('Too easy for them: give the Counter-Terrorists cover, or make the ways in longer.') : p < 40 ? tr('Too hard for them: add cover on the way in, or another way in.') : tr('That is fair.')}`);
  };
  /** Changes the size of the map. What is already there stays in the upper left. */
  const resize = (w: number, k: number) => { w = Math.max(SIZE.minW, Math.min(SIZE.maxW, Math.round(w) || W)); k = Math.max(SIZE.minH, Math.min(SIZE.maxH, Math.round(k) || H)); if (w === W && k === H) return show(); change(() => {
    const cut = (s: string | undefined, empty: string) => s && Array.from({ length: w * k }, (_, i) => { const cx = i % w, cy = Math.floor(i / w); return cx > 0 && cy > 0 && cx < w - 1 && cy < k - 1 && cx < W && cy < H ? s[cy * W + cx] : empty; }).join(''), near = (q: Pt) => { q.x = Math.min(q.x, w - 1.5); q.y = Math.min(q.y, k - 1.5); };
    m.cells = cut(m.cells, WALL)!; m.under = cut(m.under, WALL); m.upper = cut(m.upper, WALL); for (const k of MATS) m[k] = cut(m[k], '.'); m.w = w; m.h = k; m.props = props.filter((p) => p.x < w - 0.5 && p.y < k - 0.5); m.labels = m.labels.filter((l) => l[1] < w && l[2] < k); near(m.atk); near(m.def); for (const s of ['A', 'B'] as const) { const q = m.sites[s]; q[0] = Math.max(0, Math.min(q[0], w - q[2] - 1)); q[1] = Math.max(0, Math.min(q[1], k - q[3] - 1)); }
    for (const l of ['A', 'M', 'B'] as const) for (const q of [...m.lanes[l], ...m.holds[l]]) near(q); sel = null; }); };
  const num = (label: string, v: number, lo: number, hi: number, step: number, fn: (v: number) => void) => h('label', {}, label, h('input', { type: 'number', value: Math.round(v * 100) / 100, min: lo, max: hi, step, onchange: (e: any) => { const n = +e.target.value; if (Number.isFinite(n) && e.target.value !== '') fn(Math.max(lo, Math.min(hi, n))); } }));
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { try { trace = { img: await createImageBitmap(file.files[0]), a: 0.5 }; show(); } catch { toast(tr('That picture could not be opened.')); } } });
  const tag = sel?.kind === 'tag' ? m.labels[sel.i] : null, lined = tag?.[0].replaceAll('|', ' / ');
  /** What an open window does where it is. */
  const through = (p: Prop) => {
    const a = build(m), on = doorway(p).free.map(([x, y]) => y * W + x).filter((c) => m.cells[c] === WALL || m.cells[c] === SLANT), beside = on.flatMap((c) => [1, -1, W, -W].map((o) => c + o)).filter((c) => a.open[c] && !on.includes(c));
    if (!on.length || !beside.some((c) => beside.some((q) => Math.abs((q % W) - (c % W)) > 1 || Math.abs(Math.floor(q / W) - Math.floor(c / W)) > 1))) return tr('This does nothing yet. Put it in a wall with open floor on both sides.');
    if (!a.rise || on.every((c) => a.rise![c] < 0.9)) return tr('Players jump through it, both ways.');
    return beside.some((c) => a.climb?.[c]) ? tr('Players climb in from the box, and jump out.') : beside.every((c) => a.rise![c] > 0.9) ? tr('Players walk through it from one side to the other.') : tr('Players can jump out of it. To get in from normal ground they need a climbing box right below it.');
  };
  const panel = chosen ? h('section', { class: 'card sel' }, h('h3', {}, tr(PROP[chosen.k].name)), h('div', { class: 'row' }, btn('⟲', () => undoable.turn(-15), { title: tr('Turn left'), 'aria-label': tr('Turn left') }), btn('⟳', () => undoable.turn(15), { title: tr('Turn right'), 'aria-label': tr('Turn right') }), num(tr('Angle'), chosen.a, 0, 359, PROP[chosen.k].cuts ? 90 : 5, (a) => adjust({ a: PROP[chosen.k].cuts ? (Math.round(a / 90) * 90) % 360 : a }))),
      h('div', { class: 'row' }, num(tr('Width'), chosen.w, ...limits(chosen.k).w, PROP[chosen.k].cuts ? 1 : 0.5, (w) => adjust({ w })), num(tr('Length'), chosen.h, ...limits(chosen.k).h, 0.5, (v) => adjust({ h: v }))),
      !PROP[chosen.k].free && h('label', { class: 'field' }, tr('Size'), h('input', { type: 'range', min: 50, max: 400, step: 5, value: Math.round((chosen.w / PROP[chosen.k].w) * 100), onchange: (e: any) => { const i = PROP[chosen.k], by = +e.target.value / 100; adjust({ w: Math.round(i.w * by * 100) / 100, h: Math.round(i.h * by * 100) / 100 }); } })),
      PROP[chosen.k].colours && h('div', { class: 'chips' }, PROP[chosen.k].sill && btn('', () => adjust({ c: undefined }), { style: `background:${WOOD}`, 'aria-label': tr('Wood'), 'aria-pressed': chosen.c === undefined }), PAINTS.map((c, i) => btn('', () => adjust({ c: i }), { style: `background:${c}`, 'aria-label': tr`Colour ${i + 1}`, 'aria-pressed': chosen.c === i }))),
      h('small', { class: 'soft' }, PROP[chosen.k].drop ? (edges(m.cells, W, chosen, build(m).open).some(Boolean) ? tr('Players jump down here, but nobody gets back up.') : tr('This does nothing yet. Move it to an edge where high ground meets normal ground, with nothing standing in the way.')) : PROP[chosen.k].walk === undefined ? tr('Only for looks.') : PROP[chosen.k].sill ? `${through(chosen)}${leaves(chosen).leaf ? tr(' The shutters work like a wall.') : ''}` : PROP[chosen.k].cuts ? (chosen.k === 'window' ? tr('Seen and shot through, but nobody walks through.') : chosen.k === 'gate' ? tr('Both leaves work like a wall. Players walk, see and shoot through the gap between them.') : tr('Nobody sees through it until a player walks up and pushes it open.')) : PROP[chosen.k].climb ? tr('Players jump onto it to get up to high ground or a catwalk. It has to touch the edge.') : PROP[chosen.k].sight ? tr('Low: players see and shoot over it.') : tr('Tall: hides players behind it.')),
      h('div', { class: 'row' }, btn(tr('Duplicate'), () => undoable.copy()), btn(tr('Delete'), () => undoable.remove())))
    : tag ? h('section', { class: 'card sel' }, h('h3', {}, tr('Name on the map')), h('input', { class: 'tagname', value: lined, maxlength: 40, 'aria-label': tr('Name on the map'), onchange: (e: any) => { const v = e.target.value.split('/').map((s: string) => s.trim()).filter(Boolean).join('|').slice(0, 40), i = sel!.i; if (v) change(() => { m.labels[i][0] = v; }); } }), h('small', { class: 'soft' }, tr('A slash starts a new line.')), h('div', { class: 'row' }, btn(tr('Delete'), () => undoable.remove()))) : null;

  const now = inHand(); // before the shelf, which takes the pictures over
  return h('div', { class: 'mapedit' }, head(m.name, `${live ? tr('This is an official map. Saving changes it for every player. ') : ''}${dirty ? tr('Unsaved changes.') : live ? '' : tr('Saved.')}`, btn(tr('Back to maps'), leave), btn(tr('Undo'), () => undoable.undo(), { disabled: !hist.canUndo }), btn(tr('Redo'), () => undoable.redo(), { disabled: !hist.canRedo }), live ? btn(saving ? tr('Saving') : tr('Save for everyone'), () => void saveLive(), { class: 'go', disabled: saving }) : btn(tr('Save map'), save, { class: 'go' })),
    h('div', { class: 'bench' },
      h('aside', { class: 'card kit' }, now, h('div', { class: 'tabs' }, TABS.map((t) => btn(tr(t), () => { tab = t; show(); }, { 'aria-pressed': t === tab }))), h('div', { class: 'shelf', 'data-tab': tab }, PICKS[tab]())),
      h('div', { class: 'table2' }, h('div', { class: 'row tools2' }, h('div', { class: 'seg' }, ([[tr('Upper'), 2, tr('Work on the floor above the ground')], [tr('Ground'), 0, tr('Work on the ground')], [tr('Under'), 1, tr('Work on the floor below the ground')]] as const).map(([n, i, title]) => btn(n, () => { z = i; if ((ONLY[tool] ?? z) !== z) tool = 'select'; sel = null; show(); }, { 'aria-pressed': z === i, title }))),
          h('div', { class: 'seg' }, (['select', 'erase'] as const).map((t) => btn(THIS[t][0], () => pickTool(t), { 'aria-pressed': tool === t }))),
          brush && tool !== 'slant' && h('div', { class: 'seg' }, btn(tr('Box'), () => { box = true; show(); }, { 'aria-pressed': box }), btn(tr('Brush'), () => { box = false; show(); }, { 'aria-pressed': !box })), brush && !box && tool !== 'slant' && choose([1, 2, 3, 4, 5, 7].map((n) => [String(n), tr`${n} wide`]), String(size), (v) => { size = +v; show(); }, tr('Width')),
          h('span', { class: 'gap' }), btn(tr('Grid'), () => { grid = !grid; show(); }, { 'aria-pressed': grid }), btn('−', () => zoom(1 / 1.4), { 'aria-label': tr('Zoom out') }), btn('+', () => zoom(1.4), { 'aria-label': tr('Zoom in') }), btn(tr('Whole map'), () => { view = { x: 0.5, y: 0.5, k: 1 }; draw(); })),
        canvas, h('p', { class: 'soft hint' }, how, h('small', {}, tr('Right click anything on the map to pick it up, then left click to draw more of it. Wheel zooms. Middle button moves around. R turns, Delete removes, Ctrl+D copies, Ctrl+Z undoes.')))),
      h('aside', { class: 'side2' }, panel, h('section', { class: 'card' },
        h('h3', {}, tr('Ready to play?')), bad.length ? h('ul', { class: 'warn' }, bad.map((b) => h('li', {}, b))) : [h('p', {}, tr('Yes. ')), btn(tr('Check if it is fair'), check)], h('p', { class: 'verdict', role: 'status' }, verdict)),
        h('section', { class: 'card' }, h('h3', {}, tr('Map')), h('label', { class: 'field' }, tr('Name'), h('input', { value: m.name, maxlength: 24, onchange: (e: any) => { const v = e.target.value.trim(); if (v) change(() => { m.name = v; }); } })), h('label', { class: 'field' }, tr('Description'), h('input', { value: m.about, maxlength: 90, onchange: (e: any) => change(() => { m.about = e.target.value.trim(); }) })),
          h('div', { class: 'field' }, tr('Look'), choose(THEMES.map((t) => [t, tr(THEME_NAME[t])]), m.theme, (v) => change(() => { m.theme = v as Theme; }), tr('Look'))), h('div', { class: 'row' }, num(tr('Width'), W, SIZE.minW, SIZE.maxW, 1, (v) => resize(v, H)), num(tr('Height'), H, SIZE.minH, SIZE.maxH, 1, (v) => resize(W, v))),
          btn(tr('Clear everything'), () => { if (confirm(tr('Fill the whole map with wall and remove every object?'))) change(() => { m.cells = m.under = m.upper = WALL.repeat(W * H); m.mat = m.underMat = m.upMat = undefined; m.props = []; m.labels = []; sel = null; }); })),
        h('section', { class: 'card' }, h('h3', {}, tr('Trace a picture')), file, trace ? [h('label', { class: 'field' }, tr('How strong'), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: trace.a, oninput: (e: any) => { trace!.a = +e.target.value; draw(); } })), h('div', { class: 'row' }, btn(tr('Fit map to it'), () => resize(W, (W * trace!.img.height) / trace!.img.width)), btn(tr('Remove'), () => { trace = null; show(); }))] : [h('p', { class: 'soft' }, tr('Lay a picture over the map and draw along it. It is not saved.')), btn(tr('Choose a picture'), () => file.click())]))));
}

addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement; if (!d || !document.querySelector('.mapedit') || t.matches('input, select, textarea')) return;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, move = ({ arrowleft: [-0.5, 0], arrowright: [0.5, 0], arrowup: [0, -0.5], arrowdown: [0, 0.5] } as Record<string, [number, number]>)[k];
  const act = ctrl ? (k === 'z' ? (e.shiftKey ? undoable.redo : undoable.undo) : k === 'y' ? undoable.redo : k === 'd' ? undoable.copy : null) : k === 'r' ? () => undoable.turn(e.shiftKey ? 15 : 45) : k === 'delete' || k === 'backspace' ? undoable.remove : k === 'escape' ? undoable.stop : move && sel ? () => undoable.nudge(...move) : null;
  if (act) { e.preventDefault(); act(); }
});
