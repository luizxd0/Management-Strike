// The bomb going off: a flash, a rolling fireball, burning debris, a dust wave, ground fires and a smoke column.
import { PX, canvas, fade } from './art.ts';

type G = CanvasRenderingContext2D;
type Kind = 'fire' | 'smoke' | 'dust';
interface Puff { x: number; y: number; vx: number; vy: number; age: number; life: number; r0: number; r1: number; turn: number; spin: number; look: number; kind: Kind; drag: number; heat: number }
interface Chunk { x: number; y: number; z: number; vx: number; vy: number; vz: number; turn: number; spin: number; size: number; hot: boolean; rest: number }
interface Ember { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; sway: number }
interface Patch { x: number; y: number; size: number; until: number; from: number }

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const TAU = Math.PI * 2, LOOKS = 5;
/** Fire cools as it ages: white, yellow, orange, red, then soot. */
const HEAT = ['#fffbe6', '#ffe58a', '#ffc042', '#ff9120', '#f2600f', '#c23a0c', '#7a2510', '#35201c'];
const SMOKE = ['#4a3a34', '#332e30', '#242329'], DUST = ['#cdb48c', '#a8926f'];

/** Lumpy cloud shapes, drawn once per colour. Turning them gives the billowing look. */
const clouds = new Map<string, HTMLCanvasElement>();
function cloud(color: string, look: number): HTMLCanvasElement {
  const key = color + look; let c = clouds.get(key); if (c) return c;
  const [k, g] = canvas(128, 128);
  const blob = (x: number, y: number, r: number, col: string, a: number) => { const s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, fade(col, a)); s.addColorStop(0.55, fade(col, a * 0.7)); s.addColorStop(1, fade(col, 0)); g.fillStyle = s; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  for (let i = 0; i < 11; i++) { const a = i * 2.4 + look * 1.3, d = 8 + ((i * 7 + look * 5) % 26); blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 15 + ((i * 5 + look * 3) % 13), color, 0.75); }
  // A lit side and a shaded side make each lump look round.
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 6; i++) { const a = i * 1.9 + look, d = 10 + ((i * 9 + look) % 24); blob(60 + Math.cos(a) * d, 58 + Math.sin(a) * d, 11, '#ffffff', 0.16); blob(70 + Math.cos(a) * d, 73 + Math.sin(a) * d, 12, '#000000', 0.2); }
  clouds.set(key, (c = k)); return c;
}

export class Boom {
  age = 0; private puffs: Puff[] = []; private chunks: Chunk[] = []; private embers: Ember[] = []; private patches: Patch[] = []; private owed = { fire: 0, smoke: 0, flame: 0 };
  readonly x: number; readonly y: number; private calm: boolean;
  /** `x` and `y` are in map cells. `open` says whether a cell is walkable, so ground fires stay off the walls. */
  constructor(x: number, y: number, open: (x: number, y: number) => boolean) {
    this.x = x * PX; this.y = y * PX; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (let i = 0; i < 95; i++) { const a = rnd(0, TAU), v = rnd(40, 640) * Math.sqrt(Math.random()); this.fire(this.x, this.y, Math.cos(a) * v, Math.sin(a) * v, rnd(0.9, 2.1), rnd(22, 40), rnd(75, 135), 3); }
    for (let i = 0; i < 64; i++) { const a = (i / 64) * TAU + rnd(-0.05, 0.05), v = rnd(760, 980); this.puff('dust', this.x, this.y, Math.cos(a) * v, Math.sin(a) * v, rnd(0.9, 1.5), 16, rnd(55, 85), 2.7); }
    for (let i = 0; i < 34; i++) { const a = rnd(0, TAU), v = rnd(110, 430); this.chunks.push({ x: this.x, y: this.y, z: 6, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(170, 430), turn: rnd(0, TAU), spin: rnd(-14, 14), size: rnd(3, 8), hot: i % 3 !== 0, rest: 0 }); }
    for (let i = 0; i < 150; i++) this.ember(rnd(60, 760));
    for (let i = 0; i < 260 && this.patches.length < 34; i++) { const a = rnd(0, TAU), d = rnd(0.3, 6.5), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d; if (open(px, py)) this.patches.push({ x: px * PX, y: py * PX, size: rnd(0.7, 1.25) * (1.25 - d / 11), from: d * 0.035, until: rnd(2.4, 6) }); }
  }
  get shake() { return this.calm ? 0 : this.age < 0.9 ? 34 * Math.exp(-this.age * 3.4) : 0; }

  private puff(kind: Kind, x: number, y: number, vx: number, vy: number, life: number, r0: number, r1: number, drag: number, heat = 0) { if (this.puffs.length < 720) this.puffs.push({ x, y, vx, vy, age: 0, life, r0, r1, turn: rnd(0, TAU), spin: rnd(-1.4, 1.4), look: Math.floor(Math.random() * LOOKS), kind, drag, heat }); }
  private fire(x: number, y: number, vx: number, vy: number, life: number, r0: number, r1: number, drag: number, heat = 0) { this.puff('fire', x, y, vx, vy, life, r0, r1, drag, heat); }
  private ember(speed: number) { const a = rnd(0, TAU), v = speed * Math.sqrt(Math.random()); this.embers.push({ x: this.x + rnd(-20, 20), y: this.y + rnd(-20, 20), vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: rnd(0.7, 2.8), size: rnd(1.2, 3.4), sway: rnd(0, TAU) }); }
  /** How many to emit this frame at `rate` per second, carrying the remainder. */
  private due(k: 'fire' | 'smoke' | 'flame', rate: number, dt: number) { this.owed[k] += rate * dt; const n = Math.floor(this.owed[k]); this.owed[k] -= n; return n; }

  private step(dt: number) {
    this.age += dt; const t = this.age;
    if (t < 0.55) for (let i = this.due('fire', 130, dt); i > 0; i--) { const a = rnd(0, TAU), d = rnd(0, 95); this.fire(this.x + Math.cos(a) * d, this.y + Math.sin(a) * d, Math.cos(a) * rnd(20, 170), Math.sin(a) * rnd(20, 170) - 40, rnd(0.6, 1.4), rnd(20, 38), rnd(60, 105), 2); }
    if (t > 0.3 && t < 4) for (let i = this.due('smoke', 44, dt); i > 0; i--) { const a = rnd(0, TAU), d = rnd(0, 80); this.puff('smoke', this.x + Math.cos(a) * d, this.y + Math.sin(a) * d * 0.7, rnd(-10, 46), rnd(-150, -60), rnd(1.8, 3.2), rnd(30, 48), rnd(105, 165), 0.3); }
    const burning = this.patches.filter((p) => t > p.from && t < p.until);
    if (burning.length) for (let i = this.due('flame', burning.length * 17, dt); i > 0; i--) { const p = burning[Math.floor(Math.random() * burning.length)]; this.fire(p.x + rnd(-11, 11) * p.size, p.y + rnd(-5, 7) * p.size, rnd(-9, 9), rnd(-75, -34), rnd(0.35, 0.8), rnd(15, 24) * p.size, rnd(4, 9), 0.4, 0.17); if (Math.random() < 0.18) this.embers.push({ x: p.x, y: p.y, vx: rnd(-20, 20), vy: rnd(-90, -40), age: 0, life: rnd(0.6, 1.6), size: rnd(1, 2.4), sway: rnd(0, TAU) }); }
    for (const p of this.puffs) { const d = Math.exp(-p.drag * dt); p.age += dt; p.vx *= d; p.vy *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.turn += p.spin * dt; if (p.kind === 'fire' && p.heat === 0) p.vy -= 26 * dt; }
    for (const c of this.chunks) {
      if (c.rest) continue;
      c.vz -= 620 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.turn += c.spin * dt;
      if (c.hot && Math.random() < dt * 42) this.fire(c.x, c.y - c.z, rnd(-10, 10), rnd(-16, 4), rnd(0.25, 0.5), c.size * 1.7, 4, 1, 0.1);
      if (c.z <= 0) { c.z = 0; if (c.vz < -150) { c.vz *= -0.32; c.vx *= 0.45; c.vy *= 0.45; } else c.rest = t; }
    }
    for (const e of this.embers) { const d = Math.exp(-1.9 * dt); e.age += dt; e.vx = e.vx * d + Math.sin(e.age * 5 + e.sway) * 34 * dt; e.vy = e.vy * d - 48 * dt; e.x += e.vx * dt; e.y += e.vy * dt; }
    this.puffs = this.puffs.filter((p) => p.age < p.life); this.embers = this.embers.filter((e) => e.age < e.life);
  }

  /** Burns the ground. Drawn once onto the layer that keeps marks for the round. */
  scorch(g: G) {
    const { x, y } = this, s = g.createRadialGradient(x, y, 6, x, y, 185);
    s.addColorStop(0, 'rgba(8,6,8,.92)'); s.addColorStop(0.35, 'rgba(18,12,12,.72)'); s.addColorStop(0.7, 'rgba(30,20,16,.32)'); s.addColorStop(1, 'rgba(30,20,16,0)'); g.fillStyle = s; g.fillRect(x - 185, y - 185, 370, 370);
    g.strokeStyle = 'rgba(14,10,10,.13)'; g.lineCap = 'round';
    for (let i = 0; i < 90; i++) { const a = rnd(0, TAU), r = rnd(90, 235); g.lineWidth = rnd(3, 26); g.beginPath(); g.moveTo(x + Math.cos(a) * 55, y + Math.sin(a) * 55); g.lineTo(x + Math.cos(a + rnd(-0.07, 0.07)) * r, y + Math.sin(a + rnd(-0.07, 0.07)) * r); g.stroke(); }
  }

  draw(g: G, dt: number) {
    if (dt > 0) this.step(Math.min(dt, 0.12));
    const { x, y, age: t } = this, glow = (r: number, a: number, inner: string, outer: string) => { if (a <= 0.004) return; const s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, inner); s.addColorStop(0.4, outer); s.addColorStop(1, 'rgba(255,90,20,0)'); g.globalAlpha = Math.min(1, a); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); };
    const put = (p: Puff, color: string, a: number, r: number) => { g.globalAlpha = Math.max(0, Math.min(1, a)); g.setTransform(base.translate(p.x, p.y).rotate((p.turn * 180) / Math.PI)); g.drawImage(cloud(color, p.look), -r * 1.35, -r * 1.35, r * 2.7, r * 2.7); };
    const base = g.getTransform();
    g.save();
    // Firelight on everything around, flickering while the ground burns.
    g.globalCompositeOperation = 'lighter';
    glow(620, 0.95 * Math.exp(-t * 1.5) + (t < 5.5 ? 0.2 * (1 + 0.25 * Math.sin(t * 23) + 0.15 * Math.sin(t * 41)) * Math.min(1, (5.5 - t) / 2) : 0), 'rgba(255,190,90,.9)', 'rgba(255,110,30,.4)');
    g.globalCompositeOperation = 'source-over';
    for (const c of this.chunks) if (c.rest || c.z < 30) this.chunk(g, c);
    const each = (kind: Kind, fn: (p: Puff, q: number) => void) => { for (const p of this.puffs) if (p.kind === kind) fn(p, p.age / p.life); g.setTransform(base); };
    each('dust', (p, q) => put(p, DUST[p.look % 2], (1 - q) * 0.5, p.r0 + (p.r1 - p.r0) * Math.sqrt(q)));
    const smoke = () => each('smoke', (p, q) => put(p, SMOKE[p.look % 3], Math.min(1, q * 5) * (1 - q) * 0.95, p.r0 + (p.r1 - p.r0) * q));
    if (t < 1.1) smoke();
    // Oldest fire first, so hot fresh flame rolls over the sooty edge.
    each('fire', (p, q) => { const k = Math.min(HEAT.length - 1, Math.floor((p.heat + Math.pow(q, 0.62) * (1 - p.heat * 2)) * HEAT.length)); put(p, HEAT[k], q < 0.6 ? 0.95 : (1 - q) * 2.4, p.r0 + (p.r1 - p.r0) * Math.sqrt(q)); });
    // Once the fireball is spent, smoke rolls over what still burns.
    if (t >= 1.1) smoke();
    g.globalCompositeOperation = 'lighter';
    each('fire', (p, q) => { if (q < 0.45) put(p, '#ff8a20', (0.45 - q) * 0.55, (p.r0 + (p.r1 - p.r0) * Math.sqrt(q)) * 0.9); });
    for (const e of this.embers) { const q = e.age / e.life; g.globalAlpha = (1 - q) * (0.65 + 0.35 * Math.sin(e.age * 31 + e.sway)); g.strokeStyle = q < 0.4 ? '#ffe9a8' : '#ff8a30'; g.lineWidth = e.size; g.lineCap = 'round'; g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(e.x - e.vx * 0.022, e.y - e.vy * 0.022); g.stroke(); }
    // Shock wave: a bright front with a thinner one just behind it.
    for (const [late, w, col] of [[0, 16, '#fff3d6'], [0.07, 7, '#ffb560']] as const) { const q = (t - late) / 0.55; if (q > 0 && q < 1) { g.globalAlpha = (1 - q) * 0.85; g.strokeStyle = col; g.lineWidth = w * (1 - q) + 1; g.beginPath(); g.arc(x, y, 30 + 560 * Math.sqrt(q), 0, TAU); g.stroke(); } }
    if (t < 0.5) glow(this.calm ? 200 : 900, (this.calm ? 0.35 : 1) * (t < 0.07 ? 1 : Math.exp(-(t - 0.07) * 9)), '#ffffff', 'rgba(255,240,200,.85)');
    g.globalCompositeOperation = 'source-over';
    for (const c of this.chunks) if (!c.rest && c.z >= 30) this.chunk(g, c);
    g.restore(); g.globalAlpha = 1;
  }
  private chunk(g: G, c: Chunk) {
    g.globalAlpha = 0.35; g.fillStyle = '#000'; g.beginPath(); g.ellipse(c.x, c.y + 2, c.size, c.size * 0.6, 0, 0, TAU); g.fill();
    g.save(); g.globalAlpha = 1; g.translate(c.x, c.y - c.z); g.rotate(c.turn); g.fillStyle = c.hot ? '#3a1c12' : '#23212a'; g.fillRect(-c.size, -c.size * 0.55, c.size * 2, c.size * 1.1);
    const heat = c.hot ? Math.max(0, 1 - (c.rest ? (this.age - c.rest) / 1.8 : 0)) : 0; if (heat) { g.globalAlpha = heat; g.fillStyle = '#ff7a24'; g.fillRect(-c.size, -c.size * 0.55, c.size * 2, c.size * 0.45); }
    g.restore();
  }
}
