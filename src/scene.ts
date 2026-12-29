// The match view: camera, soldiers, light and particles. Reads the simulation, never changes it.
import { tr } from './i18n.ts';
import { Boom } from './boom.ts';
import { isOpen, sight, type Pt } from './engine/maps.ts';
import { FIRE_R, FLASH_R, SMOKE_R, PLANT, DEFUSE, LEAP, SWING, inHand, type Blast, type Fighter, type Kill, type Match, type Shot } from './engine/match.ts';
import { FONT, NADE_COLOR, SIDE_COLOR, PX, canvas, fade, gunIcon, gearIcon, round, soldier, tint } from './art.ts';
import { below, lid, mapImage, palette, pixels } from './mapart.ts';
import { drawProp } from './propart.ts';

type G = CanvasRenderingContext2D;
interface Bit { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; grow: number; color: string; glow: boolean; drag: number }
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** Soft round sprites are far cheaper than building a gradient for every particle. */
const softs = new Map<string, HTMLCanvasElement>();
function soft(color: string) { let c = softs.get(color); if (!c) { const [k, g] = canvas(64, 64), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, color); r.addColorStop(0.45, fade(color, 0.55)); r.addColorStop(1, fade(color, 0)); g.fillStyle = r; g.fillRect(0, 0, 64, 64); softs.set(color, (c = k)); } return c; }
/** How much is left to see of a player underneath a roof. */
const GHOST = 0.16;
const puff = (g: G, color: string, x: number, y: number, r: number, a: number) => { if (a <= 0 || r <= 0) return; g.globalAlpha = Math.min(1, a); g.drawImage(soft(color), x - r, y - r, r * 2, r * 2); };

/** Whether blood is shown. Kept on this computer, for every match. */
const BLOOD = 'management-strike-blood', bloody = () => { try { return localStorage.getItem(BLOOD) !== 'off'; } catch { return true; } };
/** What a body leaves on the floor: round patches that grow together. */
type Pool = [x: number, y: number, r: number][];

export class Scene {
  m: Match; cones = true; auto = true; labels = true; steps = true; /** Shows the whole lower floor instead of only the parts where something happens. */ under = false; private rings: { x: number; y: number; t: number; r: number; life: number; color: string }[] = []; private glare: { x: number; y: number; t: number; edge: Path2D }[] = []; private pics = new Map<string, HTMLImageElement>(); cam = { x: 0, y: 0, z: 1 }; private W: number; private H: number;
  private boom: Boom | null = null; private bits: Bit[] = []; /** Scorches and bullet holes, one layer per floor. */ private marks: [HTMLCanvasElement, G][]; /** Blood on the floors, on layers of its own so that it can be switched off. */ private stains = new Map<number, [HTMLCanvasElement, G]>(); private gore = bloody(); private old = new WeakSet<object>(); private walk = new Map<Fighter, number>(); private kick = new Map<Fighter, number>(); private health = new Map<Fighter, number>(); private shake = 0; private time = 0; private round = 0; private down = new Map<Fighter, { x: number; y: number; z: number; ang: number; t: number; pool: Pool }>();
  constructor(m: Match) { this.m = m; const { w, h } = pixels(m.arena); this.W = w; this.H = h; this.marks = Array.from({ length: m.arena.floors }, () => canvas(w, h)); this.home(); }
  /** Shows the whole map. */
  home() { this.cam = { x: this.W / 2, y: this.H / 2, z: 1 }; }

  private bit(b: Partial<Bit> & Pt) { if (this.bits.length < 1400) this.bits.push({ vx: 0, vy: 0, age: 0, life: 0.5, size: 4, grow: 0, color: '#ffffff', glow: false, drag: 0, ...b }); }
  private burst(x: number, y: number, n: number, speed: number, b: Partial<Bit>) { for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), v = rnd(speed * 0.2, speed); this.bit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ...b, life: (b.life ?? 0.5) * rnd(0.6, 1.2), size: (b.size ?? 4) * rnd(0.6, 1.4) }); } }

  get blood() { return this.gore; }
  set blood(on: boolean) { this.gore = on; try { localStorage.setItem(BLOOD, on ? 'on' : 'off'); } catch { /* then only for this match */ } }
  /** Bullet holes, scorches and blood on one floor. */
  private traces(g: G, z: number) { g.drawImage(this.marks[z][0], 0, 0); const s = this.stains.get(z); if (s && this.gore) g.drawImage(s[0], 0, 0); }
  /** Blood thrown from a player towards `a`: drops in the air, and stains that stay for the round. Walls and objects stop them. */
  private bleed(x: number, y: number, z: number, a: number, n: number, far: number, wide = 0.55) {
    let s = this.stains.get(z); if (!s) this.stains.set(z, (s = canvas(this.W, this.H))); const k = s[1], { arena } = this.m;
    for (let i = 0; i < n; i++) {
      const t = a + rnd(-wide, wide) * Math.random(), dx = Math.cos(t), dy = Math.sin(t), reach = far * rnd(0.12, 1); let d = 0; while (d < reach && isOpen(arena, (x + dx * (d + 6)) / PX, (y + dy * (d + 6)) / PX, z)) d += 4;
      const size = rnd(1, 3.1) * (1.25 - (0.6 * d) / far); k.globalAlpha = rnd(0.5, 0.85); k.fillStyle = Math.random() < 0.5 ? '#7d0e17' : '#640a12'; k.beginPath(); k.ellipse(x + dx * d, y + dy * d, size * rnd(1.1, 2.4), size, t, 0, 7); k.fill();
    }
    k.globalAlpha = 1; if (!this.gore || this.hid(x / PX, y / PX, z)) return;
    for (let i = 0; i < n * 1.3; i++) { const t = a + rnd(-wide, wide), v = rnd(0.6, 3.4) * far; this.bit({ x, y, vx: Math.cos(t) * v, vy: Math.sin(t) * v, color: Math.random() < 0.5 ? '#b0141f' : '#8a0e18', life: rnd(0.2, 0.42), size: rnd(2.4, 5.2), drag: 5 }); }
  }
  /** The patches of a pool. Each is only as large as the open floor around it. */
  private pool(x: number, y: number, z: number): Pool {
    const { arena } = this.m, patch = (u: number, v: number, r: number): Pool[number] => { while (r > 2 && [0, 1, 2, 3, 4, 5, 6, 7].some((i) => !isOpen(arena, (x + u + Math.cos(i * 0.7854) * r) / PX, (y + v + Math.sin(i * 0.7854) * r) / PX, z))) r -= 1.5; return [u, v, Math.max(0, r)]; };
    return [patch(3, 3, rnd(19, 23)), ...Array.from({ length: 7 }, (_, i) => { const a = i * 0.9 + rnd(-0.3, 0.3), d = rnd(13, 21); return patch(3 + Math.cos(a) * d, 3 + Math.sin(a) * d, rnd(6, 12)); })];
  }

  private react() {
    const { m } = this;
    if (m.round !== this.round && m.phase !== 'end') { this.round = m.round; this.boom = null; this.bits = []; this.rings = []; this.glare = []; this.down.clear(); this.health.clear(); for (const [, k] of [...this.marks, ...this.stains.values()]) k.clearRect(0, 0, this.W, this.H); }
    const fresh = <X extends { t: number }>(l: X[]) => l.filter((x) => !this.old.has(x) && (this.old.add(x), m.t >= x.t && m.t - x.t < 0.5));
    for (const s of fresh<Shot>(m.shots)) {
      const f = s.by, a = Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x), big = s.gun === 'awp' || s.gun === 'ssg08';
      this.kick.set(f, 1); if (big) this.shake = Math.max(this.shake, 3);
      const x = s.a.x * PX + Math.cos(a) * 24, y = s.a.y * PX + Math.sin(a) * 24, X = s.b.x * PX, Y = s.b.y * PX;
      this.burst(x, y, big ? 9 : 4, 130, { color: '#ffd27a', glow: true, life: 0.13, size: 6 }); this.bit({ x, y, color: '#fff1c4', glow: true, size: big ? 58 : 34, life: 0.07 });
      this.bit({ x: s.a.x * PX, y: s.a.y * PX, vx: Math.cos(a + 1.7) * rnd(50, 90), vy: Math.sin(a + 1.7) * rnd(50, 90), color: '#d9a441', size: 2.2, life: 0.55, drag: 5 });
      if (s.hit) { this.bleed(X, Y, s.b.z ?? 0, a, big ? 9 : 4, big ? 74 : 46); if (!this.gore) this.burst(X, Y, 6, 80, { color: '#e2d3b5', life: 0.35, size: 4, drag: 4 }); }
      else { this.burst(X, Y, 6, 80, { color: '#e2d3b5', life: 0.4, size: 5, grow: 12, drag: 4 }); const mg = this.marks[s.b.z ?? 0][1]; mg.fillStyle = 'rgba(20,18,28,.45)'; mg.beginPath(); mg.arc(X, Y, 1.7, 0, 7); mg.fill(); }
    }
    for (const b of fresh<Blast>(m.blasts)) {
      const x = b.x * PX, y = b.y * PX, z = b.z ?? 0, mg = this.marks[z][1];
      if (b.kind === 'charge') { this.boom = new Boom(b.x, b.y, (u, v) => isOpen(m.arena, u, v, z)); this.boom.scorch(mg); }
      else if (b.kind === 'he') {
        this.shake = 9; this.rings.push({ x, y, t: this.time, r: 130, life: 0.42, color: '#ff6a4a' });
        this.burst(x, y, 22, 620, { color: '#ff5136', glow: true, life: 0.28, size: 4, drag: 2 }); // red-hot fragments
        for (let i = 0; i < 3; i++) this.bit({ x, y, color: ['#fff6d8', '#ffb347', '#ff6a2a'][i], glow: true, size: 90 - i * 14, grow: 90, life: 0.2 + i * 0.12 });
        this.burst(x, y, 34, 330, { color: '#ffb347', glow: true, life: 0.5, size: 8, drag: 3 }); this.burst(x, y, 26, 150, { color: '#4a4650', life: 1.5, size: 20, grow: 22, drag: 2.4 });
        const r = 48, s = mg.createRadialGradient(x, y, 2, x, y, r); s.addColorStop(0, 'rgba(18,14,20,.7)'); s.addColorStop(1, 'rgba(18,14,20,0)'); mg.fillStyle = s; mg.fillRect(x - r, y - r, r * 2, r * 2);
      } else if (b.kind === 'flash') {
        // The light fills everything with a line of sight to it, which is exactly where it can blind.
        const edge = new Path2D();
        for (let i = 0; i < 360; i++) { const a = i * 0.0174533, dx = Math.cos(a), dy = Math.sin(a); const d = sight(m.arena, { x: b.x, y: b.y, z }, dx, dy, FLASH_R, 0.04); edge.lineTo(x + dx * d * PX, y + dy * d * PX); }
        edge.closePath(); this.glare.push({ x, y, t: this.time, edge });
        this.rings.push({ x, y, t: this.time, r: 170, life: 0.3, color: '#ffffff' });
        this.bit({ x, y, color: '#ffffff', glow: true, size: 90, grow: 60, life: 0.5 }); this.burst(x, y, 30, 420, { color: '#ffffff', glow: true, life: 0.4, size: 4, drag: 2 }); this.burst(x, y, 8, 60, { color: '#dfe4ea', life: 1.1, size: 15, grow: 16, drag: 2 });
      }
      else if (b.kind === 'smoke') { this.burst(x, y, 26, 170, { color: '#d9dde0', life: 0.9, size: 24, grow: 26, drag: 3 }); this.burst(x, y, 12, 120, { color: '#8fd39a', life: 0.8, size: 18, grow: 20, drag: 3 }); }
      else { this.burst(x, y, 30, 190, { color: '#ff9a3c', glow: true, life: 0.5, size: 9, drag: 3 }); this.burst(x, y, 14, 240, { color: '#9fd6a8', life: 0.6, size: 3.5, drag: 5 }); this.rings.push({ x, y, t: this.time, r: 75, life: 0.35, color: '#ffb347' }); const r = FIRE_R * PX, s = mg.createRadialGradient(x, y, 4, x, y, r); s.addColorStop(0, 'rgba(24,14,12,.6)'); s.addColorStop(1, 'rgba(24,14,12,0)'); mg.fillStyle = s; mg.fillRect(x - r, y - r, r * 2, r * 2); }
    }
    for (const k of fresh<Kill>(m.kills.slice(-10))) if (k.round === m.round || m.phase === 'end') { const out = k.by === k.who || k.gun === 'he' || k.gun === 'molotov'; this.bleed(k.who.x * PX, k.who.y * PX, k.who.z ?? 0, Math.atan2(k.who.y - k.by.y, k.who.x - k.by.x), k.head ? 20 : 13, k.head ? 80 : 58, out ? 3.14 : 0.7); }
  }

  private pic(src: string) { let i = this.pics.get(src); if (!i) { i = new Image(); i.src = src; this.pics.set(src, i); } return i; }

  /** Tunnels that run under solid ground always show, darker the further in. */
  private tunnels(g: G) { const a = this.m.arena; if (!a.under?.includes('1')) return; g.save(); g.clip(below(a).hidden); g.drawImage(mapImage(a, 1, !!a.doors.length), 0, 0); this.doors(g, 1); this.traces(g, 1); g.imageSmoothingEnabled = true; g.drawImage(lid(a, 0).dark, 0, 0, this.W, this.H); g.restore(); }
  /** What covers the floor below, or the ground: drawn again over everyone underneath, so they slip in below its edge. Only a faint shape of them is left. */
  private roof(g: G, i: 0 | 1, body: (f: Fighter) => void) {
    const a = this.m.arena, z = i ? 2 : 0; if (i ? a.floors < 3 : !a.under?.includes('1')) return; const { veil, cells } = lid(a, i);
    g.save(); g.globalAlpha = 1; g.clip(veil); g.drawImage(mapImage(a, 0, !!a.doors.length), 0, 0); this.doors(g, z); this.traces(g, z);
    for (const f of this.m.f) if (f.hp > 0 && this.layer(f) === (i ? 0 : 1)) { g.globalAlpha = GHOST; body(f); }
    // The bomb still gives itself away.
    const c = this.m.charge; if (c.state === 'set' && c.z === (i ? 0 : 1) && cells[Math.floor(c.y) * a.w + Math.floor(c.x)]) puff(g, '#ff3b1f', c.x * PX, c.y * PX, 46, 0.2 + 0.2 * Math.sin(this.time * 8)); g.restore();
  }
  /** Whether something on one floor is out of sight below a roof. */
  private hid(x: number, y: number, z: number) { const a = this.m.arena, k = Math.floor(y) * a.w + Math.floor(x); return !this.under && ((z === 1 && !!lid(a, 0).cells[k]) || (z !== 2 && a.floors > 2 && !!lid(a, 1).cells[k])); }
  /** The floor a player is drawn on. On stairs and in the way into a passage there is no roof overhead. */
  private layer(f: Fighter) { const a = this.m.arena, k = Math.floor(f.y) * a.w + Math.floor(f.x); return f.z || a.floors < 2 ? f.z : a.link[k] ? 1 : a.lift[k] ? 2 : 0; }

  /** Draw this floor's moving doors and the debris from blown-out panels. */
  private doors(g: G, z: number) { const { m } = this, L = palette(m.arena.theme); m.arena.doors.forEach((d, i) => { if (d.z !== z) return; const o = m.doors[i], t = o ? Math.max(0, Math.min(1, (m.t - o.t) / SWING)) : 0; drawProp(g, d.p, L, false, t * t * (3 - 2 * t), o?.front, o?.destroyed); }); }

  private aim(w: number, h: number, dt: number) {
    const { W: VW, H: VH } = this, fit = Math.min(w / VW, h / VH), c = this.cam;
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
    g.imageSmoothingQuality = 'high'; g.drawImage(mapImage(m.arena, 0, !!m.arena.doors.length), 0, 0); this.doors(g, 0);
    if (m.arena.floors > 2) { const p = new Path2D(below(m.arena).deck); p.rect(0, 0, this.W, this.H); g.save(); g.clip(p, 'evenodd'); this.traces(g, 0); g.restore(); this.doors(g, 2); this.traces(g, 2); } else this.traces(g, 0);
    const at = (f: Fighter) => ({ x: (f.px + (f.x - f.px) * k) * PX, y: (f.py + (f.y - f.py) * k) * PX });

    const faint = (z: number | undefined) => (this.under && z !== 1 ? 0.4 : 1);
    if (this.under) { const { all } = below(m.arena); g.fillStyle = 'rgba(8,9,14,.66)'; g.fillRect(0, 0, this.W, this.H); g.save(); g.clip(all); g.drawImage(mapImage(m.arena, 1, !!m.arena.doors.length), 0, 0); this.doors(g, 1); this.traces(g, 1); g.restore(); g.strokeStyle = 'rgba(255,210,90,.8)'; g.lineWidth = 3; g.stroke(all); }
    else this.tunnels(g);
    /** What lies on one floor. */
    const lying = (z: number) => {
    const fallen = m.f.filter((f) => f.hp <= 0 && f.z === z);
    for (const f of fallen) {
      let d = this.down.get(f); if (!d) { d = { x: f.x * PX, y: f.y * PX, z: f.z, ang: f.ang + 2.4, t: this.time, pool: this.pool(f.x * PX, f.y * PX, f.z) }; this.down.set(f, d); }
      if (!this.gore) continue; const q = 1 - Math.exp((d.t - this.time) * 0.9), wet = (by: number) => { g.beginPath(); for (const [u, v, r] of d!.pool) { g.moveTo(d!.x + u * q + r * q * by, d!.y + v * q); g.arc(d!.x + u * q, d!.y + v * q, r * q * by, 0, 7); } g.fill(); };
      g.globalAlpha = 0.85; g.fillStyle = '#6b0c14'; wet(1); g.globalAlpha = 0.5; g.fillStyle = '#470710'; wet(0.62); g.globalAlpha = 1;
    }
    for (const f of fallen) {
      const d = this.down.get(f)!;
      const p = Math.min(1, (this.time - d.t) * 4); g.save(); g.translate(d.x, d.y); puff(g, '#120d16', 3, 3, 20 * p, 0.5); g.globalAlpha = 0.82; g.rotate(d.ang);
      g.fillStyle = '#1b1c24'; for (const q of [-4, 4]) { round(g, -21, q - 2.6 + (q > 0 ? 3 : 0), 13, 5.2, 2.5); g.fill(); } g.fillStyle = tint(col[f.team], -0.4); round(g, -10, -8, 17, 16, 6); g.fill(); g.strokeStyle = tint(col[f.team], -0.3); g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(3, 7); g.lineTo(11, 14); g.moveTo(3, -7); g.lineTo(-3, -16); g.stroke(); g.fillStyle = tint(col[f.team], -0.12); g.beginPath(); g.arc(11, 0, 6.3, 0, 7); g.fill(); g.restore();
    }
    // Things on the floor, with a soft pulse so they stand out from the bodies.
    for (const d of m.drops) if ((d.z ?? 0) === z) {
      const x = d.x * PX, y = d.y * PX, put = (src: string, w: number, hh: number, turn: number) => { const i = this.pic(src); if (!i.complete) return; g.save(); g.translate(x, y); g.rotate(turn); g.shadowColor = 'rgba(8,8,16,.85)'; g.shadowBlur = 5 * s; g.shadowOffsetY = 2 * s; g.drawImage(i, -w / 2, -hh / 2, w, hh); g.restore(); };
      puff(g, '#ffe9a8', x, y, d.held ? 25 : 16, 0.32 + Math.sin(this.time * 4 + d.x) * 0.12); g.globalAlpha = 1;
      if (d.held) put(gunIcon(d.held.gun.id), 48, 17.3, Math.sin(d.x * 7) * 0.6); if (d.nade) put(gunIcon(d.nade), 66, 23.5, 0.35); if (d.kit) put(gearIcon('kit', '#4fc3e8'), 17, 17, 0);
    }
    };
    const body = (f: Fighter) => {
      const p = at(f), step = this.walk.get(f) ?? 0, kick = this.kick.get(f) ?? 0;
      const l = f.leap ? (m.t - f.leap.t + k * 0.1) / LEAP : 1, air = l > 0 && l < 1 ? Math.sin(l * Math.PI) : 0; // in the air, further from the shadow
      const seen = g.globalAlpha; g.globalAlpha = seen * (0.42 - air * 0.14); g.fillStyle = '#0c0a18'; g.beginPath(); g.ellipse(p.x + 5 + air * 9, p.y + 7 + air * 12, 14, 11, 0.4, 0, 7); g.fill(); g.globalAlpha = seen * faint(f.z);
      g.strokeStyle = fade(tint(col[f.team], 0.3), 0.95); g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 17.5, 0, 7); g.stroke();
      g.save(); g.translate(p.x, p.y); g.rotate(f.ang); g.scale(1 + air * 0.28, 1 + air * 0.28); soldier(g, col[f.team], f.gun.id, f.moving ? step : 0, kick, c.by === f && c.state === 'held', f.armor > 0, f.helmet, f.kit); g.restore();
    };
    // From low ground people look through a passage, not over it, so their view goes underneath as well.
    const bridged = !this.under && !!m.arena.rise && !!m.arena.under?.includes('1'), gaze = (f: Fighter) => { const z = this.layer(f); return bridged && !z && m.arena.rise![Math.floor(f.y) * m.arena.w + Math.floor(f.x)] < 0.3 ? 1 : z; };
    const c = m.charge, floor = (z: number) => {
    if (z === 1 || !this.under) lying(z); g.globalAlpha = 1;
    // Footsteps: rings around anyone running, brighter when an enemy can hear them.
    if (this.steps) for (const n of m.noises) { const age = m.t - n.t; if (n.z !== z || age < 0 || age > 0.9) continue; g.strokeStyle = fade(tint(col[n.by.team], 0.45), (1 - age / 0.9) * (n.heard ? 0.85 : 0.28)); g.lineWidth = n.heard ? 2.4 : 1.4; g.beginPath(); g.arc(n.x * PX, n.y * PX, 16 + age * 44, 0, 7); g.stroke(); }
    if (this.cones) for (const f of m.f) if (f.hp > 0 && f.blind <= m.t && gaze(f) === z) {
      const p = at(f), r = 14 * PX, view = 0.3 * faint(f.z), grad = g.createRadialGradient(p.x, p.y, 8, p.x, p.y, r); grad.addColorStop(0, fade(tint(col[f.team], 0.35), view)); grad.addColorStop(1, fade(col[f.team], 0));
      g.fillStyle = grad; g.beginPath(); g.moveTo(p.x, p.y);
      for (let i = -12; i <= 12; i++) { const t = f.ang + i * 0.066, dx = Math.cos(t), dy = Math.sin(t); const d = sight(m.arena, { x: p.x / PX, y: p.y / PX, z: f.z }, dx, dy, 14, 0.22, 0.7); g.lineTo(p.x + dx * d * PX, p.y + dy * d * PX); }
      g.fill();
    }
    if (c.state !== 'held' && c.z === z) {
      const x = c.x * PX, y = c.y * PX, beat = c.state === 'set' ? (Math.sin(this.time * (m.clock < 10 ? 18 : 8)) + 1) / 2 : 0;
      if (c.state === 'set') { g.globalCompositeOperation = 'lighter'; puff(g, '#ff3b1f', x, y, 46 + beat * 22, 0.25 + beat * 0.55); g.globalCompositeOperation = 'source-over'; } g.globalAlpha = 1;
      g.fillStyle = 'rgba(0,0,0,.4)'; round(g, x - 8, y - 3, 19, 13, 2); g.fill(); g.fillStyle = '#3b3f35'; round(g, x - 10, y - 7, 20, 13, 2.5); g.fill(); g.fillStyle = '#c9a24a'; for (const i of [-7, -2, 3]) g.fillRect(x + i, y - 6, 3.4, 11); g.fillStyle = beat > 0.5 ? '#ff4a2a' : '#4e1a14'; g.fillRect(x - 4, y - 4, 8, 5);
    }
    for (const f of m.f) if (f.hp > 0 && this.layer(f) === z) {
      const p = at(f); this.walk.set(f, (this.walk.get(f) ?? 0) + (f.moving ? dt * 13 * live : 0)); this.kick.set(f, (this.kick.get(f) ?? 0) * Math.exp(-dt * 16)); g.globalAlpha = 1; g.save(); if (z === 1 && this.hid(f.x, f.y, 1)) g.clip(lid(m.arena, 0).open); body(f); g.restore();
      if (c.by === f && c.work > 0) { g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 6; g.beginPath(); g.arc(p.x, p.y, 24, 0, 7); g.stroke(); g.strokeStyle = '#ffd25a'; g.lineWidth = 4; g.beginPath(); g.arc(p.x, p.y, 24, -1.571, -1.571 + (6.283 * c.work) / (c.state === 'set' ? (f.kit ? DEFUSE.kit : DEFUSE.bare) : PLANT)); g.stroke(); }
    }
    };
    for (const f of m.fires) for (let i = 0; i < 3 * live; i++) { const a = rnd(0, 6.283), r = Math.sqrt(Math.random()) * f.r * PX * 0.95; if (isOpen(m.arena, f.x + (Math.cos(a) * r) / PX, f.y + (Math.sin(a) * r) / PX, f.z)) this.bit({ x: f.x * PX + Math.cos(a) * r, y: f.y * PX + Math.sin(a) * r, vx: rnd(-8, 8), vy: rnd(-62, -22), color: ['#ffd25a', '#ff8a2a', '#e8401c'][Math.floor(rnd(0, 3))], glow: true, life: rnd(0.25, 0.6), size: rnd(9, 20), grow: -14 }); }
    // From the bottom up, with each roof over the players below it.
    floor(1); if (!this.under) this.roof(g, 0, body); floor(0); if (!this.under) this.roof(g, 1, body); floor(2); g.globalAlpha = 1;
    g.globalCompositeOperation = 'lighter';
    for (const q of m.shots) { const age = m.t - q.t; if (age > 0.16 || age < 0) continue; const t = g.createLinearGradient(q.a.x * PX, q.a.y * PX, q.b.x * PX, q.b.y * PX); t.addColorStop(0, 'rgba(255,220,140,0)'); t.addColorStop(1, `rgba(255,240,200,${1 - age / 0.16})`); g.strokeStyle = t; g.lineWidth = 2.2; g.beginPath(); g.moveTo(q.a.x * PX, q.a.y * PX); g.lineTo(q.b.x * PX, q.b.y * PX); g.stroke(); }
    for (const f of m.fires) puff(g, '#ff7a1f', f.x * PX, f.y * PX, f.r * PX * 1.7, (0.3 + Math.sin(this.time * 21) * 0.07) * (this.hid(f.x, f.y, f.z ?? 0) ? 0.3 : 1));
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
      const age = m.t - q.t, grow = Math.min(1, age / 0.8), a = Math.min(1, (q.until - m.t) / 1.6) * grow * (this.hid(q.x, q.y, q.z ?? 0) ? 0.22 : 1), R = SMOKE_R * PX;
      for (let i = 0; i < 17; i++) { const t = i * 2.4 + this.time * (i % 2 ? 0.1 : -0.08), r = Math.sqrt(i / 17) * R * 0.86 * grow; const x = q.x * PX + Math.cos(t) * r, y = q.y * PX + Math.sin(t) * r; puff(g, '#7f8790', x + 5, y + 8, R * 0.62, a * 0.42); puff(g, i % 3 ? '#cdd2d6' : '#eef1f2', x, y, R * 0.6, a * 0.75); }
    }
    this.boom?.draw(g, dt * live);
    this.rings = this.rings.filter((q) => this.time - q.t < q.life);
    for (const q of this.rings) { const t = (this.time - q.t) / q.life; g.globalAlpha = 1 - t; g.strokeStyle = q.color; g.lineWidth = 9 * (1 - t) + 1; g.beginPath(); g.arc(q.x, q.y, q.r * Math.sqrt(t), 0, 7); g.stroke(); }
    // Flash: a hard white burst over the lit area that drops off fast, then a pale afterglow.
    this.glare = this.glare.filter((q) => this.time - q.t < 1.3);
    for (const q of this.glare) {
      const age = this.time - q.t, a = age < 0.12 ? 0.95 : 0.6 * Math.exp(-(age - 0.12) * 3.2), light = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, FLASH_R * PX);
      light.addColorStop(0, 'rgba(255,255,255,1)'); light.addColorStop(0.17, 'rgba(255,255,255,.85)'); light.addColorStop(0.4, 'rgba(255,255,255,.2)'); light.addColorStop(1, 'rgba(255,255,255,.04)'); g.globalAlpha = a; g.fillStyle = light; g.fill(q.edge);
    }
    // Blinded players are whited out, and it clears as their sight comes back.
    for (const f of m.f) if (f.hp > 0 && f.daze > m.t) { const p = at(f), a = m.haze(f); puff(g, '#ffffff', p.x, p.y, 34, a); g.globalAlpha = a; g.strokeStyle = '#ffffff'; g.lineWidth = 2.5; g.setLineDash([5, 5]); g.beginPath(); g.arc(p.x, p.y, 23, this.time * 3, this.time * 3 + 6.28); g.stroke(); g.setLineDash([]); }
    g.globalAlpha = 1; g.textAlign = 'center'; g.textBaseline = 'middle'; const f0 = Math.max(10, 12.5 / Math.sqrt(this.cam.z)); g.font = `700 ${f0}px ${FONT}`;
    for (const q of m.pickups) { const age = m.t - q.t; if (age < 0 || age > 1.6 || q.by.hp <= 0) continue; const p = at(q.by); g.globalAlpha = Math.min(1, (1.6 - age) * 1.6); g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = 'rgba(10,10,20,.85)'; g.fillStyle = '#ffe08a'; g.strokeText(`+ ${q.what}`, p.x, p.y + 46 - age * 6); g.fillText(`+ ${q.what}`, p.x, p.y + 46 - age * 6); }
    g.globalAlpha = 1;
    const tags: { x: number; y: number; w: number }[] = [];
    for (const f of m.f.filter((q) => q.hp > 0).sort((a, b) => b.y - a.y)) {
      const p = at(f), t = `${f.slot + 1} ${f.p.nick}${f.z === 1 ? ' ▼' : f.z === 2 ? ' ▲' : ''}`, arm = this.labels ? (f.blind > m.t ? tr('Blinded') : f.reload ? tr('Reloading') : tr(f.gun.name)) : f.blind > m.t ? tr('Blinded') : '', nw = g.measureText(t).width, tw = nw + (arm ? g.measureText(arm).width + 6 : 0) + 9; let y = p.y - 35;
      // Stack the names of players standing together instead of printing them over each other.
      for (let i = 0; i < 5; i++) { const hit = tags.find((q) => Math.abs(q.x - p.x) < (q.w + tw) / 2 && Math.abs(q.y - y) < f0 + 5); if (!hit) break; y = hit.y - f0 - 5.5; }
      tags.push({ x: p.x, y, w: tw }); g.globalAlpha = this.hid(f.x, f.y, f.z) ? 0.5 : 1; g.fillStyle = 'rgba(14,15,24,.78)'; round(g, p.x - tw / 2, y, tw, f0 + 4, 3); g.fill(); if (f.team === 0) { g.strokeStyle = '#f0b83f'; g.lineWidth = 1.6; g.stroke(); } g.textAlign = 'left'; g.fillStyle = tint(col[f.team], 0.6); g.fillText(t, p.x - tw / 2 + 4.5, y + (f0 + 5) / 2); if (arm) { g.fillStyle = f.blind > m.t ? '#ffffff' : f.reload ? '#ffb84d' : '#e8eaf2'; g.fillText(arm, p.x - tw / 2 + nw + 10.5, y + (f0 + 5) / 2); } g.textAlign = 'center';
    }
    // Health under each player: number, bar and hit points, with ammo as a thin line. Bunched players' bars stack downwards, clear of the name tags.
    const bars: { x: number; y: number; w: number; h: number }[] = tags.map((q) => ({ ...q, h: f0 + 4 })), bh = f0 + 3;
    for (const f of m.f.filter((q) => q.hp > 0).sort((a, b) => a.y - b.y)) {
      const p = at(f), was = Math.max(f.hp, (this.health.get(f) ?? f.hp) - dt * live * 55), life = f.hp > 60 ? '#5fdc6a' : f.hp > 30 ? '#ffc53d' : '#ff4d3a', no = f0 * 0.95, bw = no + 34 + f0 * 2; let y = p.y + 20;
      for (let i = 0; i < 12; i++) { const hit = bars.find((q) => Math.abs(q.x - p.x) < (q.w + bw) / 2 && y < q.y + q.h + 1 && q.y < y + bh + 1); if (!hit) break; y = hit.y + hit.h + 1.2; }
      bars.push({ x: p.x, y, w: bw, h: bh }); this.health.set(f, was);
      g.globalAlpha = this.hid(f.x, f.y, f.z) ? 0.5 : 1; const x = p.x - bw / 2, bx = x + no + 1, by = y + bh / 2 - 3.5, mid = y + bh / 2 + 0.5;
      g.fillStyle = 'rgba(10,11,18,.85)'; round(g, x, y, bw, bh, 3); g.fill();
      g.fillStyle = tint(col[f.team], 0.6); g.fillText(String(f.slot + 1), x + no / 2 + 1, mid);
      g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(bx, by, 30, 5); g.fillStyle = '#fff'; g.fillRect(bx, by, 0.3 * was, 5); g.fillStyle = life; g.fillRect(bx, by, 0.3 * f.hp, 5); // fresh damage shows white, then drains
      g.fillText(String(Math.ceil(f.hp)), bx + 32 + f0, mid);
      if (f.gun.mag && f.gun.id !== 'knife') { const left = f.reload ? 0 : inHand(f).mag / f.gun.mag; g.fillStyle = left > 0.3 ? '#f4d27a' : '#ff9a6a'; g.fillRect(bx, by + 6, 30 * left, 1.8); }
    }
    g.globalAlpha = 1; return s;
  }
}
