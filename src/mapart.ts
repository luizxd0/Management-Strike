// Maps painted by code: floors, walls, materials, objects, and the floor below.
import { FONT, PX, canvas, fade, hash, noise, rgb, round, tint } from './art.ts';
import { drawProp, layer } from './propart.ts';
import { HIGH, STAIRS, build, passages, sills, siteFloor, tuck, type Arena, type ArenaDef, type Theme } from './engine/maps.ts';
import { PROP, footprint, type Prop } from './engine/props.ts';
import mirage from './engine/arenas/mirage.json' with { type: 'json' };
import mirageOutline from './engine/arenas/mirage-outline.json' with { type: 'json' };

type G = CanvasRenderingContext2D;
/** The size of a map's picture. */
export const pixels = (a: { w?: number; h?: number }) => ({ w: (a.w ?? 64) * PX, h: (a.h ?? 40) * PX });

interface Look { floor: string; pave: string; roof: string; face: string; crate: string; shade: string; light: string; paving: 'slab' | 'plate' | 'cobble' | 'asphalt' | 'grid';
  /** Walls drawn from straight above: a pale edge between dark lines, instead of a lit front. */ trim?: string; line?: string }
export const LOOKS: Record<Theme, Look> = {
  desert: { floor: '#d9bd8b', pave: '#cfae78', roof: '#b98a5b', face: '#8a5a38', crate: '#a8743f', shade: '#3a2338', light: '#ffe2a6', paving: 'slab' },
  plant: { floor: '#9aa9b0', pave: '#8b9ba3', roof: '#4d6673', face: '#2f434e', crate: '#d08a34', shade: '#101c2c', light: '#dff2ff', paving: 'plate' },
  village: { floor: '#b8ab95', pave: '#a5977f', roof: '#a8533a', face: '#e0d2b8', crate: '#7d5a38', shade: '#26203a', light: '#fff0cc', paving: 'cobble' },
  yard: { floor: '#83858c', pave: '#777981', roof: '#5b5f70', face: '#3b3e4d', crate: '#b4472f', shade: '#141526', light: '#ffe9d0', paving: 'asphalt' },
  snow: { floor: '#dfe8ee', pave: '#cfdbe4', roof: '#f4f8fa', face: '#6d5647', crate: '#7a5a3e', shade: '#2a3d5c', light: '#ffffff', paving: 'slab' },
  sunny: { floor: '#f1e0b8', pave: '#e6d2a4', roof: '#cd9f6d', face: '#a87548', crate: '#a9713d', shade: '#4d3022', light: '#fff3d6', paving: 'grid', trim: '#efe2c8', line: '#4a3527' },
  facility: { floor: '#c6cbcc', pave: '#b7bdbf', roof: '#6d8291', face: '#475966', crate: '#c58c39', shade: '#17222c', light: '#f2fbff', paving: 'plate', trim: '#e9eef0', line: '#25323c' },
  night: { floor: '#4a5068', pave: '#42475e', roof: '#2b2f45', face: '#1a1d2e', crate: '#57708a', shade: '#05060f', light: '#8fb4ff', paving: 'asphalt' },
};
export const THEME_NAME: Record<Theme, string> = { desert: 'Desert town', plant: 'Cold plant', village: 'Tiled village', yard: 'Container yard', snow: 'Snow', night: 'Night', sunny: 'Sunny town', facility: 'Power plant' };

/** Grainy surfaces take a while to make, so the last few are kept. */
const textures = new Map<string, HTMLCanvasElement>();
function texture(base: string, seed: number, strength: number, grain: number, w: number, h: number): HTMLCanvasElement {
  const key = [base, seed, strength, grain, w, h].join(), old = textures.get(key); if (old) return old;
  const [c, g] = canvas(w, h), img = g.createImageData(w, h), [r, gr, b] = rgb(base);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const v = ((noise(x / 70, y / 70, seed) - 0.5) * 1.1 + (noise(x / 19, y / 19, seed + 1) - 0.5) * 0.7 + (noise(x / 5, y / 5, seed + 2) - 0.5) * 0.35) * strength + (hash(x, y, seed + 3) - 0.5) * grain;
    img.data[i] = r + v; img.data[i + 1] = gr + v * 0.97; img.data[i + 2] = b + v * 0.9; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); if (textures.size > 24) textures.delete(textures.keys().next().value!); textures.set(key, c);
  return c;
}

/** Greedy rectangles over one cell value, so cover drawn cell by cell still becomes whole crates. */
export function blocks(cells: string, v: string, MW: number, MH: number): [number, number, number, number][] {
  const done = new Uint8Array(MW * MH), out: [number, number, number, number][] = [], is = (x: number, y: number) => x < MW && y < MH && cells[y * MW + x] === v && !done[y * MW + x];
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (is(x, y)) {
    let w = 1, h = 1;
    while (w < 6 && is(x + w, y)) w++;
    while (h < 6 && Array.from({ length: w }, (_, i) => is(x + i, y + h)).every(Boolean)) h++;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) done[(y + j) * MW + x + i] = 1;
    out.push([x, y, w, h]);
  }
  return out;
}

function paving(g: G, a: ArenaDef, L: Look) {
  const seed = a.id.length, { w: VW, h: VH } = pixels(a);
  if (L.paving === 'cobble') {
    for (let y = 0; y < VH; y += 8) for (let x = (y / 8) % 2 ? -5 : 0; x < VW; x += 11) { const n = hash(x, y, seed); g.fillStyle = n > 0.5 ? `rgba(255,250,235,${(n - 0.5) * 0.28})` : `rgba(40,30,40,${(0.5 - n) * 0.24})`; round(g, x + 0.7, y + 0.7, 9.4, 6.6, 2.5); g.fill(); }
    g.strokeStyle = 'rgba(40,30,40,.12)';
  } else if (L.paving === 'grid') { // large pale tiles, a few of them worn
    const s = 2 * PX; for (let y = 0; y < VH; y += s) for (let x = 0; x < VW; x += s) { const n = hash(x, y, seed); if (n > 0.72) { g.fillStyle = fade(n > 0.86 ? '#ffffff' : L.shade, n > 0.86 ? 0.13 : 0.045); g.fillRect(x, y, s, s); } }
    g.strokeStyle = fade(L.shade, 0.13); g.lineWidth = 1.3; g.beginPath(); for (let x = 0; x <= VW; x += s) { g.moveTo(x, 0); g.lineTo(x, VH); } for (let y = 0; y <= VH; y += s) { g.moveTo(0, y); g.lineTo(VW, y); } g.stroke();
  } else if (L.paving === 'asphalt') {
    for (let i = 0; i < 46; i++) { let x = hash(i, 1, seed) * VW, y = hash(i, 2, seed) * VH, d = hash(i, 3, seed) * 6; g.strokeStyle = 'rgba(15,15,25,.28)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) { d += (hash(i, k + 5, seed) - 0.5) * 1.5; g.lineTo((x += Math.cos(d) * 11), (y += Math.sin(d) * 11)); } g.stroke(); }
    g.strokeStyle = 'rgba(245,214,96,.42)'; g.lineWidth = 3; g.setLineDash([26, 22]);
    for (const y of [5.2, 34.8]) { g.beginPath(); g.moveTo(0, y * PX); g.lineTo(VW, y * PX); g.stroke(); } g.setLineDash([]);
  } else {
    const s = L.paving === 'plate' ? 4 * PX : 2.5 * PX;
    for (let y = 0; y < VH; y += s) for (let x = (Math.round(y / s) % 2 && L.paving === 'slab') ? -s / 2 : 0; x < VW; x += s) {
      const n = hash(x, y, seed);
      if (L.paving === 'slab' && noise(x / 260, y / 260, 4) < 0.42) continue; // drifts of sand or snow hide some slabs
      g.fillStyle = fade(n > 0.5 ? '#ffffff' : L.shade, Math.abs(n - 0.5) * 0.16); round(g, x + 1.5, y + 1.5, s - 3, s - 3, 3); g.fill();
      g.strokeStyle = fade(L.shade, 0.17); g.lineWidth = 1.4; g.stroke();
      if (L.paving === 'plate') { g.fillStyle = fade(L.shade, 0.25); for (const [i, j] of [[8, 8], [s - 8, 8], [8, s - 8], [s - 8, s - 8]]) { g.beginPath(); g.arc(x + i, y + j, 1.8, 0, 7); g.fill(); } }
    }
  }
  for (let i = 0; i < 90; i++) { // stains and scuffs
    const x = hash(i, 11, seed) * VW, y = hash(i, 12, seed) * VH, r = 8 + hash(i, 13, seed) * 34, k = g.createRadialGradient(x, y, 0, x, y, r);
    k.addColorStop(0, fade(L.shade, 0.13)); k.addColorStop(1, fade(L.shade, 0)); g.fillStyle = k; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function crate(g: G, L: Look, theme: Theme, x: number, y: number, w: number, h: number) {
  const X = x * PX, Y = y * PX, W = w * PX, H = h * PX, lift = 9, n = hash(x, y, 3), metal = theme === 'yard' || theme === 'night' || theme === 'plant';
  const base = metal ? [L.crate, '#2f6d8c', '#4d7a55', '#c79a2e'][Math.floor(n * 4)] : tint(L.crate, (n - 0.5) * 0.24);
  g.fillStyle = tint(base, -0.55); round(g, X + 1, Y + 2 - lift + 6, W - 2, H + lift - 8, 3); g.fill();
  g.fillStyle = tint(base, -0.38); g.fillRect(X + 2, Y + H - lift - 2, W - 4, lift + 1);
  const top = g.createLinearGradient(X, Y - lift, X + W, Y + H - lift); top.addColorStop(0, tint(base, 0.24)); top.addColorStop(1, tint(base, -0.08));
  g.fillStyle = top; round(g, X + 1, Y - lift + 1, W - 2, H - 2, 3); g.fill();
  g.save(); g.clip();
  if (metal) { const v = h > w; for (let i = 6; i < (v ? H : W); i += 7) { g.fillStyle = i % 2 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.13)'; if (v) g.fillRect(X, Y - lift + i, W, 3); else g.fillRect(X + i, Y - lift, 3, H); } g.fillStyle = 'rgba(110,60,30,.2)'; g.beginPath(); g.arc(X + W * n, Y + H * 0.8 - lift, 13, 0, 7); g.fill(); }
  else { for (let i = 0; i < W; i += 9) { g.fillStyle = `rgba(30,15,10,${0.1 + hash(i, x, y) * 0.12})`; g.fillRect(X + i, Y - lift, 1.5, H); } g.strokeStyle = tint(base, -0.3); g.lineWidth = 5; g.strokeRect(X + 3.5, Y - lift + 3.5, W - 7, H - 7); g.beginPath(); g.moveTo(X + 5, Y - lift + 5); g.lineTo(X + W - 5, Y + H - lift - 5); g.stroke(); g.fillStyle = '#e9d9b0'; for (const [i, j] of [[5, 5], [W - 6, 5], [5, H - 6], [W - 6, H - 6]]) g.fillRect(X + i, Y - lift + j, 1.6, 1.6); }
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(X + 3, Y - lift + 1.5); g.lineTo(X + W - 3, Y - lift + 1.5); g.stroke();
}

function roofs(g: G, a: ArenaDef, L: Look, mat?: string) {
  const MW = a.w ?? 64, MH = a.h ?? 40, { w: VW, h: VH } = pixels(a), wall = (x: number, y: number) => x < 0 || y < 0 || x >= MW || y >= MH || a.cells[y * MW + x] === '0', face = 15;
  const [m, mg] = canvas(VW, VH);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (wall(x, y)) { mg.fillStyle = '#000'; mg.fillRect(x * PX, y * PX, PX, PX); }
  mg.globalCompositeOperation = 'source-in'; mg.drawImage(texture(L.roof, 40 + a.id.length, 34, 11, VW / 2, VH / 2), 0, 0, VW, VH); mg.globalCompositeOperation = 'source-atop';
  if (a.theme === 'village') for (let y = 0; y < VH; y += 9) for (let x = (y / 9) % 2 ? -6 : 0; x < VW; x += 12) { const n = hash(x, y, 8); mg.fillStyle = n > 0.5 ? `rgba(255,190,140,${(n - 0.5) * 0.4})` : `rgba(50,10,20,${(0.5 - n) * 0.4})`; round(mg, x, y, 11, 10, [0, 0, 5, 5] as any); mg.fill(); mg.fillStyle = 'rgba(40,10,20,.25)'; mg.fillRect(x, y + 8, 11, 1.5); }
  else if (a.theme !== 'snow') { mg.strokeStyle = fade(L.shade, 0.2); mg.lineWidth = 1.5; for (let x = 0; x < VW; x += PX * 3) { mg.beginPath(); mg.moveTo(x, 0); mg.lineTo(x, VH); mg.stroke(); } for (let y = 0; y < VH; y += PX * 4) { mg.beginPath(); mg.moveTo(0, y); mg.lineTo(VW, y); mg.stroke(); } }
  materials(mg, a, L, mat, WALL_ART, (c) => c === '0' || c === '3');
  g.drawImage(m, 0, 0);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (wall(x, y)) {
    const X = x * PX, Y = y * PX;
    if (!wall(x, y + 1)) { // the lit front of a building
      const k = g.createLinearGradient(0, Y + PX - face, 0, Y + PX); k.addColorStop(0, tint(L.face, 0.16)); k.addColorStop(1, tint(L.face, -0.3)); g.fillStyle = k; g.fillRect(X, Y + PX - face, PX, face);
      if (hash(x, y, 21) > 0.62 && wall(x - 1, y) && wall(x + 1, y)) { g.fillStyle = a.theme === 'night' ? '#ffd27a' : tint(L.shade, 0.12); g.fillRect(X + 7, Y + PX - face + 4, 10, 7); g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(X + 7, Y + PX - face + 4, 10, 1.4); }
      g.fillStyle = 'rgba(255,255,255,.34)'; g.fillRect(X, Y + PX - face - 2, PX, 2);
    }
    g.fillStyle = 'rgba(255,255,255,.26)'; if (!wall(x, y - 1)) g.fillRect(X, Y, PX, 2.5); if (!wall(x - 1, y)) g.fillRect(X, Y, 2.5, PX);
    g.fillStyle = fade(L.shade, 0.4); if (!wall(x + 1, y)) g.fillRect(X + PX - 2.5, Y, 2.5, PX);
  }
  // Rooftop clutter, only where there is plenty of roof around it.
  for (let y = 2; y < MH - 2; y += 2) for (let x = 2; x < MW - 2; x += 2) {
    const n = hash(x, y, 31);
    if (n < 0.8) continue;
    let deep = true; for (let j = -1; j <= 2; j++) for (let i = -1; i <= 2; i++) if (!wall(x + i, y + j)) deep = false;
    if (!deep) continue;
    const X = x * PX, Y = y * PX, k = Math.floor((n - 0.8) * 20);
    g.save(); g.shadowColor = fade(L.shade, 0.6); g.shadowBlur = 7; g.shadowOffsetX = 5; g.shadowOffsetY = 7;
    if (k === 0) { g.fillStyle = '#c9ced2'; round(g, X, Y, 32, 24, 3); g.fill(); g.shadowColor = 'transparent'; g.fillStyle = '#5a636b'; g.beginPath(); g.arc(X + 12, Y + 12, 8, 0, 7); g.fill(); g.strokeStyle = '#aab2b8'; g.lineWidth = 2; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(X + 12, Y + 12); g.lineTo(X + 12 + Math.cos(i * 2.1) * 7, Y + 12 + Math.sin(i * 2.1) * 7); g.stroke(); } }
    else if (k === 1) { g.fillStyle = tint(L.face, 0.1); round(g, X, Y, 40, 26, 2); g.fill(); g.shadowColor = 'transparent'; g.fillStyle = a.theme === 'night' ? '#ffd98c' : '#9fc8d8'; for (const i of [3, 22]) g.fillRect(X + i, Y + 3, 15, 20); g.fillStyle = 'rgba(255,255,255,.45)'; g.fillRect(X + 5, Y + 4, 4, 18); }
    else if (k === 2 && a.theme !== 'plant') { const leaf = a.theme === 'snow' ? '#5f7f78' : '#4f7d43'; for (let i = 0; i < 9; i++) { const t = i * 0.7 + n * 9; g.strokeStyle = tint(leaf, (i % 3) * 0.12 - 0.1); g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(X + 20, Y + 18); g.quadraticCurveTo(X + 20 + Math.cos(t) * 13, Y + 14 + Math.sin(t) * 11, X + 20 + Math.cos(t) * 24, Y + 20 + Math.sin(t) * 20); g.stroke(); g.shadowColor = 'transparent'; } }
    else { g.fillStyle = tint(L.crate, 0.05); g.beginPath(); g.arc(X + 16, Y + 16, 14, 0, 7); g.fill(); g.shadowColor = 'transparent'; g.strokeStyle = tint(L.crate, -0.35); g.lineWidth = 2; g.stroke(); g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.arc(X + 12, Y + 12, 6, 0, 7); g.fill(); }
    g.restore();
  }
}

/** Closed outlines around a set of cells. Slanted cells are cut from corner to corner, keeping the half that joins the walls. */
function outlines(w: number, h: number, solid: (x: number, y: number) => boolean, slant: (x: number, y: number) => boolean = () => false, outside = false): [number, number][][] {
  type Side = 0 | 1 | 2 | 3; // up, right, down, left
  const D = [[0, -1], [1, 0], [0, 1], [-1, 0]], inside = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? outside : solid(x, y));
  /** Which corner of a slanted cell is filled: 0 upper left, 1 upper right, 2 lower right, 3 lower left, or -1 when it cannot be cut. */
  const corner = (x: number, y: number) => { const s = D.map(([i, j]) => inside(x + i, y + j) && !slant(x + i, y + j)), k = [[3, 0], [0, 1], [1, 2], [2, 3]].findIndex(([p, q]) => s[p] && s[q] && !s[(p + 2) % 4] && !s[(q + 2) % 4]); return k; };
  const filled = (x: number, y: number, side: Side) => { if (!inside(x, y)) return false; if (x < 0 || y < 0 || x >= w || y >= h || !slant(x, y)) return true; const k = corner(x, y); return k < 0 || side === (k + 3) % 4 || side === k; };
  const next = new Map<number, number[]>(), key = (x: number, y: number) => y * (w + 1) + x, add = (x0: number, y0: number, x1: number, y1: number) => { const k = key(x0, y0); next.set(k, [...(next.get(k) ?? []), key(x1, y1)]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (solid(x, y)) {
    const P = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]] as const;
    for (const s of [0, 1, 2, 3] as const) if (filled(x, y, s) && !filled(x + D[s][0], y + D[s][1], ((s + 2) % 4) as Side)) add(...P[s], ...P[(s + 1) % 4]);
    if (slant(x, y)) { const k = corner(x, y); if (k >= 0) add(...P[(k + 1) % 4], ...P[(k + 3) % 4]); }
  }
  const out: [number, number][][] = [];
  for (const [from] of next) while (next.get(from)?.length) { const loop: [number, number][] = []; let at = from; do { loop.push([at % (w + 1), Math.floor(at / (w + 1))]); const l = next.get(at); if (!l?.length) break; at = l.pop()!; } while (at !== from); out.push(loop); }
  return out;
}
const pathOf = (loops: [number, number][][]) => { const p = new Path2D(); for (const l of loops) { l.forEach(([x, y], i) => (i ? p.lineTo(x * PX, y * PX) : p.moveTo(x * PX, y * PX))); p.closePath(); } return p; };

// --- Materials -------------------------------------------------------------------------------------
type Tile = (g: G, w: number, h: number) => void;
const rows = (c: string, bw: number, bh: number, gap: number, wobble = 0.12): Tile => (g, w, h) => { for (let y = 0, j = 0; y < h; y += bh, j++) for (let x = j % 2 ? -bw / 2 : 0; x < w; x += bw) { g.fillStyle = tint(c, (hash(x, y, 51) - 0.5) * wobble * 2); g.fillRect(x + gap / 2, y + gap / 2, bw - gap, bh - gap); } };
const ruled = (c: string, sx: number, sy: number, lw = 1.2): Tile => (g, w, h) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); if (sx) for (let x = 0; x <= w; x += sx) { g.moveTo(x, 0); g.lineTo(x, h); } if (sy) for (let y = 0; y <= h; y += sy) { g.moveTo(0, y); g.lineTo(w, y); } g.stroke(); };
const specks = (dark: string, light: string, n: number, size: number): Tile => (g, w, h) => { const k = (w * h) / n; for (let i = 0; i < k; i++) { g.fillStyle = i % 2 ? dark : light; g.fillRect(hash(i, 1, 52) * w, hash(i, 2, 52) * h, size * (0.5 + hash(i, 3, 52)), size * 0.7); } };
const FLOOR_ART: Record<string, [base: string, detail: Tile]> = {
  s: ['#d9c08f', (g, w, h) => { g.globalAlpha = 0.55; rows('#d9c08f', 60, 48, 2.5)(g, w, h); g.globalAlpha = 1; }], c: ['#bdb9ad', ruled('rgba(60,58,54,.22)', 96, 96, 1.6)], t: ['#d8d4c8', (g, w, h) => { for (let y = 0, j = 0; y < h; y += 24, j++) for (let x = (j % 2) * 24; x < w; x += 48) { g.fillStyle = 'rgba(70,100,115,.3)'; g.fillRect(x, y, 24, 24); } ruled('rgba(50,50,50,.25)', 24, 24, 1)(g, w, h); }],
  w: ['#a87a4b', (g, w, h) => { ruled('rgba(50,25,8,.45)', 0, 12, 1.4)(g, w, h); g.fillStyle = 'rgba(50,25,8,.45)'; for (let y = 0, j = 0; y < h; y += 12, j++) for (let x = hash(j, 1, 53) * 90; x < w; x += 96) g.fillRect(x, y, 1.4, 12); }],
  m: ['#98a2a7', (g, w, h) => { ruled('rgba(25,35,42,.45)', 48, 48, 1.6)(g, w, h); g.fillStyle = 'rgba(30,40,48,.4)'; for (let y = 0; y < h; y += 48) for (let x = 0; x < w; x += 48) for (const [i, j] of [[6, 6], [42, 6], [6, 42], [42, 42]]) { g.beginPath(); g.arc(x + i, y + j, 1.6, 0, 7); g.fill(); } g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 2; g.beginPath(); for (let y = 12; y < h; y += 12) for (let x = (y / 12) % 2 ? 6 : 14; x < w; x += 16) { g.moveTo(x, y); g.lineTo(x + 5, y - 5); } g.stroke(); }],
  a: ['#77787d', specks('rgba(20,20,26,.3)', 'rgba(255,255,255,.13)', 90, 2.4)], d: ['#a98658', specks('rgba(60,35,14,.32)', 'rgba(255,230,180,.22)', 130, 4)], g: ['#87a25a', (g, w, h) => { const n = (w * h) / 70; g.lineWidth = 1.2; for (const [c, k] of [['rgba(40,70,20,.4)', 0], ['rgba(210,235,150,.35)', 1]] as const) { g.strokeStyle = c; g.beginPath(); for (let i = 0; i < n / 2; i++) { const x = hash(i, k, 54) * w, y = hash(i, k + 3, 54) * h; g.moveTo(x, y); g.lineTo(x + (hash(i, 7, 54) - 0.5) * 5, y - 5); } g.stroke(); } }],
};
const WALL_ART: Record<string, [base: string, detail: Tile]> = {
  b: ['#8f6554', rows('#a5583f', 22, 10, 1.6, 0.16)], p: ['#dccbaa', specks('rgba(90,60,30,.12)', 'rgba(255,255,255,.2)', 260, 6)], c: ['#a09d94', ruled('rgba(50,48,44,.32)', 72, 72, 1.8)], w: ['#8a6038', ruled('rgba(40,20,6,.5)', 14, 0, 1.6)], m: ['#74828b', (g, w, h) => { ruled('rgba(20,28,34,.42)', 10, 0, 3)(g, w, h); ruled('rgba(255,255,255,.16)', 10, 0, 1)(g, w, h); }],
  t: ['#b2583c', (g, w, h) => { for (let y = 0; y < h; y += 9) for (let x = (y / 9) % 2 ? -6 : 0; x < w; x += 12) { const n = hash(x, y, 8); g.fillStyle = n > 0.5 ? `rgba(255,190,140,${(n - 0.5) * 0.4})` : `rgba(50,10,20,${(0.5 - n) * 0.4})`; round(g, x, y, 11, 10, 3); g.fill(); g.fillStyle = 'rgba(40,10,20,.28)'; g.fillRect(x, y + 8, 11, 1.5); } }],
};
/** The finished surface of a material, big enough for the whole map. */
const sheets = new Map<string, HTMLCanvasElement>();
function sheet(kind: string, [base, art]: [string, Tile], w: number, h: number) { const key = `${kind}${w}x${h}`; let c = sheets.get(key); if (!c) { const [k, g] = canvas(w, h); g.drawImage(texture(base, 9, 24, 10, w / 2, h / 2), 0, 0, w, h); art(g, w, h); if (sheets.size > 12) sheets.delete(sheets.keys().next().value!); sheets.set(key, (c = k)); } return c; }
/** A small picture of a material, for the pickers. */
export const swatch = (kind: 'floor' | 'wall', k: string, theme: Theme): HTMLCanvasElement => { const art = (kind === 'floor' ? FLOOR_ART : WALL_ART)[k], L = LOOKS[theme], [c, g] = canvas(96, 60); if (art) g.drawImage(sheet(kind + k, art, 192, 120), 0, 0); else { g.drawImage(texture(kind === 'floor' ? L.floor : L.roof, 9, 24, 10, 96, 60), 0, 0); ruled(fade(L.shade, 0.16), 48, 48)(g, 96, 60); } return c; };
function materials(g: G, a: ArenaDef, L: Look, mat: string | undefined, art: Record<string, [string, Tile]>, on: (cell: string, i: number) => boolean) {
  if (!mat) return; const w = a.w ?? 64, h = a.h ?? 40, { w: W, h: H } = pixels(a);
  for (const k of new Set(mat)) if (art[k]) { const own = (x: number, y: number) => mat[y * w + x] === k && on(a.cells[y * w + x], y * w + x), p = pathOf(outlines(w, h, own)); g.save(); g.clip(p, 'evenodd'); g.drawImage(sheet((art === FLOOR_ART ? 'floor' : 'wall') + k, art[k], W, H), 0, 0); g.restore(); if (art === FLOOR_ART) { g.strokeStyle = fade(L.shade, 0.32); g.lineWidth = 1.6; g.stroke(p); } }
}

/** Walls seen from straight above: roof, a dark line, a pale edge, and a dark line where the floor starts. */
function walls(g: G, a: ArenaDef, L: Look, loops: Path2D, mat?: string) {
  const { w: W, h: H } = pixels(a), [m, mg] = canvas(W, H);
  // The outlines go round the rooms, so the walls are everything else.
  const solid = new Path2D(loops); solid.rect(0, 0, W, H); mg.fill(solid, 'evenodd'); const mask = canvas(W, H); mask[1].drawImage(m, 0, 0);
  mg.globalCompositeOperation = 'source-in'; mg.drawImage(texture(L.roof, 40 + a.id.length, 22, 9, W / 2, H / 2), 0, 0, W, H); mg.globalCompositeOperation = 'source-atop';
  ruled(fade(L.shade, 0.13), 2 * PX, 2 * PX, 1.3)(mg, W, H); materials(mg, a, L, mat, WALL_ART, (c) => c === '0' || c === '3');
  mg.globalCompositeOperation = 'source-atop'; mg.lineJoin = 'miter'; mg.strokeStyle = fade(L.shade, 0.35); mg.lineWidth = 25; mg.stroke(loops); mg.strokeStyle = L.line!; mg.lineWidth = 20; mg.stroke(loops); mg.strokeStyle = L.trim!; mg.lineWidth = 16; mg.stroke(loops); mg.strokeStyle = 'rgba(255,255,255,.45)'; mg.lineWidth = 7; mg.stroke(loops);
  g.save(); g.shadowColor = fade(L.shade, 0.5); g.shadowBlur = 12; g.shadowOffsetX = 4; g.shadowOffsetY = 6; g.drawImage(mask[0], 0, 0); g.shadowBlur = 4; g.shadowOffsetX = 7; g.shadowOffsetY = 9; g.globalAlpha = 0.5; g.drawImage(mask[0], 0, 0); g.restore();
  g.drawImage(m, 0, 0); g.strokeStyle = L.line!; g.lineWidth = 2.2; g.lineJoin = 'miter'; g.stroke(loops);
}
/** Stairs between the ground and another floor, darker the further down they go. Each group of cells is one flight. `turned` points the arrow up. */
function flights(g: G, a: ArenaDef, L: Look, turned: boolean, stairs = a.cells, up = a.cells, foot = a.under) {
  const w = a.w ?? 64, h = a.h ?? 40, left = new Set<number>(); for (let i = 0; i < w * h; i++) if (stairs[i] === STAIRS) left.add(i);
  while (left.size) {
    const from = left.values().next().value!, group = [from]; left.delete(from);
    for (let k = 0; k < group.length; k++) for (const o of [1, -1, w, -w]) if (left.delete(group[k] + o)) group.push(group[k] + o);
    let dx = 0, dy = 0; const has = (s: string | undefined, i: number) => +(s?.[i] === '1');
    for (const i of group) for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = i + y * w + x, d = has(foot, n) - has(up, n); dx += x * d; dy += y * d; }
    const X = group.map((i) => i % w), Y = group.map((i) => Math.floor(i / w)), x0 = Math.min(...X) * PX, x1 = (Math.max(...X) + 1) * PX, y0 = Math.min(...Y) * PX, y1 = (Math.max(...Y) + 1) * PX, wide = Math.abs(dx) > Math.abs(dy), down = (wide ? dx : dy) < 0 ? -1 : 1, base = L.trim ?? L.pave;
    g.save(); g.beginPath(); for (const i of group) g.rect((i % w) * PX, Math.floor(i / w) * PX, PX, PX); g.clip();
    const n = Math.max(3, Math.round((wide ? x1 - x0 : y1 - y0) / 9)), step = (wide ? x1 - x0 : y1 - y0) / n;
    for (let k = 0; k < n; k++) { const deep = (down > 0 ? k : n - 1 - k) / n; g.fillStyle = tint(base, -0.06 - deep * 0.55); const at = (wide ? x0 : y0) + k * step; if (wide) g.fillRect(at, y0, step, y1 - y0); else g.fillRect(x0, at, x1 - x0, step); g.fillStyle = 'rgba(255,255,255,.4)'; const e = down > 0 ? at : at + step - 1.6; if (wide) g.fillRect(e, y0, 1.6, y1 - y0); else g.fillRect(x0, e, x1 - x0, 1.6); g.fillStyle = 'rgba(30,20,20,.45)'; if (wide) g.fillRect(e + (down > 0 ? 1.6 : -1.4), y0, 1.4, y1 - y0); else g.fillRect(x0, e + (down > 0 ? 1.6 : -1.4), x1 - x0, 1.4); }
    g.restore();
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, turn = wide ? (down > 0 ? 0 : Math.PI) : (down * Math.PI) / 2; g.save(); g.translate(cx, cy); g.rotate(turn + (turned ? Math.PI : 0)); g.fillStyle = 'rgba(20,18,26,.72)'; g.beginPath(); g.arc(0, 0, 12, 0, 7); g.fill(); g.strokeStyle = '#ffd25a'; g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(-5, 0); g.lineTo(5, 0); g.moveTo(1, -4.5); g.lineTo(5.5, 0); g.lineTo(1, 4.5); g.stroke(); g.restore();
  }
}
/** High ground and the ramps up to it, drawn over the finished floor: lighter, with a shadow and a rim where nobody can walk across. */
function raised(g: G, a: Arena, L: Look): Path2D {
  const { w, h } = a, { w: W, h: H } = pixels(a), rise = a.rise!, up = (x: number, y: number) => a.cells[y * w + x] === HIGH, top = pathOf(outlines(w, h, up)), left = new Set<number>(); [...a.cells].forEach((v, i) => { if (v > HIGH) left.add(i); });
  while (left.size) { // one ramp at a time
    const from = left.values().next().value!, k = +a.cells[from] - 6, group = [from]; left.delete(from); for (let n = 0; n < group.length; n++) for (const o of [1, -1, w, -w]) if (a.cells[group[n] + o] === a.cells[from] && left.delete(group[n] + o)) group.push(group[n] + o);
    const X = group.map((i) => i % w), Y = group.map((i) => Math.floor(i / w)), x0 = Math.min(...X) * PX, x1 = (Math.max(...X) + 1) * PX, y0 = Math.min(...Y) * PX, y1 = (Math.max(...Y) + 1) * PX, [fx, fy, tx, ty] = [[0, y1, 0, y0], [x0, 0, x1, 0], [0, y0, 0, y1], [x1, 0, x0, 0]][k];
    const q = g.createLinearGradient(fx, fy, tx, ty); q.addColorStop(0, fade(L.shade, 0.34)); q.addColorStop(1, fade(L.light, 0.16)); g.save(); g.beginPath(); for (const i of group) g.rect((i % w) * PX, Math.floor(i / w) * PX, PX, PX); g.clip(); g.fillStyle = q; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    // Arrows point the way up.
    g.translate((x0 + x1) / 2, (y0 + y1) / 2); g.rotate((k * Math.PI) / 2); const long = k % 2 ? x1 - x0 : y1 - y0, wide = k % 2 ? y1 - y0 : x1 - x0, s = Math.min(16, wide * 0.24); g.strokeStyle = fade(L.shade, 0.34); g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.beginPath(); for (let v = -long / 2 + 20; v < long / 2; v += 26) { g.moveTo(-s, v); g.lineTo(0, v - s * 0.6); g.lineTo(s, v); } g.stroke(); g.restore();
  }
  const [m, mg] = canvas(W, H); mg.fill(top, 'evenodd'); mg.globalCompositeOperation = 'source-in'; mg.drawImage(g.canvas, 0, 0); mg.globalCompositeOperation = 'source-atop'; mg.fillStyle = fade(tint(L.light, 0.35), 0.5); mg.fillRect(0, 0, W, H);
  g.save(); g.shadowColor = fade(L.shade, 0.55); g.shadowBlur = 44; g.drawImage(m, 0, 0); g.shadowColor = fade(L.shade, 0.85); g.shadowBlur = 14; g.shadowOffsetX = 5; g.shadowOffsetY = 8; g.drawImage(m, 0, 0); g.shadowBlur = 5; g.shadowOffsetX = 2; g.shadowOffsetY = 3; g.drawImage(m, 0, 0); g.restore();
  const sill = sills(a); // an open window has a sill of its own
  // The ledge stays where players jump: down over an edge, or up from a box.
  const rim = new Path2D(); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, bits = a.block![i], shut = (o: number, k: number) => (a.block![i + o] >> k) & 1, hop = (o: number) => !!a.climb && ((a.cells[i] === HIGH && a.climb[i + o] === 1) || (a.climb[i] === 1 && a.cells[i + o] === HIGH)), right = bits & 1 || shut(1, 1) || hop(1), under = bits & 4 || shut(w, 3) || hop(w); if (!right && !under) continue; const both = (o: number) => !sill.has(i) && !sill.has(i + o) && a.see[i] + a.open[i] > 0 && a.see[i + o] + a.open[i + o] > 0;
    if (right && both(1)) { rim.moveTo((x + 1) * PX, y * PX); rim.lineTo((x + 1) * PX, (y + 1) * PX); } if (under && both(w)) { rim.moveTo(x * PX, (y + 1) * PX); rim.lineTo((x + 1) * PX, (y + 1) * PX); if (rise[i] > rise[i + w]) { const q = g.createLinearGradient(0, (y + 1) * PX, 0, (y + 1) * PX + 11); q.addColorStop(0, tint(L.face, -0.05)); q.addColorStop(1, tint(L.face, -0.4)); g.fillStyle = q; g.fillRect(x * PX, (y + 1) * PX, PX, 11); } } }
  // Where a passage goes in underneath, it gets darker.
  const { walls: arch } = passages(a); if (a.floors > 1) for (let i = 0; i < w * h; i++) if (a.link[i] === 2) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = i + dy * w + dx; if (!arch.has(n) && (a.cells[n] !== HIGH || a.under![n] !== '1')) continue; const x = (i % w) * PX, y = Math.floor(i / w) * PX, cx = x + PX / 2, cy = y + PX / 2, q = g.createLinearGradient(cx - dx * PX * 0.5, cy - dy * PX * 0.5, cx + dx * PX * 0.5, cy + dy * PX * 0.5); q.addColorStop(0, fade(L.shade, 0.05)); q.addColorStop(1, fade(L.shade, 0.92)); g.fillStyle = q; g.fillRect(x, y, PX, PX); }
  // The passage itself shows faintly on top, between dashed lines.
  if (a.floors > 1) { const { bridge } = below(a); g.fillStyle = fade(L.shade, 0.13); g.fill(bridge); g.save(); g.setLineDash([10, 8]); g.strokeStyle = fade(L.shade, 0.6); g.lineWidth = 2.6; g.stroke(bridge); g.restore(); }
  edging(g, rim, L); return rim;
}
function edging(g: G, rim: Path2D, L: Look) { g.save(); g.lineCap = 'square'; g.strokeStyle = L.line ?? L.shade; g.lineWidth = 8; g.stroke(rim); g.strokeStyle = L.trim ?? tint(L.face, 0.45); g.lineWidth = 4.6; g.stroke(rim); g.restore(); }
/** The upper floor, hanging over the ground: its shadow falls far, and a rail runs along the edges nobody can step off. */
function hung(g: G, a: Arena, L: Look, theme: Theme, bare: boolean) {
  const { w, h } = a, { w: W, h: H } = pixels(a), up = a.upper!, { deck } = below(a), [m, mg] = canvas(W, H), usual = ['facility', 'plant', 'yard', 'night'].includes(theme) ? 'm' : 'w', pal = palette(theme);
  mg.fill(deck, 'evenodd'); mg.globalCompositeOperation = 'source-in'; mg.drawImage(sheet(`floor${usual}`, FLOOR_ART[usual], W, H), 0, 0); mg.globalCompositeOperation = 'source-atop'; mg.fillStyle = 'rgba(255,255,255,.16)'; mg.fillRect(0, 0, W, H); materials(mg, { ...a, cells: up }, L, a.upMat, FLOOR_ART, (v) => v === '1');
  g.save(); g.shadowColor = fade(L.shade, 0.85); g.shadowBlur = 17; g.shadowOffsetX = 11; g.shadowOffsetY = 16; g.drawImage(m, 0, 0); g.shadowBlur = 5; g.shadowOffsetX = 3; g.shadowOffsetY = 5; g.drawImage(m, 0, 0); g.restore();
  if (up.includes(STAIRS)) flights(g, a, L, true, [...up].map((v, i) => (v === STAIRS && a.lift[i] ? v : '0')).join(''), up, a.cells);
  const rail = new Path2D(), posts = new Path2D(), on = (x: number, y: number) => up[y * w + x] === '1', edge = (x: number, y: number, dx: number, dy: number) => { const n = (y + dy) * w + x + dx; if (on(x + dx, y + dy) || (a.lift[n] && !a.climb?.[n])) return; const [x0, y0, x1, y1] = dx ? [x + +(dx > 0), y, x + +(dx > 0), y + 1] : [x, y + +(dy > 0), x + 1, y + +(dy > 0)]; rail.moveTo(x0 * PX, y0 * PX); rail.lineTo(x1 * PX, y1 * PX); if ((x + y) % 2 === 0) { posts.moveTo(x0 * PX + 3, y0 * PX); posts.arc(x0 * PX, y0 * PX, 3, 0, 7); } };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) edge(x, y, dx, dy);
  g.save(); g.lineCap = 'square'; g.strokeStyle = '#22252d'; g.lineWidth = 6; g.stroke(rail); g.strokeStyle = '#c3cad2'; g.lineWidth = 2.4; g.stroke(rail); g.fillStyle = '#eef1f4'; g.strokeStyle = '#22252d'; g.lineWidth = 1.4; g.fill(posts); g.stroke(posts); g.restore();
  for (const k of [0, 1, 2, 3, 4, 5]) for (const p of a.props ?? []) if (p.z === 2 && layer(p) === k && !(bare && p.k === 'door')) drawProp(g, p, pal);
}
const lower = (L: Look): Look => ({ ...L, floor: L.trim ? '#aeb0ae' : tint(L.floor, -0.28), pave: tint(L.pave, -0.3), roof: tint(L.roof, -0.5), face: tint(L.face, -0.4), trim: L.trim && tint(L.trim, -0.22), light: '#ffffff', paving: L.paving === 'grid' ? 'plate' : L.paving });

/** The rooms of the lower floor: all of them with a rim of wall, the part that has no ground above it, and the part that runs underneath high ground. `arch` holds the walls with such a way underneath, and `deck` is the upper floor. */
// A thin partition across a tunnel should not cut the lower level into separate rooms.
function partitions(a: ArenaDef, arch: Set<number>) {
  const w = a.w ?? 64, h = a.h ?? 40, thin = new Set<number>(), seen = new Set<number>();
  const wall = (i: number) => '03'.includes(a.cells[i]);
  const neighbours = (i: number) => {
    const x = i % w, y = Math.floor(i / w), out: number[] = [];
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++)
      if ((j || k) && x+k >= 0 && x+k < w && y+j >= 0 && y+j < h) out.push(i+j*w+k);
    return out;
  };
  const underneath = (i: number) => a.under?.[i] === '1' && wall(i) && !arch.has(i) && !seen.has(i);
  if (a.under) for (let i = 0; i < w*h; i++) if (underneath(i)) {
    const component = [i]; seen.add(i);
    for (const k of component) for (const n of neighbours(k)) if (underneath(n)) { seen.add(n); component.push(n); }
    if (component.every(k => neighbours(k).some(n => !wall(n)))) for (const k of component) thin.add(k);
  }
  return thin;
}
const shapes = new WeakMap<ArenaDef, { all: Path2D; hidden: Path2D; bridge: Path2D; arch: Set<number>; thin: Set<number>; deck: Path2D }>();
export function below(a: ArenaDef) {
  let s = shapes.get(a); const w = a.w ?? 64, h = a.h ?? 40, room = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && !!a.under && a.under[y * w + x] !== '0';
  if (s) return s; const { walls: arch } = passages(a), thin = partitions(a, arch);
  shapes.set(a, (s = { arch, thin, all: pathOf(outlines(w, h, (x, y) => [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => room(x + i, y + j))))), hidden: pathOf(outlines(w, h, (x, y) => room(x, y) && !arch.has(y * w + x) && !thin.has(y * w + x) && (a.cells[y * w + x] === '0' || a.cells[y * w + x] === '3'))), bridge: pathOf(outlines(w, h, (x, y) => room(x, y) && (a.cells[y * w + x] === HIGH || arch.has(y * w + x)))), deck: pathOf(outlines(w, h, (x, y) => a.upper?.[y * w + x] === '1')) })); return s;
}
/** What covers players from above: the ground over the floor below, or the upper floor. `cells` are the covered ones, `veil` reaches a little further, over the walls next to them, and `dark` is the shade underneath, deeper the further in. */
export interface Lid { cells: Uint8Array; veil: Path2D; /** The ways in, and tunnels that always show. */ open: Path2D; dark: HTMLCanvasElement }
const lids = new WeakMap<Arena, Lid[]>();
export function lid(a: Arena, i: 0 | 1): Lid {
  const all = lids.get(a) ?? []; if (all[i]) return all[i]; const { w, h, link } = a, n = w * h, { arch, thin } = below(a), cells = new Uint8Array(n), far = new Float32Array(n).fill(Infinity), queue: number[] = [];
  const room = (k: number) => (i ? a.deck[k] === 1 : a.under![k] === '1' || link[k] > 0), solid = (k: number) => '03'.includes(a.cells[k]) && !arch.has(k) && !thin.has(k), around = (k: number, all = true) => [1, -1, w, -w, ...(all ? [w + 1, w - 1, -w + 1, -w - 1] : [])].map((o) => k + o).filter((q) => q >= 0 && q < n);
  for (let k = 0; k < n; k++) { if (room(k) && !link[k] && (i || !solid(k))) cells[k] = 1; if (i ? !room(k) : link[k]) { far[k] = 0; queue.push(k); } }
  for (let j = 0; j < queue.length; j++) for (const q of around(queue[j], false)) if (room(q) && far[q] > far[queue[j]] + 1) { far[q] = far[queue[j]] + 1; queue.push(q); }
  const [dark, g] = canvas(w, h), deep = (k: number) => (room(k) && far[k] ? (i ? 0.1 : 0.34) * (1 - Math.exp(-far[k] / 1.8)) + 0.04 : 0);
  for (let k = 0; k < n; k++) { const edge = !room(k) && !i ? Math.max(0, ...around(k).filter((q) => room(q)).map(deep)) : deep(k); if (edge) { g.fillStyle = `rgba(12,9,22,${edge})`; g.fillRect(k % w, Math.floor(k / w), 1, 1); } }
  // Around the way in nothing is covered, so nobody gets cut off there.
  const flat = (k: number) => '16789'.includes(a.cells[k]), rim = (k: number) => !i && !cells[k] && !room(k) && around(k).some((q) => cells[q]) && !around(k).some((q) => link[q] > 0 || (flat(q) && !cells[q] && flat(k)));
  all[i] = { cells, dark, open: pathOf(outlines(w, h, (x, y) => room(y * w + x) && !cells[y * w + x])), veil: pathOf(outlines(w, h, (x, y) => cells[y * w + x] === 1 || rim(y * w + x))) }; lids.set(a, all); return all[i];
}
/** The outline of one floor's rooms, to line the other floor up with. */
export const rooms = (a: ArenaDef, z = 0) => { const w = a.w ?? 64, h = a.h ?? 40, s = z ? a.under : a.cells; return pathOf(outlines(w, h, (x, y) => !!s && s[y * w + x] !== '0' && s[y * w + x] !== '3')); };
/** The colours objects take on in each look. */
export const palette = (t: Theme) => { const L = LOOKS[t]; return { crate: L.crate, shade: L.shade, wall: L.trim ?? tint(L.face, 0.3), line: L.line ?? L.shade }; };
/** Paints the ground, or the floor below it. Tunnels that run under buildings show through the ground picture. `bare` leaves closed doors out, for a match where they move. Floor 2 is the upper floor over a darkened ground. */
export function paintMap(def: ArenaDef, z = 0, bare = false): HTMLCanvasElement {
  if (z === 2) { const c = paintMap(def, 0, bare), g = c.getContext('2d')!, a = build(def), rest = pathOf(outlines(a.w, a.h, (x, y) => !!def.upper && def.upper[y * a.w + x] !== '0')); rest.rect(0, 0, c.width, c.height); g.fillStyle = 'rgba(14,15,24,.5)'; g.fill(rest, 'evenodd'); return c; }
  const L = z ? lower(LOOKS[def.theme]) : LOOKS[def.theme], MW = def.w ?? 64, MH = def.h ?? 40, { w: VW, h: VH } = pixels(def), [c, g] = canvas(VW, VH), [solid, sg] = canvas(VW, VH);
  // From here on `a.cells` is the floor being painted, with the openings that doors and windows cut.
  const live = build(def), own = (def.props ?? []).filter((p) => (p.z ?? 0) === z), grid = [...(z ? [...def.under!].map((v, i) => (def.cells[i] === STAIRS ? STAIRS : live.link[i] === 2 ? '1' : v)) : def.cells)]; for (const p of own) if (PROP[p.k].cuts) for (const [x, y] of footprint(p)) if (x > 0 && y > 0 && x < MW - 1 && y < MH - 1) grid[y * MW + x] = '1';
  const a: ArenaDef = { ...def, cells: grid.join('') }, mat = z ? def.underMat : def.mat, wall = (x: number, y: number) => a.cells[y * MW + x] === '0' || a.cells[y * MW + x] === '3';
  const pal = { crate: L.crate, shade: L.shade, wall: L.trim ?? tint(L.face, 0.3), line: L.line ?? L.shade }, put = (...ks: number[]) => { for (const k of ks) for (const p of own) if (layer(p) === k && !(bare && p.k === 'door')) { if (rim && PROP[p.k].climb) leaning(tuck(def, p), rim); else drawProp(g, p, pal); } };
  /** A box beside high ground is lower than its ledge, so the ledge goes over it. */
  let rim: Path2D | null = null; const leaning = (p: Prop, edge: Path2D) => {
    const low = pathOf(outlines(MW, MH, (x, y) => def.cells[y * MW + x] === HIGH)), on = footprint(p).some(([x, y]) => def.cells[y * MW + x] === HIGH), r = Math.hypot(p.w, p.h) / 2 + 0.4; if (on) return drawProp(g, p, pal);
    low.rect(0, 0, VW, VH); g.save(); g.clip(low, 'evenodd'); drawProp(g, p, pal); g.restore(); g.save(); g.beginPath(); g.rect((p.x - r) * PX, (p.y - r) * PX, r * 2 * PX, r * 2 * PX); g.clip(); edging(g, edge, L); g.restore();
  };
  g.drawImage(texture(L.floor, a.id.length, L.trim ? 20 : 30, L.trim ? 8 : 13, VW / 2, VH / 2), 0, 0, VW, VH);
  paving(g, a, L); materials(g, a, L, mat, FLOOR_ART, (v) => v !== '0');
  // Underneath high ground the floor runs on as it was outside.
  if (z) {
    const { mouths } = passages(def), { bridge } = below(live), own: string[] = Array(MW * MH).fill('.'), queue = [...mouths], G = LOOKS[def.theme]; for (const k of queue) own[k] = def.mat?.[k] ?? '.';
    const seen = new Set(queue); for (const k of queue) for (const o of [1, -1, MW, -MW]) if (!seen.has(k + o) && def.under![k + o] === '1') { seen.add(k + o); own[k + o] = own[k]; queue.push(k + o); }
    if (queue.length) { const usual = pathOf(outlines(MW, MH, (x, y) => (def.underMat?.[y * MW + x] ?? '.') === '.')); g.save(); g.clip(bridge); g.clip(usual); g.drawImage(texture(G.floor, a.id.length, G.trim ? 20 : 30, G.trim ? 8 : 13, VW / 2, VH / 2), 0, 0, VW, VH); paving(g, a, G); materials(g, a, G, own.join(''), FLOOR_ART, () => true); g.restore(); }
  }
  if (a.cells.includes(STAIRS)) flights(g, z ? def : a, L, !!z);
  if (live.rise && !z) rim = raised(g, live, L);
  put(0);
  for (const s of ['A', 'B'] as const) if (siteFloor(def, s) === z) {
    const [x, y, w, h] = a.sites[s].map((v) => v * PX);
    if (L.trim) { g.save(); g.strokeStyle = '#eda52f'; g.lineWidth = 4; g.setLineDash([15, 9]); round(g, x + 3, y + 3, w - 6, h - 6, 6); g.stroke(); g.fillStyle = 'rgba(240,160,40,.1)'; g.fill(); g.globalAlpha = 0.85; g.fillStyle = '#b4561f'; g.font = `800 ${PX * 3.2}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x + w / 2, y + h / 2 + 4); g.restore(); continue; }
    g.save(); round(g, x, y, w, h, 6); g.fillStyle = 'rgba(214,66,40,.13)'; g.fill(); g.clip(); g.strokeStyle = 'rgba(236,190,60,.75)'; g.lineWidth = 12; g.setLineDash([15, 13]); g.strokeRect(x, y, w, h); g.setLineDash([]); g.restore();
    g.save(); g.globalAlpha = 0.5; g.fillStyle = '#c93a22'; g.font = `800 ${PX * 3.6}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x + w - PX * 1.6, y + PX * 2);
    g.globalCompositeOperation = 'destination-over'; g.restore();
  }
  const names = () => { g.textAlign = 'center'; g.textBaseline = 'middle'; const f = L.trim ? 18 : 19; g.font = `700 ${f}px ${FONT}`; for (const [t, x, y, on] of a.labels) if ((on ?? 0) === z || (on === 2 && !z)) t.toUpperCase().split('|').forEach((s, i, l) => { const Y = y * PX + (i - (l.length - 1) / 2) * f; if (L.trim) { g.strokeStyle = fade(L.trim, 0.75); g.lineWidth = 4; g.lineJoin = 'round'; g.strokeText(s.trim(), x * PX, Y); } g.fillStyle = L.trim ? '#2a1f1b' : fade(L.shade, 0.42); g.fillText(s.trim(), x * PX, Y); }); };
  if (!L.trim) names();
  if (L.trim) {
    put(2, 3, 4);
    for (const [x, y, w, h] of blocks(a.cells, '2', MW, MH)) drawProp(g, { k: 'crate', x: x + w / 2, y: y + h / 2, w, h, a: 0 }, pal);
    // Preserve the radar's sub-cell wall angles while the traced grid is intact.
    const traced = !z && def.id === mirage.id && def.cells === mirage.cells;
    walls(g, a, L, pathOf(traced ? mirageOutline as [number, number][][] : outlines(MW, MH, wall, (x, y) => a.cells[y * MW + x] === '3', true)), mat);
  } else {
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if ('023'.includes(a.cells[y * MW + x])) sg.fillRect(x * PX, y * PX, PX, PX);
    // Contact shadow around everything solid, then a long one for the sun.
    g.save(); g.shadowColor = fade(L.shade, 0.75); g.shadowBlur = 15; g.drawImage(solid, 0, 0); g.shadowColor = fade(L.shade, 0.5); g.shadowBlur = 5; for (const d of [5, 10, 15]) { g.shadowOffsetX = d; g.shadowOffsetY = d * 1.15; g.globalAlpha = 0.6; g.drawImage(solid, 0, 0); } g.restore();
    put(2, 3, 4); for (const [x, y, w, h] of blocks(a.cells, '2', MW, MH)) crate(g, L, a.theme, x, y, w, h);
    roofs(g, { ...a, cells: a.cells.replaceAll('3', '0') }, L, mat);
  }
  put(1);
  if (!z && def.under?.includes('1')) {
    const { arch, bridge, thin } = below(live), over = pathOf(outlines(MW, MH, (x, y) => arch.has(y * MW + x))), part = (hidden: boolean) => pathOf(outlines(MW, MH, (x, y) => def.under![y * MW + x] === '1' && !arch.has(y * MW + x) && def.cells[y * MW + x] !== STAIRS && (hidden || def.cells[y * MW + x] !== HIGH) && (wall(x, y) && !thin.has(y * MW + x)) === hidden));
    const dark = part(true); g.save(); g.clip(dark, 'evenodd'); g.drawImage(paintMap(def, 1), 0, 0); g.fillStyle = fade(L.shade, 0.3); g.fillRect(0, 0, VW, VH); g.restore();
    g.save(); g.lineJoin = 'round'; g.strokeStyle = fade(L.shade, 0.75); g.lineWidth = 3; g.stroke(dark); g.setLineDash([10, 9]); g.strokeStyle = fade(L.shade, 0.42); g.lineWidth = 2.4; g.stroke(part(false)); g.restore();
    // Walls that players walk underneath.
    if (arch.size) { g.save(); g.clip(over); g.setLineDash([10, 8]); g.strokeStyle = fade(L.shade, 0.5); g.lineWidth = 3; g.stroke(bridge); g.restore(); }
  }
  if (!z && live.floors > 2) hung(g, live, L, def.theme, bare);
  put(5); if (L.trim) names();
  const sun = g.createRadialGradient(VW * 0.28, VH * 0.1, 60, VW * 0.45, VH * 0.45, VW * 0.72); sun.addColorStop(0, fade(L.light, L.trim ? 0.14 : 0.3)); sun.addColorStop(0.5, fade(L.light, 0)); sun.addColorStop(1, fade(L.shade, L.trim ? 0.16 : 0.42)); g.fillStyle = sun; g.fillRect(0, 0, VW, VH);
  return c;
}
const maps = new Map<string, HTMLCanvasElement>();
export const mapImage = (a: Arena, z = 0, bare = false) => { const key = `${a.id}/${z}${bare ? 'b' : ''}`; let c = maps.get(key); if (!c) maps.set(key, (c = paintMap(a, z, bare))); return c; };
export const forgetMap = (id: string) => { for (const k of [...maps.keys()]) if (k.startsWith(`${id}/`)) maps.delete(k); };
/** Fits a map into a picture of another shape, keeping its proportions. */
export function fitMap(c: HTMLCanvasElement, map: HTMLCanvasElement) { const g = c.getContext('2d')!, k = Math.min(c.width / map.width, c.height / map.height), w = map.width * k, h = map.height * k; g.fillStyle = '#12131c'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(map, (c.width - w) / 2, (c.height - h) / 2, w, h); return c; }
