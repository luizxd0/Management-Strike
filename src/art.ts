// Artwork painted by code: soldiers, guns, crests and portraits.
import type { Pt } from './engine/maps.ts';
import type { GunId } from './engine/match.ts';
import type { Nade } from './engine/types.ts';

/** Players are coloured by side, never by team: blue for CT, brown for TR. */
export const SIDE_COLOR = { def: '#2f7fe0', atk: '#a5682f' };
/** Pixels per map cell. */
export const PX = 24;
export const FONT = 'Bahnschrift, "DIN Alternate", "Roboto Condensed", "Arial Narrow", sans-serif';
type G = CanvasRenderingContext2D;
export const canvas = (w: number, h: number): [HTMLCanvasElement, G] => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!]; };
export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const tint = (hex: string, k: number) => { const to = k > 0 ? 255 : 0, a = Math.abs(k); return '#' + rgb(hex).map((v) => Math.round(v + (to - v) * a).toString(16).padStart(2, '0')).join(''); };
export const fade = (hex: string, a: number) => `rgba(${rgb(hex).join(',')},${a})`;
export const hash = (x: number, y: number, s = 0) => { let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s + 7, 1274126177); n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
export function noise(x: number, y: number, s: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b;
}
export const round = (g: G, x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

// --- Guns, side on, in a 100 x 34 box ----------------------------------------------------
type Part = [color: 'k' | 'g' | 'w' | 't' | 'l', ...pts: number[]];
const GUN: Partial<Record<GunId, Part[]>> = {
  glock: [['k', 30, 9, 68, 9, 68, 17, 32, 17], ['g', 32, 16, 60, 16, 58, 20, 46, 20, 42, 32, 31, 32, 35, 20], ['l', 32, 10, 66, 10, 66, 11.5, 32, 11.5]],
  usp: [['g', 28, 8, 62, 8, 62, 17, 30, 17], ['k', 62, 9.5, 84, 9.5, 84, 15.5, 62, 15.5], ['k', 30, 17, 57, 17, 55, 21, 44, 21, 41, 33, 29, 33, 33, 21], ['l', 30, 9, 60, 9, 60, 10.5, 30, 10.5]],
  deagle: [['l', 26, 6, 76, 6, 76, 16, 28, 16], ['g', 30, 16, 62, 16, 60, 21, 45, 21, 41, 34, 28, 34, 33, 21], ['k', 32, 9, 70, 9, 70, 11, 32, 11]],
  mac10: [['g', 24, 8, 66, 8, 66, 19, 24, 19], ['k', 66, 11, 76, 11, 76, 15, 66, 15], ['k', 40, 19, 50, 19, 49, 34, 41, 34], ['k', 8, 10, 24, 10, 24, 12, 10, 12, 10, 21, 8, 21]],
  mp9: [['k', 24, 8, 68, 8, 68, 18, 24, 18], ['g', 68, 11, 80, 11, 80, 15, 68, 15], ['g', 38, 18, 48, 18, 45, 30, 35, 30], ['k', 56, 18, 62, 18, 62, 33, 56, 33], ['k', 6, 9, 24, 9, 24, 12, 11, 12, 9, 22, 6, 22]],
  galil: [['k', 27, 10, 66, 10, 66, 18, 27, 18], ['g', 66, 11, 98, 11, 98, 13.5, 66, 13.5], ['w', 60, 10, 78, 10, 78, 17, 60, 17], ['k', 48, 18, 57, 18, 62, 32, 53, 33], ['k', 33, 18, 41, 18, 37, 29, 30, 29], ['g', 4, 10, 27, 10, 27, 12.5, 7, 12.5, 7, 22, 27, 15, 27, 18, 4, 25]],
  famas: [['k', 8, 9, 62, 9, 62, 20, 34, 21, 10, 23], ['g', 62, 12, 94, 12, 94, 14.5, 62, 14.5], ['k', 24, 5, 64, 5, 64, 7, 58, 9, 28, 9], ['g', 22, 21, 31, 21, 32, 33, 24, 33], ['k', 46, 20, 54, 20, 52, 30, 44, 30]],
  ak47: [['k', 28, 10, 62, 10, 62, 18, 28, 18], ['g', 62, 11, 97, 11, 97, 13, 62, 13], ['w', 58, 9, 78, 9, 78, 16, 58, 17], ['w', 2, 12, 28, 11, 28, 17, 4, 23], ['g', 45, 18, 55, 18, 59, 25, 65, 31, 58, 34, 50, 27], ['w', 32, 18, 40, 18, 35, 29, 28, 28], ['g', 90, 6, 92, 6, 92, 11, 90, 11]],
  m4a1: [['k', 27, 9, 62, 9, 62, 18, 27, 18], ['k', 62, 9, 82, 9, 82, 16, 62, 16], ['g', 82, 11, 98, 11, 98, 13.5, 82, 13.5], ['k', 3, 10, 27, 10, 27, 15, 17, 16, 4, 22], ['g', 46, 18, 55, 18, 58, 32, 49, 33], ['k', 33, 18, 40, 18, 36, 29, 29, 28], ['g', 36, 4, 56, 4, 56, 8, 36, 8], ['l', 64, 10.5, 80, 10.5, 80, 11.8, 64, 11.8]],
  awp: [['t', 3, 11, 30, 11, 58, 12, 58, 19, 34, 20, 26, 28, 19, 27, 21, 21, 4, 24], ['k', 34, 9, 62, 9, 62, 13, 34, 13], ['g', 62, 10, 99, 10, 99, 12.5, 62, 12.5], ['k', 32, 2, 58, 2, 60, 4, 60, 6, 58, 8, 32, 8, 30, 6, 30, 4], ['k', 42, 19, 50, 19, 50, 25, 42, 25], ['k', 94, 8.5, 99, 8.5, 99, 14, 94, 14]],
};
Object.assign(GUN, {
  p250: [['k', 30, 8, 66, 8, 68, 11, 66, 16, 32, 16], ['g', 31, 16, 58, 16, 56, 20, 46, 20, 43, 33, 30, 33, 34, 20], ['l', 33, 9, 64, 9, 64, 10.5, 33, 10.5]],
  tec9: [['k', 24, 8, 66, 8, 66, 17, 24, 17], ['g', 66, 10, 80, 10, 80, 14, 66, 14], ['g', 26, 17, 36, 17, 32, 31, 23, 31], ['k', 47, 17, 56, 17, 56, 34, 47, 34], ['l', 68, 11, 78, 11, 78, 12, 68, 12]],
  fiveseven: [['g', 29, 8, 72, 8, 72, 15, 31, 16], ['w', 31, 16, 62, 15, 59, 20, 46, 20, 42, 33, 30, 33, 33, 21], ['l', 31, 9, 70, 9, 70, 10.2, 31, 10.2]],
  m4a4: [['k', 27, 9, 60, 9, 60, 18, 27, 18], ['g', 60, 9, 78, 9, 78, 17, 60, 17], ['k', 78, 11, 92, 11, 92, 13.5, 78, 13.5], ['k', 3, 11, 27, 11, 27, 14, 14, 14, 14, 21, 3, 22], ['g', 46, 18, 55, 18, 60, 32, 51, 34], ['k', 33, 18, 40, 18, 36, 29, 29, 28], ['g', 32, 4, 52, 4, 52, 7, 32, 7], ['k', 74, 5, 77, 5, 77, 10, 74, 10]],
  ssg08: [['g', 3, 12, 30, 12, 56, 13, 56, 18, 34, 19, 26, 26, 19, 26, 21, 20, 4, 22], ['k', 34, 10, 60, 10, 60, 13, 34, 13], ['k', 60, 11, 98, 11, 98, 12.6, 60, 12.6], ['k', 34, 4, 56, 4, 58, 6, 56, 8, 34, 8], ['k', 44, 18, 50, 18, 50, 23, 44, 23]],
  knife: [['l', 44, 12, 80, 12, 88, 17, 80, 20, 44, 20], ['g', 44, 12, 80, 12, 82, 14, 44, 14], ['k', 40, 9, 44, 9, 44, 23, 40, 23], ['k', 16, 12, 40, 12, 40, 20, 18, 21]],
} satisfies Partial<Record<GunId, Part[]>>);
const TONE = { k: '#23262e', g: '#4b515e', w: '#9a5b2c', t: '#5d7048', l: '#aab2bf' };
const icons = new Map<string, string>();
export function gunIcon(id: GunId | Nade, mono?: string): string {
  const key = id + (mono ?? ''), old = icons.get(key);
  if (old) return old;
  const [c, g] = canvas(200, 72); g.scale(2, 2); g.translate(0, 1);
  if (id in GUN) for (const [t, ...p] of (GUN as unknown as Record<GunId, Part[]>)[id as GunId]) { g.fillStyle = mono ?? TONE[t]; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); if (!mono) { g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 0.6; g.stroke(); } }
  else grenade(g, id as Nade, mono);
  const url = c.toDataURL(); icons.set(key, url); return url;
}
export const NADE_COLOR: Record<Nade, string> = { smoke: '#3fa351', flash: '#e4e8ee', he: '#d63a2c', molotov: '#e08a2c' };
/** Grenades, standing up around (50, 18): red HE, green smoke, pale flashbang, and a bottle with a burning rag. */
function grenade(g: G, k: Nade, mono?: string) {
  const line = (w = 1.1) => { if (!mono) { g.strokeStyle = 'rgba(12,12,20,.75)'; g.lineWidth = w; g.stroke(); } }, fill = (c: string) => { g.fillStyle = mono ?? c; g.fill(); line(); };
  g.lineJoin = 'round';
  if (k === 'molotov') {
    g.beginPath(); g.moveTo(47, 9); g.lineTo(53, 9); g.lineTo(53, 14); g.quadraticCurveTo(58, 16, 58, 20); g.lineTo(58, 31); g.quadraticCurveTo(58, 33, 56, 33); g.lineTo(44, 33); g.quadraticCurveTo(42, 33, 42, 31); g.lineTo(42, 20); g.quadraticCurveTo(42, 16, 47, 14); g.closePath(); fill('#4f8a5b');
    if (!mono) { g.fillStyle = '#d98a24'; g.fillRect(43.2, 21, 13.6, 10.6); g.fillStyle = '#f1e4c3'; g.fillRect(43.2, 23, 13.6, 5); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(44.4, 18, 1.8, 13); }
    g.beginPath(); g.moveTo(47.5, 10); g.lineTo(46, 5.5); g.lineTo(54.5, 6); g.lineTo(52.5, 10); g.closePath(); fill('#efe6d2');
    g.beginPath(); g.moveTo(45, 7); g.quadraticCurveTo(41.5, 1.5, 48, -0.5); g.quadraticCurveTo(48, 2, 50.5, -1); g.quadraticCurveTo(59, 1, 55, 7.5); g.quadraticCurveTo(50, 9.5, 45, 7); g.fillStyle = mono ?? '#ff7a1f'; g.fill();
    if (!mono) { g.fillStyle = '#ffe27a'; g.beginPath(); g.ellipse(50, 4.8, 2.8, 2.9, 0, 0, 7); g.fill(); }
    return;
  }
  g.beginPath(); g.moveTo(47, 8); g.lineTo(47, 4); g.lineTo(58, 4); g.lineTo(61.5, 17); g.lineTo(59, 17.5); g.lineTo(55.5, 8); g.closePath(); fill('#aeb6c0'); // lever
  if (!mono) { g.beginPath(); g.arc(43.3, 6, 2.8, 0, 7); g.strokeStyle = '#d9c06a'; g.lineWidth = 1.4; g.stroke(); }
  if (k === 'he') {
    g.beginPath(); g.ellipse(50, 21, 10.2, 11.8, 0, 0, 7); fill('#d63a2c');
    if (!mono) { g.save(); g.clip(); g.strokeStyle = 'rgba(80,8,8,.5)'; g.lineWidth = 1.2; for (const y of [14.5, 20.5, 26.5]) { g.beginPath(); g.moveTo(38, y); g.lineTo(62, y); g.stroke(); } for (const x of [45.5, 54.5]) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x, 34); g.stroke(); } g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(46, 15.5, 2.8, 4, 0.5, 0, 7); g.fill(); g.restore(); }
    return;
  }
  round(g, 42, 9, 16, 24, 3); fill(k === 'smoke' ? '#3fa351' : '#e4e8ee');
  if (mono) return;
  if (k === 'smoke') { g.fillStyle = '#1f5e2d'; g.fillRect(42.6, 14, 14.8, 2.4); g.fillStyle = '#d9f2cf'; g.fillRect(42.6, 19, 14.8, 5); g.fillStyle = '#1f5e2d'; g.fillRect(42.6, 28, 14.8, 2.4); }
  else { g.fillStyle = '#8b95a3'; g.fillRect(42.6, 11.5, 14.8, 2.6); g.fillRect(42.6, 28, 14.8, 2.6); g.fillStyle = '#5d6673'; for (const y of [18, 23.5]) for (const x of [45.8, 50, 54.2]) { g.beginPath(); g.arc(x, y, 1.35, 0, 7); g.fill(); } }
  g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(43.6, 10, 1.8, 22);
}

// --- Soldiers, from above. Drawn facing right at the origin ---------------------------------
const LONG: Record<GunId, number> = { knife: 6, p250: 10, tec9: 12, fiveseven: 10, m4a4: 20, ssg08: 26, glock: 9, usp: 12, deagle: 11, mac10: 12, mp9: 13, galil: 20, famas: 18, ak47: 20, m4a1: 20, awp: 27 };
export function soldier(g: G, color: string, gun: GunId, stride: number, kick: number, bomb: boolean, armor = true, helmet = true, kit = false) {
  const dark = tint(color, -0.45), cloth = tint(color, -0.18), swing = Math.sin(stride) * 6;
  g.fillStyle = '#1b1c24'; for (const s of [1, -1]) { round(g, -5 + swing * s, s * 5.5 - 2.7, 11, 5.4, 2.5); g.fill(); }
  g.fillStyle = '#3a3a35'; round(g, -13, -6.5, 8, 13, 3); g.fill(); g.fillStyle = bomb ? '#e8b23a' : 'rgba(255,255,255,.14)'; round(g, -12, bomb ? -4 : -5, bomb ? 5 : 2, bomb ? 8 : 10, 1); g.fill();
  const body = g.createLinearGradient(0, -12, 0, 12); body.addColorStop(0, tint(color, 0.16)); body.addColorStop(1, dark); g.fillStyle = body; g.beginPath(); g.ellipse(-1, 0, 7.5, 12, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(10,10,20,.65)'; g.lineWidth = 1.1; g.stroke();
  if (armor) { g.fillStyle = '#2b2e38'; round(g, -4, -7, 7.5, 14, 2.5); g.fill(); g.fillStyle = 'rgba(255,255,255,.16)'; for (const y of [-5, -1, 3]) g.fillRect(1, y, 2, 2.6); }
  if (kit) { g.fillStyle = '#4fc3e8'; round(g, -7, 8, 7, 3.6, 1); g.fill(); }
  const x = 8 - kick * 3, n = LONG[gun];
  g.lineCap = 'round'; g.lineWidth = 5; g.strokeStyle = cloth; g.beginPath(); g.moveTo(0, 9.5); g.lineTo(x + 1, 4.5); g.moveTo(0, -9.5); g.lineTo(x + (n > 14 ? 8 : 2), -0.5); g.stroke();
  if (gun === 'knife') { g.fillStyle = '#e4e9ef'; g.beginPath(); g.moveTo(x + 2, 2.4); g.lineTo(x + 11, 3.4); g.lineTo(x + 2, 5); g.fill(); }
  else { g.fillStyle = gun === 'awp' ? '#5d7048' : gun === 'ak47' || gun === 'galil' ? '#80491f' : '#30343f'; round(g, x - 5, 0.6, n * 0.62, 4, 1.4); g.fill(); g.fillStyle = '#17181f'; g.fillRect(x + n * 0.3, 1.5, n * 0.75, 2.1); if (n > 14) { g.fillRect(x + 3, 4, 3, 4); } if (gun === 'awp' || gun === 'ssg08') { round(g, x - 1, -1.2, 10, 2.6, 1); g.fill(); } }
  g.fillStyle = '#d9a981'; g.beginPath(); g.arc(x + 1, 3.6, 2.4, 0, 7); g.arc(x + (n > 14 ? 8 : 2), 1, 2.4, 0, 7); g.fill();
  if (!helmet) { // a cap instead
    g.fillStyle = tint(color, -0.62); g.beginPath(); g.arc(0, 0, 5.8, 0, 7); g.fill(); g.strokeStyle = 'rgba(10,10,20,.7)'; g.lineWidth = 1.1; g.stroke(); g.fillStyle = tint(color, -0.4); g.beginPath(); g.ellipse(4.4, 0, 3.6, 4.4, 0, -1.57, 1.57); g.fill(); return;
  }
  const h = g.createRadialGradient(-2, -2.5, 1, 0, 0, 7.4); h.addColorStop(0, tint(color, 0.42)); h.addColorStop(1, tint(color, -0.4)); g.fillStyle = h; g.beginPath(); g.arc(0, 0, 6.8, 0, 7); g.fill(); g.strokeStyle = 'rgba(10,10,20,.7)'; g.lineWidth = 1.1; g.stroke();
  g.fillStyle = '#15161d'; g.beginPath(); g.arc(0, 0, 6.6, -0.75, 0.75); g.arc(0, 0, 4, 0.7, -0.7, true); g.fill(); g.fillStyle = 'rgba(150,220,255,.7)'; g.fillRect(4.3, -3, 1.2, 3);
}

// --- Crests and portraits ------------------------------------------------------------------------
const cached = (key: string, w: number, h: number, draw: (g: G) => void) => { const old = icons.get(key); if (old) return old; const [c, g] = canvas(w * 2, h * 2); g.scale(2, 2); draw(g); const u = c.toDataURL(); icons.set(key, u); return u; };
/** Small equipment pictures, drawn in one colour. */
export type Gear = 'kevlar' | 'helmet' | 'kit' | 'bomb' | 'head' | 'health' | 'blind';
export const gearIcon = (k: Gear, col = '#e9ecf5') => cached(`g${k}${col}`, 24, 24, (g) => {
  g.fillStyle = g.strokeStyle = col; g.lineCap = g.lineJoin = 'round'; g.lineWidth = 2;
  const poly = (...p: number[]) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
  if (k === 'kevlar') poly(5, 3, 9, 3, 12, 7, 15, 3, 19, 3, 21, 9, 19, 12, 19, 21, 5, 21, 5, 12, 3, 9);
  else if (k === 'helmet') { g.beginPath(); g.arc(12, 13, 9, 3.14, 6.29); g.lineTo(21, 17); g.lineTo(16, 17); g.lineTo(15, 14); g.lineTo(3, 14); g.fill(); }
  else if (k === 'kit') { g.lineWidth = 2.6; g.beginPath(); g.moveTo(7, 3); g.quadraticCurveTo(7, 9, 12, 11); g.quadraticCurveTo(17, 9, 17, 3); g.moveTo(12, 11); g.lineTo(7, 21); g.moveTo(12, 11); g.lineTo(17, 21); g.stroke(); }
  else if (k === 'bomb') { g.fillRect(3, 8, 5, 12); g.fillRect(9.5, 8, 5, 12); g.fillRect(16, 8, 5, 12); g.beginPath(); g.moveTo(6, 8); g.quadraticCurveTo(9, 2, 18, 4); g.stroke(); }
  else if (k === 'blind') { g.beginPath(); g.moveTo(2, 12); g.quadraticCurveTo(12, 1, 22, 12); g.quadraticCurveTo(12, 23, 2, 12); g.stroke(); g.beginPath(); g.arc(12, 12, 3, 0, 7); g.fill(); g.lineWidth = 2.6; g.beginPath(); g.moveTo(4, 21); g.lineTo(20, 3); g.stroke(); }
  else if (k === 'head') { g.beginPath(); g.arc(12, 12, 6.5, 0, 7); g.moveTo(12, 1); g.lineTo(12, 8); g.moveTo(12, 16); g.lineTo(12, 23); g.moveTo(1, 12); g.lineTo(8, 12); g.moveTo(16, 12); g.lineTo(23, 12); g.stroke(); }
  else poly(9, 3, 15, 3, 15, 9, 21, 9, 21, 15, 15, 15, 15, 21, 9, 21, 9, 15, 3, 15, 3, 9, 9, 9);
});
export const crest = (id: number, tag: string, color: string) => cached(`c${id}${tag}${color}`, 64, 72, (g) => {
  const path = () => { g.beginPath(); if (id % 3 === 0) { g.moveTo(32, 3); g.lineTo(60, 12); g.lineTo(57, 44); g.quadraticCurveTo(50, 62, 32, 69); g.quadraticCurveTo(14, 62, 7, 44); g.lineTo(4, 12); } else if (id % 3 === 1) { for (let i = 0; i < 6; i++) g.lineTo(32 + Math.sin(i * 1.047) * 30, 36 - Math.cos(i * 1.047) * 33); } else g.arc(32, 36, 30, 0, 7); g.closePath(); };
  path(); const k = g.createLinearGradient(0, 0, 64, 72); k.addColorStop(0, tint(color, 0.22)); k.addColorStop(1, tint(color, -0.35)); g.fillStyle = k; g.fill(); g.save(); g.clip(); g.fillStyle = 'rgba(255,255,255,.17)';
  const m = Math.floor(id / 3) % 5; if (m === 0) for (let i = -60; i < 90; i += 18) { g.beginPath(); g.moveTo(i, 72); g.lineTo(i + 9, 72); g.lineTo(i + 45, 0); g.lineTo(i + 36, 0); g.fill(); } else if (m === 1) g.fillRect(32, 0, 40, 80); else if (m === 2) { g.beginPath(); g.moveTo(0, 72); g.lineTo(32, 30); g.lineTo(64, 72); g.fill(); } else if (m === 3) for (const r of [28, 14]) { g.beginPath(); g.arc(32, 72, r, 0, 7); g.fill(); } else { g.fillRect(0, 26, 64, 20); }
  g.restore(); path(); g.lineWidth = 3; g.strokeStyle = tint(color, -0.6); g.stroke(); g.fillStyle = '#fff'; g.font = `800 ${tag.length > 3 ? 17 : 21}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 4; g.fillText(tag, 32, 38);
});
export const portrait = (id: number, color: string) => cached(`p${id}${color}`, 56, 56, (g) => {
  const n = (s: number) => hash(id, s, 77), skin = ['#f3cfb0', '#e2b08a', '#c98f66', '#a16c47', '#6f4630'][Math.floor(n(1) * 5)], hair = ['#1f1a1c', '#3b2820', '#6b4526', '#b98a4a', '#8a3b22', '#3d4454'][Math.floor(n(2) * 6)], style = Math.floor(n(3) * 6), w = 12.5 + n(4) * 2.5;
  const bg = g.createLinearGradient(0, 0, 0, 56); bg.addColorStop(0, tint(color, 0.5)); bg.addColorStop(1, tint(color, -0.15)); g.fillStyle = bg; round(g, 0, 0, 56, 56, 8); g.fill(); g.clip();
  g.fillStyle = tint(color, -0.45); g.beginPath(); g.ellipse(28, 60, 23, 17, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(26.5, 46, 3, 10); g.fillStyle = tint(skin, -0.16); g.fillRect(23, 36, 10, 11);
  if (style === 3) { g.fillStyle = hair; g.beginPath(); g.ellipse(28, 28, w + 4, 18, 0, 0, 7); g.fill(); }
  g.fillStyle = skin; g.beginPath(); g.ellipse(28, 27, w, 15.5, 0, 0, 7); g.fill(); g.beginPath(); g.arc(28 - w, 28, 3, 0, 7); g.arc(28 + w, 28, 3, 0, 7); g.fill();
  g.fillStyle = 'rgba(60,20,30,.13)'; g.beginPath(); g.ellipse(33, 30, w - 5, 13, 0, 0, 7); g.fill();
  g.fillStyle = '#fff'; for (const x of [22.5, 33.5]) { g.beginPath(); g.ellipse(x, 27, 3, 2.1, 0, 0, 7); g.fill(); } g.fillStyle = '#23202a'; for (const x of [22.8, 33.2]) { g.beginPath(); g.arc(x, 27, 1.6, 0, 7); g.fill(); }
  g.strokeStyle = tint(hair, -0.2); g.lineWidth = 1.8; g.lineCap = 'round'; const b = n(5) * 2 - 1; g.beginPath(); g.moveTo(19.5, 23 + b); g.lineTo(25.5, 22.6); g.moveTo(30.5, 22.6); g.lineTo(36.5, 23 + b); g.stroke(); g.strokeStyle = tint(skin, -0.32); g.lineWidth = 1.4; g.beginPath(); g.moveTo(28, 27); g.lineTo(27, 32); g.lineTo(29, 32.4); g.moveTo(24, 36.6); g.quadraticCurveTo(28, 37.5 + n(6) * 2.5, 32, 36.4); g.stroke();
  if (n(7) > 0.55) { g.fillStyle = fade(hair, n(7) > 0.8 ? 0.85 : 0.28); g.beginPath(); g.ellipse(28, 38, w - 2.5, 6, 0, 0, 3.15); g.fill(); }
  g.fillStyle = hair; g.beginPath(); if (style === 0) { g.ellipse(28, 17, w + 0.5, 7.5, 0, 3.14, 6.29); g.fill(); } else if (style === 1) { g.moveTo(28 - w - 1, 24); g.quadraticCurveTo(14, 7, 30, 8); g.quadraticCurveTo(44, 8, 28 + w + 1, 25); g.quadraticCurveTo(36, 15, 26, 18); g.quadraticCurveTo(19, 18, 28 - w - 1, 24); g.fill(); } else if (style === 2) { for (let i = 0; i < 7; i++) { g.moveTo(15 + i * 3.8, 20); g.lineTo(16 + i * 3.8, 6 + (i % 2) * 3); g.lineTo(20 + i * 3.8, 19); } g.fill(); } else if (style === 4) { g.fillStyle = tint(color, -0.5); g.ellipse(28, 18, w + 1.5, 9.5, 0, 3.14, 6.29); g.fill(); round(g, 13, 16.5, 24, 3.4, 1.7); g.fill(); } else { g.ellipse(28, 17.5, w + 1, 9, 0, 3.14, 6.29); g.fill(); }
  if (n(8) > 0.6) { g.strokeStyle = '#1b1d26'; g.lineWidth = 2.4; g.beginPath(); g.arc(28, 25, w + 3.5, 3.4, 6.02); g.stroke(); g.fillStyle = '#1b1d26'; for (const x of [28 - w - 4.5, 28 + w - 1]) { round(g, x, 23, 5.5, 10, 2.5); g.fill(); } }
});
export type { Pt };
