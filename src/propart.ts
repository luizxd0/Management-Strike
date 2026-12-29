// Every map object, drawn by code from above. Each is drawn around its own centre, before it is turned.
import { PX, fade, hash, round, tint } from './art.ts';
import { PROP, leaves, type Prop, type PropKind } from './engine/props.ts';

type G = CanvasRenderingContext2D;
/** The colours of a map that objects take on. */
export interface Palette { crate: string; shade: string; wall: string; line: string }
/** Colours to pick from for vehicles, containers, doors and cloth: rust, blue, cream, green, yellow, grey. */
export const PAINTS = ['#a8553c', '#4f7ba3', '#ddd3bf', '#5f8a62', '#cf9c35', '#7b8089'];
/** Shutters that were never painted. */
export const WOOD = '#5a4530';
const TAU = Math.PI * 2, INK = 'rgba(38,26,22,.85)';

/** Draws one object. `flat` leaves the shadow out, for pictures in lists. `ajar` is how far a closed door has swung, away from its front or towards it. */
export function drawProp(g: G, p: Prop, L: Palette, flat = false, ajar = 0, front = true, destroyed = false) {
  // Things with one shape of their own are drawn at their usual size and then scaled.
  const info = PROP[p.k], own = !info.free, W = (own ? info.w : p.w) * PX, H = (own ? info.h : p.h) * PX, x = -W / 2, y = -H / 2, n = hash(p.x * 2, p.y * 2, 5), raised = info.walk !== undefined && !info.cuts, tall = raised && !info.sight;
  const paint = PAINTS[p.c ?? Math.floor(n * 5.99)];
  const ink = (w = 1.4, c = INK) => { g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
  const box = (bx: number, by: number, bw: number, bh: number, r: number, c: string | CanvasGradient, edge = 1.4) => { round(g, bx, by, bw, bh, r); g.fillStyle = c; g.fill(); if (edge) ink(edge); };
  const disc = (cx: number, cy: number, r: number, c: string | CanvasGradient, edge = 1.4) => { g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fillStyle = c; g.fill(); if (edge) ink(edge); };
  const line = (w: number, c: string, ...q: number[]) => { g.beginPath(); for (let i = 0; i < q.length; i += 2) g.lineTo(q[i], q[i + 1]); g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
  const across = (c: string, c2: string) => { const k = g.createLinearGradient(x, 0, x + W, 0); k.addColorStop(0, c); k.addColorStop(1, c2); return k; };
  /** The first shape of anything raised throws the shadow, always to the lower right however it is turned. */
  const cast = (draw: () => void) => { if (flat || !raised) return draw(); g.save(); g.shadowColor = fade(L.shade, 0.6); g.shadowBlur = tall ? 9 : 6; g.shadowOffsetX = tall ? 7 : 4; g.shadowOffsetY = tall ? 9 : 5; draw(); g.restore(); };
  const planks = (bx: number, by: number, s: number, t: number, c: string, cross = true) => {
    cast(() => box(bx, by, s, t, 2.5, c)); g.save(); round(g, bx, by, s, t, 2.5); g.clip();
    for (let i = 7; i < s; i += 8) line(1.1, 'rgba(50,25,10,.3)', bx + i, by, bx + i, by + t);
    const e = Math.min(5, s * 0.16); if (cross) for (const [w, col] of [[e + 2, 'rgba(50,25,10,.6)'], [e, tint(c, 0.16)]] as const) { line(w, col, bx + e, by + e, bx + s - e, by + t - e); line(w, col, bx + s - e, by + e, bx + e, by + t - e); }
    g.strokeStyle = 'rgba(50,25,10,.55)'; g.lineWidth = e * 2 + 2; g.strokeRect(bx, by, s, t); g.strokeStyle = tint(c, 0.26); g.lineWidth = e * 2; g.strokeRect(bx, by, s, t); g.restore(); round(g, bx, by, s, t, 2.5); ink(1.5);
    g.fillStyle = '#5b3a1e'; for (const [i, j] of [[e / 2, e / 2], [s - e / 2, e / 2], [e / 2, t - e / 2], [s - e / 2, t - e / 2]]) { g.beginPath(); g.arc(bx + i, by + j, 1, 0, TAU); g.fill(); }
  };
  const barrel = (cx: number, cy: number, r: number, c: string) => { cast(() => disc(cx, cy, r, tint(c, -0.2))); disc(cx, cy, r * 0.82, tint(c, 0.12), 1); disc(cx, cy, r * 0.62, tint(c, -0.08), 0.8); disc(cx + r * 0.3, cy - r * 0.28, r * 0.15, '#2a2422', 0); g.beginPath(); g.arc(cx, cy, r * 0.72, 3.5, 4.9); ink(1.5, 'rgba(255,255,255,.4)'); };
  const fronds = (cx: number, cy: number, r: number, count: number, c: string) => { for (let i = 0; i < count; i++) { const t = (i / count) * TAU + n * 3, q = r * (0.82 + hash(i, 3, 9) * 0.3), ex = cx + Math.cos(t) * q, ey = cy + Math.sin(t) * q, nx = -Math.sin(t) * r * 0.17, ny = Math.cos(t) * r * 0.17, mx = cx + Math.cos(t + 0.16) * q * 0.55, my = cy + Math.sin(t + 0.16) * q * 0.55; g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(mx + nx, my + ny, ex, ey); g.quadraticCurveTo(mx - nx, my - ny, cx, cy); g.fillStyle = tint(c, (i % 3) * 0.13 - 0.12); g.fill(); ink(0.9, 'rgba(20,40,20,.7)'); line(0.8, 'rgba(230,255,210,.35)', cx, cy, mx, my, ex, ey); } };
  const glass = (...q: number[]) => { g.beginPath(); for (let i = 0; i < q.length; i += 2) g.lineTo(q[i], q[i + 1]); g.closePath(); g.fillStyle = '#33485a'; g.fill(); ink(1); g.save(); g.clip(); line(3, 'rgba(255,255,255,.22)', q[0], q[1] + 6, q[2], q[3] - 4); g.restore(); };
  /** Wheels, body and lights shared by everything that drives. The front is at the top. */
  const body = (c: string, r: number) => { g.fillStyle = '#1f1c1e'; for (const wy of [0.2, 0.78]) for (const s of [-1, 1]) { round(g, s * (W / 2 - 1.5) - 3.5, y + H * wy - 9, 7, 18, 2.5); g.fill(); } cast(() => box(x + 1.5, y + 1.5, W - 3, H - 3, r, across(tint(c, 0.14), tint(c, -0.16)), 1.6)); for (const s of [-1, 1]) { box(s * W * 0.32 - 4, y + 2.5, 8, 4, 1.5, '#fff2c2', 0.8); box(s * W * 0.34 - 3.5, y + H - 6, 7, 3.2, 1, '#c7402f', 0.8); } };
  const along = (c: string, c2: string) => { const k = g.createLinearGradient(0, y, 0, y + H); k.addColorStop(0, c); k.addColorStop(1, c2); return k; }, couplers = () => { for (const s of [-1, 1]) { line(5, '#26282c', s * (W / 2 - 8), 0, s * (W / 2 - 1), 0); for (const v of [-H * 0.28, H * 0.28]) box(s * (W / 2 - 4) - 3.5, v - 3, 7, 6, 1, '#3a3d42', 1); } };
  g.save(); g.translate(p.x * PX, p.y * PX); g.rotate((p.a * Math.PI) / 180); if (own) g.scale(p.w / info.w, p.h / info.h); g.lineCap = g.lineJoin = 'round';

  const draw: Record<PropKind, () => void> = {
    hazard: () => {
      g.save(); g.beginPath(); g.rect(x, y, W, H); g.clip();
      g.fillStyle = '#303235'; g.fillRect(x, y, W, H);
      for (let i = x - H; i < -x; i += 14) line(6, '#f8b932', i, -y, i + H, y);
      g.restore();
    },
    reactor: () => {
      const r = W / 2 - 2, metal = g.createRadialGradient(-r * .3, -r * .45, 2, 0, 0, r);
      metal.addColorStop(0, '#f8f7f1'); metal.addColorStop(.73, '#c6d0d3'); metal.addColorStop(1, '#647282');
      cast(() => disc(0, 0, r, metal, 2));
      disc(0, 0, r * .91, '#ba4734'); disc(0, 0, r * .76, metal);
      for (let i = 0; i < 16; i++) disc(Math.cos(i * TAU / 16) * r * .66, Math.sin(i * TAU / 16) * r * .66, 1.5, '#435361', 0);
      disc(0, 0, r * .42, '#899ca4'); disc(0, 0, r * .32, metal, 1);
      for (const s of [-1, 1]) box(s * r * .45 - 4, -3, 8, 6, 1, '#f4b03c', 1);
    },
    yellowdoor: () => {
      const double = p.w >= 3, leaf = (W - 6) / (double ? 2 : 1);
      for (const sign of [-1, 1]) box(sign * (W / 2 - 2) - 2, y, 4, H, 1, '#424953');
      if (destroyed) {
        const soot = g.createRadialGradient(0, 0, 0, 0, 0, W * .65);
        soot.addColorStop(0, 'rgba(37,26,16,.55)'); soot.addColorStop(1, 'rgba(37,26,16,0)');
        disc(0, 0, W * .65, soot, 0);
        for (let i = 0; i < 12; i++) {
          const dx = W * (hash(i, p.x, 7) - .5), dy = PX * (hash(p.y, i, 8) - .5) * 1.7;
          line(2.6, i % 3 ? '#433e38' : '#eaa62a', dx, dy, dx + Math.cos(i) * 7, dy + Math.sin(i) * 6);
        }
        return;
      }
      for (const sign of double ? [1, -1] : [1]) {
        g.save(); g.translate(-sign * (W / 2 - 3), 0); g.scale(sign, 1);
        g.rotate((front ? -1 : 1) * ajar * Math.PI * .49);
        if (!flat) { g.shadowBlur = 4; g.shadowOffsetY = 3; g.shadowColor = 'rgba(32,22,10,.45)'; }
        box(0, -6, leaf, 12, 1.5, '#ffbd13', 1.6);
        g.shadowColor = 'transparent';
        line(1.5, '#ffed89', 2, -4, leaf - 2, -4);
        box(leaf * .22, -2.6, leaf * .35, 5, .8, '#364859', 1);
        line(1, '#aed7da', leaf * .25, -1, leaf * .52, -1);
        box(leaf - 9, 1, 6, 2.5, .7, '#34404a', .8);
        disc(0, 0, 2.5, '#737e86', 1); g.restore();
      }
    },
    // Each side of a closed door folds back against its own post, in panels no longer than the wall is thick.
    door: () => {
      const half = W / 2 - 3, n = Math.max(1, Math.ceil(half / (PX * 1.1))), l = half / n, turn = ajar * 1.48, y0 = (front ? 1 : -1) * ajar * PX * 0.36;
      for (const s of [-1, 1]) {
        let px = s * (W / 2 - 3), py = y0; const post = () => box(s * (W / 2 - 2.5) - 2.5, -H / 2, 5, H, 1, tint(L.wall, -0.15)); post();
        for (let i = 0; i < n; i++) { const up = (front ? -1 : 1) * (i % 2 ? -1 : 1), ex = px - s * l * Math.cos(turn), ey = py + up * l * Math.sin(turn); g.save(); if (!flat && ajar) { g.shadowColor = fade(L.shade, 0.5); g.shadowBlur = 4; g.shadowOffsetX = 3; g.shadowOffsetY = 4; } line(8.4, INK, px, py, ex, ey); g.restore(); line(6, tint(paint, -0.05), px, py, ex, ey); line(1, 'rgba(255,255,255,.35)', px, py - 1.4, ex, ey - 1.4); px = ex; py = ey; }
        disc(px + s * 4, py, 1.4, '#e8c65a', 0.6);
      }
    },
    // The leaves of open doors stay inside the cells they shut off, so what looks solid is solid.
    gate: () => { const { leaf, w } = leaves(p), k = W / w; for (const s of [-1, 1]) { const x0 = s * (W / 2 - 1), x1 = s * (W / 2 - leaf * k), y1 = PX * 0.4; g.save(); if (!flat) { g.shadowColor = fade(L.shade, 0.5); g.shadowBlur = 5; g.shadowOffsetX = 3; g.shadowOffsetY = 4; } line(9.4, INK, x0, -2, x1, y1); g.restore(); line(6.8, paint, x0, -2, x1, y1); line(1, 'rgba(255,255,255,.4)', x0, -3.6, x1, y1 - 1.6); for (const q of [0.33, 0.66]) line(1, 'rgba(40,20,10,.5)', x0 + (x1 - x0) * q, -2 + (y1 + 2) * q - 3, x0 + (x1 - x0) * q, -2 + (y1 + 2) * q + 3); disc(x1 + s * 4, y1 - 1, 1.4, '#e8c65a', 0.6); disc(x0, 0, 3.4, tint(L.wall, -0.25)); } },
    window: () => { box(x, y + H / 2 - 6, W, 12, 1.5, tint(L.wall, -0.12)); box(x + 3, y + H / 2 - 3, W - 6, 6, 1, '#9cc4d6', 1); line(1.4, 'rgba(255,255,255,.8)', x + 6, -1.2, x + W * 0.55, -1.2); for (let i = 1; i < Math.round(p.w); i++) line(1.6, INK, x + (W * i) / Math.round(p.w), -3, x + (W * i) / Math.round(p.w), 3); },
    panel: () => { const t = Math.max(H, 9); cast(() => box(x, -t / 2, W, t, 1.5, L.wall, 1.8)); line(1.2, 'rgba(255,255,255,.55)', x + 3, -t / 2 + 2.4, x + W - 3, -t / 2 + 2.4); },
    opening: () => { // slatted shutters pushed aside in a wooden frame, with a bare sill between them, like the windows of old Inferno
      const c = p.c === undefined ? WOOD : paint, { leaf, w } = leaves(p), t = H / 2, side = leaf ? (leaf * W) / w - 4 : Math.min(7, W * 0.2), n = Math.max(1, Math.round(side / 11)), one = side / n;
      box(x, -t, W, H, 0, '#d8bf93', 0); for (let v = -t + 7; v < t - 4; v += 5) line(0.9, 'rgba(90,58,28,.3)', x + side, v, -x - side, v);
      for (const s of [-1, 1]) { const a = s < 0 ? x + 4 : -x - 4 - side; g.fillStyle = 'rgba(40,22,14,.28)'; g.fillRect(s < 0 ? a + side : a - 3, -t, 3, H); for (let i = 0; i < n; i++) { const u = a + i * one; box(u, -t + 3, one, H - 6, 0.6, c, 1.2); box(u + 1.8, -t + 5, one - 3.6, H - 10, 0, tint(c, -0.62), 0); for (let v = -t + 6.6; v < t - 5; v += 2.9) line(1.4, tint(c, 0.3), u + 2.4, v, u + one - 2.4, v); } }
      for (const s of [-1, 1]) { box(x - 1, s * (t - 1) - 2.6, W + 2, 5.2, 0.8, '#a07c50', 1.3); line(1, 'rgba(255,238,205,.45)', x + 2, s * (t - 1) - 1.2, -x - 2, s * (t - 1) - 1.2); } for (const s of [-1, 1]) box(s * (W / 2 - 1.4) - 2.6, -t - 2, 5.2, H + 4, 0.8, '#87643e', 1.3); },
    railing: () => { cast(() => line(3.4, '#4a4f58', x + 2, 0, x + W - 2, 0)); line(1.2, 'rgba(255,255,255,.5)', x + 2, -0.8, x + W - 2, -0.8); const k = Math.max(1, Math.round(p.w)); for (let i = 0; i <= k; i++) disc(x + 3 + ((W - 6) * i) / k, 0, 2.8, '#777d87', 1); },
    pillar: () => { cast(() => box(x + 1, y + 1, W - 2, H - 2, 3, tint(L.wall, -0.05), 1.8)); box(x + 5, y + 5, W - 10, H - 10, 2, tint(L.wall, 0.25), 1); },
    crate: () => planks(x + 1, y + 1, W - 2, H - 2, tint(L.crate, n * 0.14 - 0.05)), bigcrate: () => planks(x + 1, y + 1, W - 2, H - 2, tint(L.crate, n * 0.14 - 0.12)), smallcrate: () => planks(x + 1, y + 1, W - 2, H - 2, tint(L.crate, n * 0.2)),
    // The Xbox: a sturdy box with a bright top, and arrows that say it can be climbed.
    step: () => { planks(x + 1, y + 1, W - 2, H - 2, tint(L.crate, -0.2), false); box(x + 8, y + 8, W - 16, H - 16, 2, tint(L.crate, 0.3), 1.2); for (const v of [4.5, -4.5]) { line(6, INK, -9, v + 4, 0, v - 4, 9, v + 4); line(3.4, '#ffd25a', -9, v + 4, 0, v - 4, 9, v + 4); } },
    drop: () => { for (let i = 0, k = Math.max(1, Math.round(W / 24)); i < k; i++) { const cx = x + ((i + 0.5) * W) / k; for (const v of [-4, 4]) { line(6, INK, cx - 6, v - 3, cx, v + 3, cx + 6, v - 3); line(3.2, '#ffd25a', cx - 6, v - 3, cx, v + 3, cx + 6, v - 3); } } },
    fountain: () => { const r = Math.min(W, H) / 2 - 1; cast(() => disc(0, 0, r, tint(L.wall, -0.14), 1.8)); disc(0, 0, r * 0.88, tint(L.wall, 0.12), 1); disc(0, 0, r * 0.74, '#5fa3bd', 1.2); disc(-r * 0.12, -r * 0.14, r * 0.55, '#7cbdd2', 0); for (const q of [0.62, 0.46]) { g.beginPath(); g.arc(0, 0, r * q, 0.4, 2.2); g.moveTo(r * q * Math.cos(3.4), r * q * Math.sin(3.4)); g.arc(0, 0, r * q, 3.4, 5.4); ink(1.2, 'rgba(255,255,255,.6)'); } disc(0, 0, r * 0.3, tint(L.wall, -0.1), 1.4); disc(0, 0, r * 0.2, '#8fcadd', 1); disc(0, 0, r * 0.09, tint(L.wall, 0.2), 1); },
    stack: () => { planks(x + 2, y + H / 2, W - 5, H / 2 - 2, tint(L.crate, -0.06)); planks(x + 1, y + 1, W - 2, H / 2 - 2, tint(L.crate, 0.08)); },
    tarp: () => { const c = p.c === undefined ? '#7d9468' : paint; cast(() => box(x + 1, y + 1, W - 2, H - 2, 4, across(tint(c, 0.12), tint(c, -0.16)), 1.7)); const k = Math.max(1, Math.round(p.w)); for (let i = 1; i < k; i++) line(1.3, 'rgba(20,30,15,.35)', x + (W * i) / k, y + 3, x + (W * i) / k + (hash(i, 1, 21) - 0.5) * 5, y + H - 3); for (const f of [0.3, 0.72]) { line(1.2, 'rgba(20,30,15,.35)', x + 3, y + H * f, x + W - 3, y + H * f + (n - 0.5) * 4); line(1, 'rgba(255,255,240,.28)', x + 3, y + H * f + 1.8, x + W - 3, y + H * f + 1.8 + (n - 0.5) * 4); } for (const [i, j] of [[x + 4, y + 4], [x + W - 4, y + 4], [x + 4, y + H - 4], [x + W - 4, y + H - 4]]) disc(i, j, 1.3, '#e8dfc4', 0.7); },
    container: () => { cast(() => box(x + 1, y + 1, W - 2, H - 2, 2, across(tint(paint, 0.1), tint(paint, -0.14)), 1.8)); for (let i = 9; i < H - 6; i += 7) { line(2.4, 'rgba(0,0,0,.17)', x + 5, y + i, x + W - 5, y + i); line(1, 'rgba(255,255,255,.22)', x + 5, y + i + 2, x + W - 5, y + i + 2); } line(2, 'rgba(0,0,0,.35)', x + 4, y + 5, x + W - 4, y + 5); line(1.4, INK, 0, y + 1, 0, y + 5); g.fillStyle = 'rgba(110,60,25,.28)'; g.beginPath(); g.ellipse(W * (n - 0.5) * 0.6, H * 0.24, W * 0.2, 9, n * 3, 0, TAU); g.fill(); },
    rack: () => { cast(() => box(x + 1, y + 1, W - 2, H - 2, 1.5, '#5d646f', 1.6)); for (let i = 0, bx = x + 4; bx < x + W - 11; i++) { const s = 9 + hash(i, 2, 7) * 8; box(bx, y + 4 + hash(i, 4, 7) * 3, Math.min(s, x + W - 4 - bx), H - 11, 1, ['#b98a55', '#8f9aa8', '#7fa07a', '#c9a13f'][Math.floor(hash(i, 5, 7) * 4)], 1); bx += s + 3; } },
    tank: () => { g.beginPath(); g.ellipse(0, 0, W / 2 - 1, H / 2 - 1, 0, 0, TAU); const k = g.createRadialGradient(-W * 0.16, -H * 0.18, 2, 0, 0, Math.max(W, H) / 2); k.addColorStop(0, '#eef2f4'); k.addColorStop(0.6, '#aab4ba'); k.addColorStop(1, '#717c84'); cast(() => { g.fillStyle = k; g.fill(); ink(1.8); }); g.beginPath(); g.ellipse(0, 0, W / 2 - 6, H / 2 - 6, 0, 0, TAU); ink(1.1, 'rgba(40,50,58,.5)'); disc(W * 0.08, H * 0.06, Math.min(W, H) * 0.14, '#87929a', 1.2); line(1.6, '#56616a', W * 0.08 - 4, H * 0.06, W * 0.08 + 4, H * 0.06); for (let i = 0; i < 8; i++) disc(Math.cos(i * 0.785) * (W / 2 - 9), Math.sin(i * 0.785) * (H / 2 - 9), 1.2, '#59646c', 0); },
    machine: () => { cast(() => box(x + 1, y + 1, W - 2, H - 2, 3, across('#8c979f', '#646f78'), 1.8)); const v = Math.min(W * 0.42, 40); for (let i = 7; i < H - 6; i += 5) line(1.8, 'rgba(20,28,34,.65)', x + 7, y + i, x + v, y + i); box(x + W - Math.min(28, W * 0.42), y + 6, Math.min(21, W * 0.32), H * 0.36, 1.5, '#26323a', 1); for (const [i, c] of ['#6fe07a', '#ffc94a', '#ff5a48'].entries()) disc(x + W - 9 - i * 6.5, y + H - 10, 1.9, c, 0.6); },
    skip: () => { cast(() => box(x + 1, y + 1, W - 2, H - 2, 4, tint(paint, -0.06), 1.8)); box(x + 6, y + 6, W - 12, H - 12, 2, tint(paint, -0.55), 1.2); for (let i = 1; i < 6; i++) { line(2, tint(paint, 0.2), x + (W * i) / 6, y + 1.5, x + (W * i) / 6, y + 5); line(2, tint(paint, 0.2), x + (W * i) / 6, y + H - 5, x + (W * i) / 6, y + H - 1.5); } g.fillStyle = 'rgba(190,170,140,.75)'; for (let i = 0; i < 6; i++) { round(g, x + 9 + hash(i, 1, 3) * (W - 34), y + 9 + hash(i, 2, 3) * (H - 25), 8 + hash(i, 3, 3) * 8, 6, 1); g.fill(); } },
    barrel: () => barrel(0, 0, W / 2 - 2, paint), barrels: () => { const r = W * 0.235; barrel(-W * 0.22, H * 0.2, r, paint); barrel(W * 0.24, H * 0.18, r, tint(paint, -0.2)); barrel(0, -H * 0.22, r, tint(paint, 0.12)); },
    sandbags: () => { const k = Math.max(1, Math.round(W / 21)), s = W / k, rows = Math.max(1, Math.round(p.h)), t = H / rows; for (let j = 0; j < rows; j++) for (let i = 0; i < k; i++) { const bx = x + i * s, by = y + j * t + (hash(i, j, 4) - 0.5) * 3; cast(() => box(bx + 0.5, by + 2, s + 1, t - 4, 7, tint('#bfa06a', hash(i, j, 6) * 0.2 - 0.1), 1.3)); line(1, 'rgba(70,50,25,.45)', bx + 5, by + t * 0.5, bx + s - 5, by + t * 0.46); line(1.2, 'rgba(255,245,215,.4)', bx + 6, by + 5.5, bx + s - 6, by + 5.5); } },
    block: () => { cast(() => box(x + 1, y + 2, W - 2, H - 4, 2, '#b9b7b0', 1.7)); box(x + 3, y + H * 0.34, W - 6, H * 0.32, 1.5, '#d6d4cc', 0.9); for (let i = 12; i < W - 8; i += 24) line(1, 'rgba(60,60,60,.35)', x + i, y + 4, x + i, y + H - 4); },
    table: () => { cast(() => box(x + 1, y + 1, W - 2, H - 2, 2.5, '#9a6b3f', 1.6)); for (let i = 8; i < H - 3; i += 8) line(1, 'rgba(50,25,10,.4)', x + 3, y + i, x + W - 3, y + i); box(x + W * 0.56, y + 6, 13, 9, 1, '#efe9da', 0.8); disc(x + W * 0.25, y + H * 0.5, 4, '#6f8790', 0.8); },
    pipes: () => { const k = Math.max(1, Math.round(H / 11)), t = H / k; for (let i = 0; i < k; i++) { const c = ['#9aa5ab', '#c08a4a', '#7f9b8c'][i % 3], by = y + i * t; const q = g.createLinearGradient(0, by, 0, by + t); q.addColorStop(0, tint(c, 0.35)); q.addColorStop(1, tint(c, -0.35)); cast(() => box(x, by + 1, W, t - 2, 3, q, 1.2)); for (let j = 20; j < W - 6; j += 40) box(x + j, by, 5, t, 1, tint(c, -0.25), 1); } },
    tyres: () => { cast(() => disc(0, 0, W / 2 - 1.5, '#2e2b2d', 1.2)); g.beginPath(); g.arc(0, 0, W / 2 - 4, 0, TAU); g.setLineDash([3, 3]); ink(1.4, '#5a5659'); g.setLineDash([]); disc(0, 0, W * 0.2, '#8b8275', 1.2); },
    generator: () => { cast(() => box(x + 1, y + 2, W - 2, H - 4, 3, '#c28f2f', 1.6)); for (let i = 6; i < W * 0.45; i += 5) line(1.8, 'rgba(40,25,5,.6)', x + i, y + 6, x + i, y + H - 6); disc(x + W * 0.72, 0, H * 0.24, '#3a3d42', 1.2); disc(x + W * 0.72, 0, H * 0.1, '#9aa1a8', 0); },
    boxes: () => { for (const [bx, by, s, t, r] of [[x + 2, y + 2, W * 0.46, H - 4, -0.06], [x + W * 0.52, y + 4, W * 0.42, H - 7, 0.09]]) { g.save(); g.translate(bx + s / 2, by + t / 2); g.rotate(r); cast(() => box(-s / 2, -t / 2, s, t, 1.5, '#c79a63', 1.3)); line(3, 'rgba(240,220,175,.75)', 0, -t / 2 + 1, 0, t / 2 - 1); line(1, 'rgba(70,40,15,.5)', -s / 2 + 1, 0, s / 2 - 1, 0); g.restore(); } },
    planter: () => { cast(() => disc(0, 0, W * 0.36, '#a55f3c')); disc(0, 0, W * 0.25, '#4a3322', 1); fronds(0, 0, W * 0.72, 9, '#5c9148'); },
    car: () => { body(paint, 11); glass(x + 7, y + H * 0.3, x + W - 7, y + H * 0.3, x + W - 11, y + H * 0.41, x + 11, y + H * 0.41); glass(x + 10, y + H * 0.76, x + W - 10, y + H * 0.76, x + W - 7, y + H * 0.84, x + 7, y + H * 0.84); box(x + 9, y + H * 0.42, W - 18, H * 0.33, 4, tint(paint, 0.2), 1); for (const s of [-1, 1]) glass(s * (W / 2 - 4), y + H * 0.42, s * (W / 2 - 8), y + H * 0.45, s * (W / 2 - 8), y + H * 0.72, s * (W / 2 - 4), y + H * 0.75); line(1, 'rgba(0,0,0,.3)', x + 9, y + H * 0.1, x + 11, y + H * 0.27); line(1, 'rgba(0,0,0,.3)', x + W - 9, y + H * 0.1, x + W - 11, y + H * 0.27); },
    pickup: () => { body(paint, 9); glass(x + 7, y + H * 0.24, x + W - 7, y + H * 0.24, x + W - 11, y + H * 0.34, x + 11, y + H * 0.34); box(x + 9, y + H * 0.35, W - 18, H * 0.16, 3, tint(paint, 0.22), 1); box(x + 6, y + H * 0.55, W - 12, H * 0.38, 2, tint(paint, -0.42), 1.3); for (let i = 1; i < 5; i++) line(1, 'rgba(255,255,255,.16)', x + 8 + ((W - 16) * i) / 5, y + H * 0.57, x + 8 + ((W - 16) * i) / 5, y + H * 0.91); },
    van: () => { body(paint, 8); glass(x + 6, y + H * 0.14, x + W - 6, y + H * 0.14, x + W - 10, y + H * 0.23, x + 10, y + H * 0.23); box(x + 6, y + H * 0.25, W - 12, H * 0.68, 4, tint(paint, 0.16), 1.1); for (let i = 1; i < 6; i++) line(1.6, 'rgba(0,0,0,.13)', x + 10, y + H * (0.27 + i * 0.105), x + W - 10, y + H * (0.27 + i * 0.105)); },
    truck: () => { body(tint(paint, -0.2), 5); box(x + 4, y + 5, W - 8, H * 0.24, 5, paint, 1.4); glass(x + 8, y + H * 0.08, x + W - 8, y + H * 0.08, x + W - 11, y + H * 0.14, x + 11, y + H * 0.14); box(x + 2, y + H * 0.29, W - 4, H * 0.69, 3, '#8d8a68', 1.7); for (let i = 1; i < 6; i++) { const by = y + H * (0.29 + i * 0.115); line(2.4, 'rgba(40,40,20,.35)', x + 4, by, x + W - 4, by); line(1, 'rgba(255,255,230,.35)', x + 4, by - 2, x + W - 4, by - 2); } },
    forklift: () => { cast(() => box(x + 3, y + H * 0.36, W - 6, H * 0.62, 5, p.c === undefined ? '#d9a02c' : paint, 1.6)); for (const s of [-1, 1]) box(s * W * 0.2 - 2.5, y + 1, 5, H * 0.38, 1, '#5f656d', 1); box(x + 5, y + H * 0.33, W - 10, 4, 1, '#3a3d42', 1); box(x + 8, y + H * 0.48, W - 16, H * 0.26, 3, '#2f3338', 1.1); },
    // Tracks and rolling stock lie along their length, with a coupler and buffers at each end of a car.
    rail: () => { const k = Math.max(2, Math.round(W / 15)), r = H * 0.29; for (let i = 0; i < k; i++) { const cx = x + ((i + 0.5) * W) / k; box(cx - 3.2, y + 3 + hash(i, 1, 23) * 3, 6.4, H - 8, 1, tint('#6b5138', hash(i, 2, 23) * 0.24 - 0.14), 0.8); } for (const s of [-r, r]) { line(4.6, 'rgba(30,26,28,.75)', x, s, x + W, s); line(2.6, '#a3a9b0', x, s, x + W, s); line(0.9, 'rgba(255,255,255,.6)', x, s - 0.8, x + W, s - 0.8); } },
    boxcar: () => { couplers(); cast(() => box(x + 7, y + 1, W - 14, H - 2, 3, along(tint(paint, 0.12), tint(paint, -0.22)), 1.8)); for (let i = 18; i < W - 14; i += 11) { line(1.8, 'rgba(0,0,0,.2)', x + i, y + 4, x + i, y + H - 4); line(0.9, 'rgba(255,255,255,.2)', x + i + 1.8, y + 4, x + i + 1.8, y + H - 4); } for (const s of [-1, 1]) box(-W * 0.09, s * (H / 2 - 3.4) - 1.8, W * 0.18, 3.6, 0.8, tint(paint, -0.34), 0.9); box(x + 11, -5, W - 22, 10, 1, tint(paint, -0.32), 1); for (let i = 17; i < W - 14; i += 7) line(1, 'rgba(255,255,255,.2)', x + i, -4, x + i, 4); g.fillStyle = 'rgba(110,60,25,.24)'; g.beginPath(); g.ellipse(W * (n - 0.5) * 0.6, H * 0.26, W * 0.09, 6, n, 0, TAU); g.fill(); },
    tanker: () => { couplers(); cast(() => box(x + 7, y + 3, W - 14, H - 6, 3, '#4a4e55', 1.6)); box(x + 10, y + 1, W - 20, H - 2, H * 0.42, along(tint(paint, 0.34), tint(paint, -0.34)), 1.8); line(2.4, 'rgba(255,255,255,.35)', x + W * 0.12, y + H * 0.27, x + W * 0.88, y + H * 0.27); for (const q of [0.2, 0.36, 0.64, 0.8]) line(2, 'rgba(0,0,0,.28)', x + W * q, y + 2, x + W * q, y + H - 2); box(-W * 0.11, -H * 0.2, W * 0.22, H * 0.4, 1.5, tint(paint, -0.3), 1); disc(0, 0, H * 0.19, tint(paint, 0.1), 1.4); disc(0, 0, H * 0.09, tint(paint, -0.4), 1); for (const s of [-1, 1]) line(1.6, '#30343a', s * 4, H * 0.2, s * 4, H / 2 - 1); for (let v = H * 0.25; v < H / 2 - 1; v += 4) line(1.4, '#30343a', -4, v, 4, v); },
    steps: () => { const k = Math.max(2, Math.round(H / 9)), t = H / k; for (let i = 0; i < k; i++) { g.fillStyle = tint(L.wall, -0.04 - (i / k) * 0.3); g.fillRect(x, y + i * t, W, t); line(1.4, 'rgba(60,40,28,.55)', x, y + i * t, x + W, y + i * t); line(1.2, 'rgba(255,255,255,.4)', x, y + i * t + 1.8, x + W, y + i * t + 1.8); } g.strokeStyle = 'rgba(60,40,28,.7)'; g.lineWidth = 1.6; g.strokeRect(x, y, W, H); },
    ramp: () => { const k = g.createLinearGradient(0, y, 0, y + H); k.addColorStop(0, fade(L.shade, 0.02)); k.addColorStop(1, fade(L.shade, 0.4)); g.fillStyle = k; g.fillRect(x, y, W, H); for (let i = 1; i < 4; i++) line(1.6, fade(L.shade, 0.3), x + W * 0.36, y + (H * i) / 4 + 5, 0, y + (H * i) / 4 - 3, x + W * 0.64, y + (H * i) / 4 + 5); for (const s of [x, x + W]) line(1.5, fade(L.shade, 0.55), s, y, s, y + H); },
    palm: () => { if (!flat) { g.save(); g.translate(5, 7); g.globalAlpha = 0.25; fronds(0, 0, W * 0.46, 10, '#202018'); g.restore(); } fronds(0, 0, W * 0.48, 11, '#5a9147'); disc(0, 0, 3.4, '#7b5a35', 1); },
    bush: () => { for (let i = 0; i < 15; i++) { const t = hash(i, 1, 12) * TAU, r = W * (0.25 + hash(i, 2, 12) * 0.25), k = t + (hash(i, 3, 12) - 0.5); line(1.3, tint('#7a6440', hash(i, 4, 12) * 0.3 - 0.1), 0, 0, Math.cos(t) * r * 0.6, Math.sin(t) * r * 0.6, Math.cos(k) * r, Math.sin(k) * r); } },
    rubble: () => { for (let i = 0; i < 13; i++) { const cx = (hash(i, 1, 14) - 0.5) * W * 0.85, cy = (hash(i, 2, 14) - 0.5) * H * 0.85, r = 2 + hash(i, 3, 14) * 5; g.beginPath(); for (let k = 0; k < 5; k++) g.lineTo(cx + Math.cos(k * 1.26 + i) * r, cy + Math.sin(k * 1.26 + i) * r * 0.8); g.closePath(); g.fillStyle = tint(L.wall, -0.1 - hash(i, 4, 14) * 0.3); g.fill(); ink(1, 'rgba(50,35,28,.6)'); } },
    cracks: () => { for (let i = 0; i < 4; i++) { const q: number[] = [0, 0]; let t = i * 1.6 + n * 4, cx = 0, cy = 0; for (let k = 0; k < 5; k++) { t += (hash(i, k, 16) - 0.5) * 1.3; cx += Math.cos(t) * W * 0.1; cy += Math.sin(t) * H * 0.1; q.push(cx, cy); } line(1.2, fade(L.shade, 0.5), ...q); } },
    drain: () => { box(x + 3, y + 3, W - 6, H - 6, 2, '#6b6f75', 1.3); for (let i = 7; i < H - 6; i += 4) line(1.7, '#26282c', x + 6, y + i, x + W - 6, y + i); },
    line: () => { g.globalAlpha = 0.75; g.fillStyle = p.c === undefined ? '#f0c93f' : paint; g.fillRect(x, -Math.max(H, 4) / 2, W, Math.max(H, 4)); },
    canopy: () => { if (!flat) { g.shadowColor = fade(L.shade, 0.55); g.shadowBlur = 8; g.shadowOffsetX = 5; g.shadowOffsetY = 7; } const c = p.c === undefined ? '#3f8f78' : paint; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(0, y + 6, x + W, y); g.quadraticCurveTo(x + W - 6, 0, x + W, y + H); g.quadraticCurveTo(0, y + H - 6, x, y + H); g.quadraticCurveTo(x + 6, 0, x, y); g.closePath(); g.fillStyle = across(tint(c, 0.14), tint(c, -0.14)); g.fill(); g.shadowColor = 'transparent'; ink(1.5); for (const [i, j] of [[x, y], [x + W, y], [x, y + H], [x + W, y + H]]) { line(1, 'rgba(0,0,0,.22)', i * 0.9, j * 0.9, 0, 0); disc(i, j, 2, '#e9ddc0', 1); } },
    rug: () => { const c = p.c === undefined ? '#9b3a34' : paint; box(x + 1, y + 1, W - 2, H - 2, 1, c, 1); g.strokeStyle = tint(c, 0.45); g.lineWidth = 1.6; g.strokeRect(x + 5, y + 5, W - 10, H - 10); for (let i = 0; i < 3; i++) { const cx = x + (W * (i + 1)) / 4; g.beginPath(); g.moveTo(cx, -7); g.lineTo(cx + 6, 0); g.lineTo(cx, 7); g.lineTo(cx - 6, 0); g.closePath(); g.fillStyle = tint(c, 0.3); g.fill(); } },
  };
  draw[p.k](); g.restore();
}
/** Drawn from the floor up: markings, then openings, then low things, then tall ones. */
export const layer = (p: Prop) => (p.k === 'canopy' || p.k === 'palm' ? 5 : PROP[p.k].cuts ? 1 : PROP[p.k].walk === undefined ? (p.k === 'bush' ? 2 : 0) : PROP[p.k].sight ? 3 : 4);
