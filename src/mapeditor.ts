// Map editor: draw floor, walls and cover, place sites and starts, and check the result is fair.
import { ARENA, ARENAS, MH, MW, THEMES, autoLayout, build, dist, problems, type ArenaDef, type Lane, type Pt, type Rect, type Theme } from './engine/maps.ts';
import { useMaps } from './engine/types.ts';
import * as C from './engine/career.ts';
import { FONT, PX, THEME_NAME, VH, VW, forgetMap, mapImage, paintMap, round } from './art.ts';
import { History, btn, cellAt, choose, h, head, toast, type Ctx, type Kid } from './ui.ts';

type Tool = 'floor' | 'wall' | 'cover' | 'A' | 'B' | 'atk' | 'def' | 'holdA' | 'holdM' | 'holdB';
interface Draft extends ArenaDef { on: boolean; manual: Partial<Record<Lane, Pt[]>> }
const TOOLS: [Tool, string, string][] = [['floor', 'Floor', 'Drag to carve out rooms and corridors.'], ['wall', 'Wall', 'Drag to fill space back in.'], ['cover', 'Cover', 'Drag to place crates or containers.'], ['A', 'Site A', 'Drag a rectangle for site A.'], ['B', 'Site B', 'Drag a rectangle for site B.'], ['atk', 'Attack start', 'Click where attackers begin.'], ['def', 'Defence start', 'Click where defenders begin.'], ['holdA', 'Hold A', 'Optional. Click to add or remove a defensive spot for A.'], ['holdM', 'Hold middle', 'Optional. Click to add or remove a defensive spot in the middle.'], ['holdB', 'Hold B', 'Optional. Click to add or remove a defensive spot for B.']];
let d: Draft | null = null, tool: Tool = 'floor', size = 3, box = true, hist = new History(), dirty = false, verdict = '', run = 0;

const thumb = (a: ArenaDef) => { const c = h('canvas', { width: 480, height: 300, 'aria-hidden': 'true' }); c.getContext('2d')!.drawImage(ARENA.has(a.id) ? mapImage(ARENA.get(a.id)!) : paintMap(a), 0, 0, 480, 300); return c; };
const edit = (a: ArenaDef, on: boolean, manual = structuredClone(a.holds)) => { const { open: _, ...plain } = structuredClone(a) as any; d = { ...plain, on, manual }; hist = new History(); dirty = false; verdict = ''; };
const fresh = (c: Ctx['c']): ArenaDef => {
  const cells = new Uint8Array(MW * MH), fill = ([x, y, w, h]: Rect, v: number) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) cells[j * MW + i] = v; };
  for (const r of [[3, 14, 10, 12], [50, 14, 11, 12], [22, 3, 18, 12], [22, 25, 18, 12], [13, 17, 37, 6], [7, 6, 15, 5], [7, 6, 5, 9], [7, 29, 15, 5], [7, 25, 5, 9], [40, 6, 15, 5], [51, 6, 5, 9], [40, 29, 15, 5], [51, 25, 5, 9], [29, 14, 5, 12]] as Rect[]) fill(r, 1);
  for (const r of [[29, 7, 4, 2], [29, 31, 4, 2], [24, 19, 2, 2], [38, 19, 2, 2]] as Rect[]) fill(r, 2);
  return autoLayout({ id: `map:${c.nextId++}`, name: 'New map', about: 'A map of your own.', theme: 'desert', cells: cells.join(''), sites: { A: [27, 5, 8, 7], B: [27, 28, 8, 7] }, atk: { x: 7.5, y: 20.5 }, def: { x: 51.5, y: 20.5 }, lanes: { A: [], M: [], B: [] }, holds: { A: [], M: [], B: [] }, labels: [], custom: true });
};

export function mapsPage(x: Ctx): Kid {
  if (d) return editor(x, d);
  const { c } = x, copy = (a: ArenaDef) => { edit({ ...a, id: `map:${c.nextId++}`, name: `${a.name} copy`.slice(0, 24), custom: true }, true); dirty = true; x.show(); };
  return [head('Maps', 'Maps switched on join the ban phase, practice and tactics. The four originals are always in.', btn('New map', () => { edit(fresh(c), true, {} as any); dirty = true; x.show(); }, { class: 'go' })),
    h('div', { class: 'maps' }, [...ARENAS.filter((a) => !a.custom).map((a) => ({ a: a as ArenaDef, on: true })), ...c.custom.map((a) => ({ a: a as ArenaDef, on: a.on }))].map(({ a, on }) => {
      const bad = a.custom ? problems(a) : [];
      return h('div', { class: 'card mapcard' }, thumb(a), h('b', {}, a.name), h('small', {}, bad[0] ?? (a.custom ? (on ? 'In matches' : 'Switched off') : 'Original map')),
        h('div', { class: 'row' }, a.custom ? [btn('Edit', () => { edit(a, on); x.show(); }), btn(on ? 'Switch off' : 'Switch on', () => { C.saveMap(c, plain(a), !on); x.save(); x.show(); }), btn('Copy', () => copy(a)), btn('Delete', () => { if (!confirm(`Delete ${a.name} and its tactics?`)) return; C.deleteMap(c, a.id); forgetMap(a.id); x.save(); x.show(); })] : btn('Copy and edit', () => copy(a))));
    }))];
}
const plain = (a: ArenaDef): ArenaDef => { const { on: _, manual: _m, open: _o, ...r } = structuredClone(a) as any; return r; };

function editor(x: Ctx, m: Draft): Kid {
  const canvas = h('canvas', { width: VW, height: VH, 'aria-label': `Editing ${m.name}` }) as HTMLCanvasElement, g = canvas.getContext('2d')!;
  let base = paintMap({ ...m, labels: m.labels }), cells = Uint8Array.from(m.cells, Number), from: Pt | null = null, last: Pt | null = null, to: Pt | null = null;
  const brush = tool === 'floor' || tool === 'wall' || tool === 'cover', value = tool === 'floor' ? 1 : tool === 'cover' ? 2 : 0, bad = problems(m);
  const rect = (a: Pt, b: Pt): Rect => { const x0 = Math.floor(Math.min(a.x, b.x)), y0 = Math.floor(Math.min(a.y, b.y)); return [x0, y0, Math.floor(Math.max(a.x, b.x)) - x0 + 1, Math.floor(Math.max(a.y, b.y)) - y0 + 1]; };
  const put = (cx: number, cy: number) => { if (cx > 0 && cy > 0 && cx < MW - 1 && cy < MH - 1) cells[cy * MW + cx] = value; };
  const draw = () => {
    g.globalAlpha = 1; g.drawImage(base, 0, 0);
    const now = m.cells; for (let i = 0; i < cells.length; i++) if (cells[i] !== +now[i]) { g.fillStyle = ['#20222f', '#e7dcc2', '#c4813c'][cells[i]]; g.fillRect((i % MW) * PX, Math.floor(i / MW) * PX, PX, PX); }
    g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 1; g.beginPath(); for (let i = 0; i <= MW; i += 2) { g.moveTo(i * PX, 0); g.lineTo(i * PX, VH); } for (let i = 0; i <= MH; i += 2) { g.moveTo(0, i * PX); g.lineTo(VW, i * PX); } g.stroke();
    if (!bad.length) for (const [l, col] of [['A', '#ff5a3c'], ['M', '#ffd25a'], ['B', '#3f9dff']] as const) { g.strokeStyle = col; g.globalAlpha = 0.75; g.lineWidth = 3; g.setLineDash([9, 8]); g.beginPath(); g.moveTo(m.atk.x * PX, m.atk.y * PX); for (const q of m.lanes[l]) g.lineTo(q.x * PX, q.y * PX); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [l, col] of [['A', '#ff5a3c'], ['M', '#ffd25a'], ['B', '#3f9dff']] as const) { const own = m.manual[l] ?? []; for (const q of m.holds[l]) { const fixed = own.some((k) => dist(k, q) < 0.8); g.fillStyle = fixed ? col : '#12131c'; g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.arc(q.x * PX, q.y * PX, 9, 0, 7); g.fill(); g.stroke(); } }
    for (const [q, t, col] of [[m.atk, 'ATTACK', '#ff8a4c'], [m.def, 'DEFENCE', '#5cc0ff']] as const) { g.fillStyle = '#12131ce0'; round(g, q.x * PX - 42, q.y * PX - 14, 84, 28, 6); g.fill(); g.strokeStyle = col; g.lineWidth = 3; g.stroke(); g.fillStyle = '#fff'; g.font = `800 15px ${FONT}`; g.fillText(t, q.x * PX, q.y * PX + 1); }
    if (from && to && (!brush || box)) { const [a, b, w, k] = rect(from, to); g.strokeStyle = '#fff'; g.lineWidth = 3; g.setLineDash([8, 6]); g.strokeRect(a * PX, b * PX, w * PX, k * PX); g.setLineDash([]); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(a * PX, b * PX, w * PX, k * PX); }
  };
  const change = (fn: () => void) => { hist.mark(m); fn(); refit(); };
  const refit = () => { dirty = true; verdict = ''; run++; if (!problems(m).length) Object.assign(m, autoLayout(m, m.manual)); x.show(); };
  const swap = (n: Draft | null) => { if (n) { d = n; dirty = true; verdict = ''; run++; x.show(); } };
  const stroke = (a: Pt, b: Pt) => { const n = Math.max(1, Math.ceil(dist(a, b) * 2)), r = Math.floor(size / 2); for (let i = 0; i <= n; i++) { const cx = Math.floor(a.x + ((b.x - a.x) * i) / n), cy = Math.floor(a.y + ((b.y - a.y) * i) / n); for (let q = 0; q < size; q++) for (let k = 0; k < size; k++) put(cx - r + k, cy - r + q); } };
  canvas.onpointerdown = (e) => {
    const q = cellAt(canvas, e), mid = { x: Math.floor(q.x) + 0.5, y: Math.floor(q.y) + 0.5 };
    if (tool === 'atk' || tool === 'def') return change(() => { m[tool as 'atk' | 'def'] = mid; });
    if (tool.startsWith('hold')) { const l = tool.slice(4) as Lane; if (!build(m).open[Math.floor(q.y) * MW + Math.floor(q.x)]) return toast('Defensive spots go on open floor.'); return change(() => { const own = m.manual[l] ?? [], kept = own.filter((k) => dist(k, mid) > 1.2); m.manual[l] = kept.length < own.length ? kept : [...own, mid].slice(-4); }); }
    canvas.setPointerCapture(e.pointerId); from = last = to = q; if (brush && !box) stroke(q, q); draw();
  };
  canvas.onpointermove = (e) => { if (!from) return; const q = cellAt(canvas, e); if (brush && !box) stroke(last!, q); last = to = q; draw(); };
  canvas.onpointerup = () => {
    if (!from || !to) return; const r = rect(from, to);
    if (brush) { if (box) for (let j = 0; j < r[3]; j++) for (let i = 0; i < r[2]; i++) put(r[0] + i, r[1] + j); change(() => { m.cells = cells.join(''); }); }
    else { from = null; if (r[2] < 4 || r[3] < 4 || r[2] > 16 || r[3] > 16) { draw(); return toast('A site must be between 4 and 16 cells on each side.'); } change(() => { m.sites[tool as 'A' | 'B'] = r; }); }
  };
  draw();
  const leave = () => { if (dirty && !confirm('Leave without saving this map?')) return; d = null; run++; x.show(); };
  const save = () => { C.saveMap(x.c, plain(m), m.on); forgetMap(m.id); x.save(); dirty = false; toast(bad.length ? 'Saved as a draft. It joins matches once it is ready.' : 'Map saved.'); x.show(); };
  const check = async () => {
    const id = ++run, out = document.querySelector('.verdict'), test = { ...plain(m), id: 'map:check', custom: true };
    let r = { atk: 0, rounds: 0 };
    const games = C.balance(test.id, 12);
    for (let i = 0; i < 12; i++) {
      // The draft is only in the pool while one test match runs.
      useMaps([test]); try { r = games.next().value ?? r; } finally { C.syncMaps(x.c); }
      if (id !== run) return;
      if (out) out.textContent = `Testing, match ${i + 1} of 12.`;
      await new Promise((ok) => setTimeout(ok, 10));
    }
    const p = Math.round(r.atk * 100); verdict = `Attackers won ${p}% of ${r.rounds} rounds. ${p > 60 ? 'Too easy to attack: add cover for defenders or lengthen the routes.' : p < 40 ? 'Too hard to attack: add cover on the way in or another route.' : 'That is fair.'}`; x.show();
  };
  return [head(m.name, dirty ? 'Unsaved changes.' : 'Saved.', btn('Back to maps', leave), btn('Undo', () => swap(hist.undo(m)), { disabled: !hist.canUndo }), btn('Redo', () => swap(hist.redo(m)), { disabled: !hist.canRedo }), btn('Save map', save, { class: 'go' })),
    h('div', { class: 'edit' }, h('div', {}, h('div', { class: 'row tools2' }, TOOLS.map(([k, n]) => btn(n, () => { tool = k; x.show(); }, { 'aria-pressed': k === tool }))), h('div', { class: 'stage' }, canvas), h('p', { class: 'soft hint' }, TOOLS.find((t) => t[0] === tool)![2])),
      h('aside', { class: 'card' }, brush && h('div', { class: 'field' }, 'Draw with', h('div', { class: 'row' }, btn('Rectangle', () => { box = true; x.show(); }, { 'aria-pressed': box }), btn('Brush', () => { box = false; x.show(); }, { 'aria-pressed': !box }), !box && choose([1, 2, 3, 5].map((n) => [String(n), `${n} wide`]), String(size), (v) => { size = +v; x.show(); }, 'Brush size'))),
        h('label', { class: 'field' }, 'Name', h('input', { value: m.name, maxlength: 24, onchange: (e: any) => { const v = e.target.value.trim(); if (v) change(() => { m.name = v; }); } })), h('label', { class: 'field' }, 'Description', h('input', { value: m.about, maxlength: 90, onchange: (e: any) => change(() => { m.about = e.target.value.trim(); }) })),
        h('div', { class: 'field' }, 'Look', choose(THEMES.map((t) => [t, THEME_NAME[t]]), m.theme, (v) => change(() => { m.theme = v as Theme; }), 'Look')),
        h('h2', {}, 'Ready to play?'), bad.length ? h('ul', { class: 'warn' }, bad.map((b) => h('li', {}, b))) : [h('p', {}, 'Yes. Attack routes and any missing defensive spots are worked out for you.'), h('br'), btn('Check if it is fair', check)], h('p', { class: 'verdict', role: 'status' }, verdict)))];
}
