// The match view: camera, soldiers, light and particles. Reads the simulation, never changes it.
import { Boom } from './boom.ts';
import { MW, isOpen, type Pt } from './engine/maps.ts';
import { FIRE_R, FLASH_R, SMOKE_R, PLANT, DEFUSE, inHand, type Blast, type Fighter, type Kill, type Match, type Shot } from './engine/match.ts';
import { FONT, NADE_COLOR, SIDE_COLOR, PX, VH, VW, canvas, fade, gunIcon, gearIcon, mapImage, round, soldier, tint } from './art.ts';

type G = CanvasRenderingContext2D;
interface Bit { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; grow: number; color: string; glow: boolean; drag: number }
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** Soft round sprites are far cheaper than building a gradient for every particle. */
const softs = new Map<string, HTMLCanvasElement>();
function soft(color: string) { let c = softs.get(color); if (!c) { const [k, g] = canvas(64, 64), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, color); r.addColorStop(0.45, fade(color, 0.55)); r.addColorStop(1, fade(color, 0)); g.fillStyle = r; g.fillRect(0, 0, 64, 64); softs.set(color, (c = k)); } return c; }
const puff = (g: G, color: string, x: number, y: number, r: number, a: number) => { if (a <= 0 || r <= 0) return; g.globalAlpha = Math.min(1, a); g.drawImage(soft(color), x - r, y - r, r * 2, r * 2); };

export class Scene {
  m: Match; cones = true; auto = true; labels = true; steps = true; private rings: { x: number; y: number; t: number; r: number; life: number; color: string }[] = []; private glare: { x: number; y: number; t: number; edge: Path2D }[] = []; private pics = new Map<string, HTMLImageElement>(); cam = { x: VW / 2, y: VH / 2, z: 1 };
  private boom: Boom | null = null; private bits: Bit[] = []; private marks: HTMLCanvasElement; private mg: G; private old = new WeakSet<object>(); private walk = new Map<Fighter, number>(); private kick = new Map<Fighter, number>(); private health = new Map<Fighter, number>(); private shake = 0; private time = 0; private round = 0; private down = new Map<Fighter, { x: number; y: number; ang: number; t: number }>();
  constructor(m: Match) { this.m = m; [this.marks, this.mg] = canvas(VW, VH); }

  private bit(b: Partial<Bit> & Pt) { if (this.bits.length < 1400) this.bits.push({ vx: 0, vy: 0, age: 0, life: 0.5, size: 4, grow: 0, color: '#ffffff', glow: false, drag: 0, ...b }); }
  private burst(x: number, y: number, n: number, speed: number, b: Partial<Bit>) { for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), v = rnd(speed * 0.2, speed); this.bit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ...b, life: (b.life ?? 0.5) * rnd(0.6, 1.2), size: (b.size ?? 4) * rnd(0.6, 1.4) }); } }

  private react() {
    const { m, mg } = this;
    if (m.round !== this.round && m.phase !== 'end') { this.round = m.round; this.boom = null; this.bits = []; this.rings = []; this.glare = []; this.down.clear(); this.health.clear(); mg.clearRect(0, 0, VW, VH); }
    const fresh = <X extends { t: number }>(l: X[]) => l.filter((x) => !this.old.has(x) && (this.old.add(x), m.t >= x.t && m.t - x.t < 0.5));
    for (const s of fresh<Shot>(m.shots)) {
      const f = s.by, a = Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x), big = s.gun === 'awp' || s.gun === 'ssg08';
      this.kick.set(f, 1); if (big) this.shake = Math.max(this.shake, 3);
      const x = s.a.x * PX + Math.cos(a) * 24, y = s.a.y * PX + Math.sin(a) * 24, X = s.b.x * PX, Y = s.b.y * PX;
      this.burst(x, y, big ? 9 : 4, 130, { color: '#ffd27a', glow: true, life: 0.13, size: 6 }); this.bit({ x, y, color: '#fff1c4', glow: true, size: big ? 58 : 34, life: 0.07 });
      this.bit({ x: s.a.x * PX, y: s.a.y * PX, vx: Math.cos(a + 1.7) * rnd(50, 90), vy: Math.sin(a + 1.7) * rnd(50, 90), color: '#d9a441', size: 2.2, life: 0.55, drag: 5 });
      if (s.hit) this.burst(X, Y, 7, 95, { color: '#c8433a', life: 0.32, size: 4, drag: 4 });
      else { this.burst(X, Y, 6, 80, { color: '#e2d3b5', life: 0.4, size: 5, grow: 12, drag: 4 }); mg.fillStyle = 'rgba(20,18,28,.45)'; mg.beginPath(); mg.arc(X, Y, 1.7, 0, 7); mg.fill(); }
    }
    for (const b of fresh<Blast>(m.blasts)) {
      const x = b.x * PX, y = b.y * PX;
      if (b.kind === 'charge') { this.boom = new Boom(b.x, b.y, (u, v) => isOpen(m.arena, u, v)); this.boom.scorch(mg); }
      else if (b.kind === 'he') {
        this.shake = 9; this.rings.push({ x, y, t: this.time, r: 130, life: 0.42, color: '#ff6a4a' });
        this.burst(x, y, 22, 620, { color: '#ff5136', glow: true, life: 0.28, size: 4, drag: 2 }); // red-hot fragments
        for (let i = 0; i < 3; i++) this.bit({ x, y, color: ['#fff6d8', '#ffb347', '#ff6a2a'][i], glow: true, size: 90 - i * 14, grow: 90, life: 0.2 + i * 0.12 });
        this.burst(x, y, 34, 330, { color: '#ffb347', glow: true, life: 0.5, size: 8, drag: 3 }); this.burst(x, y, 26, 150, { color: '#4a4650', life: 1.5, size: 20, grow: 22, drag: 2.4 });
        const r = 48, s = mg.createRadialGradient(x, y, 2, x, y, r); s.addColorStop(0, 'rgba(18,14,20,.7)'); s.addColorStop(1, 'rgba(18,14,20,0)'); mg.fillStyle = s; mg.fillRect(x - r, y - r, r * 2, r * 2);
      } else if (b.kind === 'flash') {
        // The light fills everything with a line of sight to it, which is exactly where it can blind.
        const edge = new Path2D();
        for (let i = 0; i < 360; i++) { const a = i * 0.0174533, dx = Math.cos(a), dy = Math.sin(a); let d = 0; while (d < FLASH_R && isOpen(m.arena, b.x + dx * d, b.y + dy * d)) d += 0.04; edge.lineTo(x + dx * d * PX, y + dy * d * PX); }
        edge.closePath(); this.glare.push({ x, y, t: this.time, edge });
        this.rings.push({ x, y, t: this.time, r: 170, life: 0.3, color: '#ffffff' });
        this.bit({ x, y, color: '#ffffff', glow: true, size: 90, grow: 60, life: 0.5 }); this.burst(x, y, 30, 420, { color: '#ffffff', glow: true, life: 0.4, size: 4, drag: 2 }); this.burst(x, y, 8, 60, { color: '#dfe4ea', life: 1.1, size: 15, grow: 16, drag: 2 });
      }
      else if (b.kind === 'smoke') { this.burst(x, y, 26, 170, { color: '#d9dde0', life: 0.9, size: 24, grow: 26, drag: 3 }); this.burst(x, y, 12, 120, { color: '#8fd39a', life: 0.8, size: 18, grow: 20, drag: 3 }); }
      else { this.burst(x, y, 30, 190, { color: '#ff9a3c', glow: true, life: 0.5, size: 9, drag: 3 }); this.burst(x, y, 14, 240, { color: '#9fd6a8', life: 0.6, size: 3.5, drag: 5 }); this.rings.push({ x, y, t: this.time, r: 75, life: 0.35, color: '#ffb347' }); const r = FIRE_R * PX, s = mg.createRadialGradient(x, y, 4, x, y, r); s.addColorStop(0, 'rgba(24,14,12,.6)'); s.addColorStop(1, 'rgba(24,14,12,0)'); mg.fillStyle = s; mg.fillRect(x - r, y - r, r * 2, r * 2); }
    }
    for (const k of fresh<Kill>(m.kills.slice(-10))) if (k.round === m.round || m.phase === 'end') { this.burst(k.who.x * PX, k.who.y * PX, 12, 110, { color: '#b83a34', life: 0.45, size: 5, drag: 4 }); }
  }

  private pic(src: string) { let i = this.pics.get(src); if (!i) { i = new Image(); i.src = src; this.pics.set(src, i); } return i; }

  private aim(w: number, h: number, dt: number) {
    const fit = Math.min(w / VW, h / VH), c = this.cam;
    if (this.auto && this.boom) { const k = 1 - Math.exp(-dt * 3.2); c.x += (this.boom.x - c.x) * k; c.y += (this.boom.y - c.y) * k; c.z += (1.35 - c.z) * k; }
    else if (this.auto) {
      // Follow the action: frame everyone alive, and lean toward whoever is in a fight.
      const up = this.m.f.filter((f) => f.hp > 0), hot = up.filter((f) => f.target), l = this.m.phase === 'end' || !up.length ? this.m.f : hot.length && up.length < 8 ? [...hot, ...hot.map((f) => f.target!)] : up;
      const xs = l.map((f) => f.x * PX), ys = l.map((f) => f.y * PX), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const z = Math.max(1, Math.min(2.1, (0.86 * Math.min(w / (x1 - x0 + 330), h / (y1 - y0 + 260))) / fit)), k = 1 - Math.exp(-dt * 1.5);
      c.x += ((x0 + x1) / 2 - c.x) * k; c.y += ((y0 + y1) / 2 - c.y) * k; c.z += (z - c.z) * k;
    }
    c.z = Math.max(1, Math.min(4, c.z));
    const vw = w / fit / c.z / 2, vh = h / fit / c.z / 2;
    c.x = vw * 2 >= VW ? VW / 2 : Math.max(vw, Math.min(VW - vw, c.x)); c.y = vh * 2 >= VH ? VH / 2 : Math.max(vh, Math.min(VH - vh, c.y));
    return fit * c.z;
  }
  /** Manual camera: pan by screen pixels or zoom around the centre. */
  move(dx: number, dy: number, zoom: number, scale: number) { this.auto = false; this.cam.x -= dx / scale; this.cam.y -= dy / scale; this.cam.z *= zoom; }

  draw(g: G, k: number, dt: number, live: number): number {
    const { m } = this, w = g.canvas.width, h = g.canvas.height, col = [0, 1].map((t) => SIDE_COLOR[t === m.tr ? 'atk' : 'def']);
    this.time += dt; this.react();
    if (this.boom) this.shake = Math.max(this.shake, this.boom.shake * +(live > 0));
    const s = this.aim(w, h, dt), sx = rnd(-1, 1) * this.shake, sy = rnd(-1, 1) * this.shake; this.shake *= Math.exp(-dt * 7);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#12131c'; g.fillRect(0, 0, w, h);
    g.setTransform(s, 0, 0, s, w / 2 - (this.cam.x + sx) * s, h / 2 - (this.cam.y + sy) * s);
    g.imageSmoothingQuality = 'high'; g.drawImage(mapImage(m.arena), 0, 0); g.drawImage(this.marks, 0, 0);
    const at = (f: Fighter) => ({ x: (f.px + (f.x - f.px) * k) * PX, y: (f.py + (f.y - f.py) * k) * PX });

    for (const f of m.f) if (f.hp <= 0) {
      let d = this.down.get(f); if (!d) { d = { x: f.x * PX, y: f.y * PX, ang: f.ang + 2.4, t: this.time }; this.down.set(f, d); }
      const p = Math.min(1, (this.time - d.t) * 4); g.save(); g.translate(d.x, d.y); puff(g, '#5c1218', 3, 3, 20 * p, 0.6); g.globalAlpha = 0.82; g.rotate(d.ang);
      g.fillStyle = '#1b1c24'; for (const q of [-4, 4]) { round(g, -21, q - 2.6 + (q > 0 ? 3 : 0), 13, 5.2, 2.5); g.fill(); } g.fillStyle = tint(col[f.team], -0.4); round(g, -10, -8, 17, 16, 6); g.fill(); g.strokeStyle = tint(col[f.team], -0.3); g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(3, 7); g.lineTo(11, 14); g.moveTo(3, -7); g.lineTo(-3, -16); g.stroke(); g.fillStyle = tint(col[f.team], -0.12); g.beginPath(); g.arc(11, 0, 6.3, 0, 7); g.fill(); g.restore();
    }
    // Things on the floor, with a soft pulse so they stand out from the bodies.
    for (const d of m.drops) {
      const x = d.x * PX, y = d.y * PX, put = (src: string, w: number, hh: number, turn: number) => { const i = this.pic(src); if (!i.complete) return; g.save(); g.translate(x, y); g.rotate(turn); g.shadowColor = 'rgba(8,8,16,.85)'; g.shadowBlur = 5 * s; g.shadowOffsetY = 2 * s; g.drawImage(i, -w / 2, -hh / 2, w, hh); g.restore(); };
      puff(g, '#ffe9a8', x, y, d.held ? 25 : 16, 0.32 + Math.sin(this.time * 4 + d.x) * 0.12); g.globalAlpha = 1;
      if (d.held) put(gunIcon(d.held.gun.id), 48, 17.3, Math.sin(d.x * 7) * 0.6); if (d.nade) put(gunIcon(d.nade), 66, 23.5, 0.35); if (d.kit) put(gearIcon('kit', '#4fc3e8'), 17, 17, 0);
    }
    // Footsteps: rings around anyone running, brighter when an enemy can hear them.
    if (this.steps) for (const n of m.noises) { const age = m.t - n.t; if (age < 0 || age > 0.9) continue; g.strokeStyle = fade(tint(col[n.by.team], 0.45), (1 - age / 0.9) * (n.heard ? 0.85 : 0.28)); g.lineWidth = n.heard ? 2.4 : 1.4; g.beginPath(); g.arc(n.x * PX, n.y * PX, 16 + age * 44, 0, 7); g.stroke(); }
    if (this.cones) for (const f of m.f) if (f.hp > 0 && f.blind <= m.t) {
      const p = at(f), r = 14 * PX, grad = g.createRadialGradient(p.x, p.y, 8, p.x, p.y, r); grad.addColorStop(0, fade(tint(col[f.team], 0.35), 0.3)); grad.addColorStop(1, fade(col[f.team], 0));
      g.fillStyle = grad; g.beginPath(); g.moveTo(p.x, p.y);
      for (let i = -12; i <= 12; i++) { const t = f.ang + i * 0.066, dx = Math.cos(t), dy = Math.sin(t); let d = 0; while (d < 14 && m.arena.open[Math.floor(p.y / PX + dy * d) * MW + Math.floor(p.x / PX + dx * d)]) d += 0.22; g.lineTo(p.x + dx * d * PX, p.y + dy * d * PX); }
      g.fill();
    }
    const c = m.charge;
    if (c.state !== 'held') {
      const x = c.x * PX, y = c.y * PX, beat = c.state === 'set' ? (Math.sin(this.time * (m.clock < 10 ? 18 : 8)) + 1) / 2 : 0;
      if (c.state === 'set') { g.globalCompositeOperation = 'lighter'; puff(g, '#ff3b1f', x, y, 46 + beat * 22, 0.25 + beat * 0.55); g.globalCompositeOperation = 'source-over'; } g.globalAlpha = 1;
      g.fillStyle = 'rgba(0,0,0,.4)'; round(g, x - 8, y - 3, 19, 13, 2); g.fill(); g.fillStyle = '#3b3f35'; round(g, x - 10, y - 7, 20, 13, 2.5); g.fill(); g.fillStyle = '#c9a24a'; for (const i of [-7, -2, 3]) g.fillRect(x + i, y - 6, 3.4, 11); g.fillStyle = beat > 0.5 ? '#ff4a2a' : '#4e1a14'; g.fillRect(x - 4, y - 4, 8, 5);
    }
    for (const f of m.fires) for (let i = 0; i < 3 * live; i++) { const a = rnd(0, 6.283), r = Math.sqrt(Math.random()) * f.r * PX * 0.95; if (isOpen(m.arena, f.x + (Math.cos(a) * r) / PX, f.y + (Math.sin(a) * r) / PX)) this.bit({ x: f.x * PX + Math.cos(a) * r, y: f.y * PX + Math.sin(a) * r, vx: rnd(-8, 8), vy: rnd(-62, -22), color: ['#ffd25a', '#ff8a2a', '#e8401c'][Math.floor(rnd(0, 3))], glow: true, life: rnd(0.25, 0.6), size: rnd(9, 20), grow: -14 }); }

    for (const f of m.f) if (f.hp > 0) {
      const p = at(f), step = (this.walk.get(f) ?? 0) + (f.moving ? dt * 13 * live : 0), kick = (this.kick.get(f) ?? 0) * Math.exp(-dt * 16); this.walk.set(f, step); this.kick.set(f, kick);
      g.globalAlpha = 0.42; g.fillStyle = '#0c0a18'; g.beginPath(); g.ellipse(p.x + 5, p.y + 7, 14, 11, 0.4, 0, 7); g.fill(); g.globalAlpha = 1;
      g.strokeStyle = fade(tint(col[f.team], 0.3), 0.95); g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 17.5, 0, 7); g.stroke();
      g.save(); g.translate(p.x, p.y); g.rotate(f.ang); soldier(g, col[f.team], f.gun.id, f.moving ? step : 0, kick, c.by === f && c.state === 'held', f.armor > 0, f.helmet, f.kit); g.restore();
      if (c.by === f && c.work > 0) { g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 6; g.beginPath(); g.arc(p.x, p.y, 24, 0, 7); g.stroke(); g.strokeStyle = '#ffd25a'; g.lineWidth = 4; g.beginPath(); g.arc(p.x, p.y, 24, -1.571, -1.571 + (6.283 * c.work) / (c.state === 'set' ? (f.kit ? DEFUSE.kit : DEFUSE.bare) : PLANT)); g.stroke(); }
    }
    g.globalCompositeOperation = 'lighter';
    for (const q of m.shots) { const age = m.t - q.t; if (age > 0.16 || age < 0) continue; const t = g.createLinearGradient(q.a.x * PX, q.a.y * PX, q.b.x * PX, q.b.y * PX); t.addColorStop(0, 'rgba(255,220,140,0)'); t.addColorStop(1, `rgba(255,240,200,${1 - age / 0.16})`); g.strokeStyle = t; g.lineWidth = 2.2; g.beginPath(); g.moveTo(q.a.x * PX, q.a.y * PX); g.lineTo(q.b.x * PX, q.b.y * PX); g.stroke(); }
    for (const f of m.fires) puff(g, '#ff7a1f', f.x * PX, f.y * PX, f.r * PX * 1.7, 0.3 + Math.sin(this.time * 21) * 0.07);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    for (const n of m.air) {
      const t = Math.min(1, (m.t - n.t0) / (n.t1 - n.t0)), x = (n.from.x + (n.to.x - n.from.x) * t) * PX, y = (n.from.y + (n.to.y - n.from.y) * t) * PX, z = Math.sin(t * 3.14) * 38, i = this.pic(gunIcon(n.kind));
      g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(x, y, 5, 3.4, 0, 0, 7); g.fill();
      if (i.complete) { g.save(); g.translate(x, y - z); g.rotate(this.time * 11); g.drawImage(i, -36, -13, 72, 26); g.restore(); }
      this.bit(n.kind === 'molotov' ? { x, y: y - z, color: '#ff9a3c', glow: true, size: 10, life: 0.3, vy: -20 } : { x, y: y - z, color: NADE_COLOR[n.kind], size: 7, life: 0.28 });
    }

    for (const b of this.bits) {
      b.age += dt * live; const q = 1 - b.age / b.life; if (q <= 0) continue;
      const d = Math.exp(-b.drag * dt * live); b.vx *= d; b.vy *= d; b.x += b.vx * dt * live; b.y += b.vy * dt * live; b.size = Math.max(0, b.size + b.grow * dt * live);
      g.globalCompositeOperation = b.glow ? 'lighter' : 'source-over'; if (b.size < 6) { g.globalAlpha = q; g.fillStyle = b.color; g.beginPath(); g.arc(b.x, b.y, b.size / 2, 0, 7); g.fill(); } else puff(g, b.color, b.x, b.y, b.size, b.glow ? q : q * 0.6);
    }
    this.bits = this.bits.filter((b) => b.age < b.life); g.globalCompositeOperation = 'source-over';
    for (const q of m.smokes) {
      { const i = this.pic(gunIcon('smoke')); if (i.complete) { g.globalAlpha = 1; g.drawImage(i, q.x * PX - 27, q.y * PX - 10, 54, 20); } }
      const age = m.t - q.t, grow = Math.min(1, age / 0.8), a = Math.min(1, (q.until - m.t) / 1.6) * grow, R = SMOKE_R * PX;
      for (let i = 0; i < 17; i++) { const t = i * 2.4 + this.time * (i % 2 ? 0.1 : -0.08), r = Math.sqrt(i / 17) * R * 0.86 * grow; const x = q.x * PX + Math.cos(t) * r, y = q.y * PX + Math.sin(t) * r; puff(g, '#7f8790', x + 5, y + 8, R * 0.62, a * 0.42); puff(g, i % 3 ? '#cdd2d6' : '#eef1f2', x, y, R * 0.6, a * 0.75); }
    }
    this.boom?.draw(g, dt * live);
    this.rings = this.rings.filter((q) => this.time - q.t < q.life);
    for (const q of this.rings) { const t = (this.time - q.t) / q.life; g.globalAlpha = 1 - t; g.strokeStyle = q.color; g.lineWidth = 9 * (1 - t) + 1; g.beginPath(); g.arc(q.x, q.y, q.r * Math.sqrt(t), 0, 7); g.stroke(); }
    // Flash: a hard white burst over the lit area that drops off fast, then a pale afterglow.
    this.glare = this.glare.filter((q) => this.time - q.t < 1.3);
    for (const q of this.glare) {
      const age = this.time - q.t, a = age < 0.12 ? 0.95 : 0.6 * Math.exp(-(age - 0.12) * 3.2), light = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, FLASH_R * PX);
      light.addColorStop(0, 'rgba(255,255,255,1)'); light.addColorStop(0.45, 'rgba(255,255,255,.85)'); light.addColorStop(1, 'rgba(255,255,255,.12)'); g.globalAlpha = a; g.fillStyle = light; g.fill(q.edge);
    }
    // Blinded players stay whited out until their sight comes back.
    for (const f of m.f) if (f.hp > 0 && f.blind > m.t) { const p = at(f), a = Math.min(1, (f.blind - m.t) / 0.8); puff(g, '#ffffff', p.x, p.y, 34, a); g.globalAlpha = a; g.strokeStyle = '#ffffff'; g.lineWidth = 2.5; g.setLineDash([5, 5]); g.beginPath(); g.arc(p.x, p.y, 23, this.time * 3, this.time * 3 + 6.28); g.stroke(); g.setLineDash([]); }
    g.globalAlpha = 1; g.textAlign = 'center'; g.textBaseline = 'middle'; const f0 = Math.max(10, 12.5 / Math.sqrt(this.cam.z)); g.font = `700 ${f0}px ${FONT}`;
    for (const q of m.pickups) { const age = m.t - q.t; if (age < 0 || age > 1.6 || q.by.hp <= 0) continue; const p = at(q.by); g.globalAlpha = Math.min(1, (1.6 - age) * 1.6); g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = 'rgba(10,10,20,.85)'; g.fillStyle = '#ffe08a'; g.strokeText(`+ ${q.what}`, p.x, p.y + 46 - age * 6); g.fillText(`+ ${q.what}`, p.x, p.y + 46 - age * 6); }
    g.globalAlpha = 1;
    const tags: { x: number; y: number; w: number }[] = [];
    for (const f of m.f.filter((q) => q.hp > 0).sort((a, b) => b.y - a.y)) {
      const p = at(f), t = `${f.slot + 1} ${f.p.nick}`, arm = this.labels ? (f.blind > m.t ? 'Blinded' : f.reload ? 'Reloading' : f.gun.name) : f.blind > m.t ? 'Blinded' : '', nw = g.measureText(t).width, tw = nw + (arm ? g.measureText(arm).width + 6 : 0) + 9; let y = p.y - 35;
      // Stack the names of players standing together instead of printing them over each other.
      for (let i = 0; i < 5; i++) { const hit = tags.find((q) => Math.abs(q.x - p.x) < (q.w + tw) / 2 && Math.abs(q.y - y) < f0 + 5); if (!hit) break; y = hit.y - f0 - 5.5; }
      tags.push({ x: p.x, y, w: tw }); g.fillStyle = 'rgba(14,15,24,.78)'; round(g, p.x - tw / 2, y, tw, f0 + 4, 3); g.fill(); if (f.team === 0) { g.strokeStyle = '#f0b83f'; g.lineWidth = 1.6; g.stroke(); } g.textAlign = 'left'; g.fillStyle = tint(col[f.team], 0.6); g.fillText(t, p.x - tw / 2 + 4.5, y + (f0 + 5) / 2); if (arm) { g.fillStyle = f.blind > m.t ? '#ffffff' : f.reload ? '#ffb84d' : '#e8eaf2'; g.fillText(arm, p.x - tw / 2 + nw + 10.5, y + (f0 + 5) / 2); } g.textAlign = 'center';
    }
    // Health under each player: number, bar and hit points, with ammo as a thin line. Bunched players' bars stack downwards, clear of the name tags.
    const bars: { x: number; y: number; w: number; h: number }[] = tags.map((q) => ({ ...q, h: f0 + 4 })), bh = f0 + 3;
    for (const f of m.f.filter((q) => q.hp > 0).sort((a, b) => a.y - b.y)) {
      const p = at(f), was = Math.max(f.hp, (this.health.get(f) ?? f.hp) - dt * live * 55), life = f.hp > 60 ? '#5fdc6a' : f.hp > 30 ? '#ffc53d' : '#ff4d3a', no = f0 * 0.95, bw = no + 34 + f0 * 2; let y = p.y + 20;
      for (let i = 0; i < 12; i++) { const hit = bars.find((q) => Math.abs(q.x - p.x) < (q.w + bw) / 2 && y < q.y + q.h + 1 && q.y < y + bh + 1); if (!hit) break; y = hit.y + hit.h + 1.2; }
      bars.push({ x: p.x, y, w: bw, h: bh }); this.health.set(f, was);
      const x = p.x - bw / 2, bx = x + no + 1, by = y + bh / 2 - 3.5, mid = y + bh / 2 + 0.5;
      g.fillStyle = 'rgba(10,11,18,.85)'; round(g, x, y, bw, bh, 3); g.fill();
      g.fillStyle = tint(col[f.team], 0.6); g.fillText(String(f.slot + 1), x + no / 2 + 1, mid);
      g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(bx, by, 30, 5); g.fillStyle = '#fff'; g.fillRect(bx, by, 0.3 * was, 5); g.fillStyle = life; g.fillRect(bx, by, 0.3 * f.hp, 5); // fresh damage shows white, then drains
      g.fillText(String(Math.ceil(f.hp)), bx + 32 + f0, mid);
      if (f.gun.mag && f.gun.id !== 'knife') { const left = f.reload ? 0 : inHand(f).mag / f.gun.mag; g.fillStyle = left > 0.3 ? '#f4d27a' : '#ff9a6a'; g.fillRect(bx, by + 6, 30 * left, 1.8); }
    }
    return s;
  }
}
