// Tactics editor: create, duplicate, rename, delete and draw plans, then try them out live.
import { local, tr } from './i18n.ts';
import { planName } from './parts.ts';
import { ARENA, ARENAS, TRAINING, clear, dist, flat, isOpen, siteCentre, snap, walkDist, type Lane, type Pt } from './engine/maps.ts';
import { LATER, NADES, isLate, waits, type Later, type Nade, type Tactic, type Tempo } from './engine/types.ts';
import { HEAR, NADE_INFO, REACH, guard, handOut } from './engine/match.ts';
import { AUTO } from './engine/auto.ts';
import * as C from './engine/career.ts';
import { statsView } from './planstats.ts';
import { FONT, NADE_COLOR, PX, gunIcon, round } from './art.ts';
import { below, mapImage, pixels } from './mapart.ts';
import { Scene } from './scene.ts';
import { History, btn, cellAt, choose, h, icon, shape, toast, type Ctx, type Kid } from './ui.ts';

export const SLOT_COLORS = ['#ff5a3c', '#3f9dff', '#4fd07a', '#c77dff', '#ffb02e'];
type Pick = { kind: 'point' | 'nade' | 'after'; i: number } | null;
let map = ARENAS[0].id, side: 'atk' | 'def' = 'atk', slot = 0, open = '', tool: 'route' | Nade | `hold${Lane}` = 'route', floor = 0, pick: Pick = null, testing = false, later = false, eco = false, view: 'edit' | 'stats' = 'edit';
/** Opens the next visit to this screen on the numbers for one map. */
/** Each grenade inside a sentence. */
const ONE: Record<Nade, string> = { smoke: tr('a smoke'), flash: tr('a flashbang'), he: tr('an HE grenade'), molotov: tr('a molotov') };
const HOLD: Record<Lane, [name: string, color: string]> = { A: [tr('Hold A'), '#ff5a3c'], M: [tr('Hold middle'), '#ffd25a'], B: [tr('Hold B'), '#3f9dff'] };
export function showStats(id: string) { map = id; view = 'stats'; open = ''; pick = null; }
const past = new Map<string, History>();
/** How far the list of plans was scrolled. Every change draws the screen again, and the list should stay where it was. */
let rolled = 0;
/** A few choices joined into one control. */
const seg = (label: string, opts: [name: Kid, on: boolean, pick: () => void, more?: object][]) => h('div', { class: 'seg', role: 'group', 'aria-label': label }, opts.map(([n, on, pick, more]) => btn(n, pick, { 'aria-pressed': on, ...more })));

export function drawPlan(g: CanvasRenderingContext2D, t: Tactic, on: number, sel: Pick = null, after?: () => void, z = 0, late?: boolean, who?: number[]) {
  const a = ARENA.get(t.map)!, { w: VW, h: VH } = pixels(a), start = snap(a, t.side === 'atk' ? a.atk : a.def);
  g.setTransform(g.canvas.width / VW, 0, 0, g.canvas.height / VH, 0, 0); g.globalAlpha = 1; g.drawImage(mapImage(a, z === 2 ? 2 : 0), 0, 0); g.fillStyle = `rgba(12,13,22,${[0.3, 0.6, 0.12][z]})`; g.fillRect(0, 0, VW, VH);
  if (z === 1) { const { all } = below(a); g.save(); g.clip(all); g.drawImage(mapImage(a, 1), 0, 0); g.fillStyle = 'rgba(12,13,22,.16)'; g.fillRect(0, 0, VW, VH); g.restore(); g.strokeStyle = 'rgba(255,210,90,.7)'; g.lineWidth = 3; g.stroke(all); }
  g.lineJoin = g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const i of [0, 1, 2, 3, 4].sort((x, y) => +(x === on) - +(y === on))) {
    const o = (i - 2) * 4, pts = t.side === 'atk' ? [start, ...t.paths[i]] : t.paths[i], act = i === on || on < 0, at = (q: Pt) => [q.x * PX + o, q.y * PX + o] as const, col = SLOT_COLORS[i];
    g.globalAlpha = act ? 1 : 0.5;
    for (const [w, s] of [[act ? 9 : 6, 'rgba(10,10,20,.75)'], [act ? 5 : 3, col]] as const) { g.lineWidth = w; g.strokeStyle = s; g.beginPath(); for (const q of pts) g.lineTo(...at(q)); g.stroke(); }
    t.paths[i].forEach((q, n) => {
      const [x, y] = at(q), end = n === t.paths[i].length - 1, r = end ? 15 : 8;
      if (q.z) { g.strokeStyle = q.z === 2 ? '#8fd0ff' : '#ffd25a'; g.lineWidth = 2.5; g.setLineDash([5, 4]); g.beginPath(); g.arc(x, y, r + 5, 0, 7); g.stroke(); g.setLineDash([]); }
      if (i === on && sel?.kind === 'point' && sel.i === n) { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r + 6, 0, 7); g.stroke(); }
      g.fillStyle = col; g.strokeStyle = '#12131c'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
      if (end) { g.fillStyle = '#12131c'; g.font = `800 18px ${FONT}`; g.fillText(String(i + 1), x, y + 1); }
      if (q.w) { g.fillStyle = '#12131c'; round(g, x + 12, y - 26, 36, 19, 4); g.fill(); g.fillStyle = '#fff'; g.font = `700 13px ${FONT}`; g.fillText(`${q.w}s`, x + 30, y - 16); }
    });
  }
  g.globalAlpha = 1;
  t.nades.forEach((n, i) => {
    const x = n.at.x * PX, y = n.at.y * PX, off = late !== undefined && isLate(n) !== late, act = n.slot === on || on < 0 || isLate(n); g.globalAlpha = off ? 0.2 : act ? 1 : 0.45;
    g.fillStyle = NADE_COLOR[n.kind] + '55'; g.beginPath(); g.arc(x, y, (n.kind === 'flash' ? 1.4 : 2.4) * PX, 0, 7); g.fill(); g.strokeStyle = NADE_COLOR[n.kind]; g.lineWidth = 2; g.setLineDash([6, 5]); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#12131cdd'; round(g, x - 15, y - 15, 30, 30, 6); g.fill(); g.strokeStyle = sel?.kind === 'nade' && sel.i === i ? '#fff' : isLate(n) ? '#f0b83f' : SLOT_COLORS[n.slot]; g.lineWidth = 3; g.stroke();
    let im = pics.get(n.kind); if (!im) { im = new Image(); im.src = gunIcon(n.kind); pics.set(n.kind, im); im.onload = () => drawPlan(g, t, on, sel, after, z, late, who); } if (im.complete) g.drawImage(im, x - 33, y - 12, 66, 24);
    if (who && isLate(n) && !off) { const k = who[i]; g.fillStyle = k < 0 ? '#e2502f' : SLOT_COLORS[k]; g.strokeStyle = '#12131c'; g.lineWidth = 2; g.beginPath(); g.arc(x + 15, y + 14, 10, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#12131c'; g.font = `800 14px ${FONT}`; g.fillText(k < 0 ? '!' : String(k + 1), x + 15, y + 15); }
  });
  g.globalAlpha = 1; after?.();
}
/** Spots for after the plant are square. Yours are filled in, and outlines are roughly where the others go by themselves. */
function drawAfter(g: CanvasRenderingContext2D, t: Tactic, who: number[], on: number, sel: Pick) {
  const a = ARENA.get(t.map)!, bomb = siteCentre(a, t.site); g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const i of [...who].sort((x, y) => +(x === on) - +(y === on))) {
    const own = t.after?.[i], q = own ?? guard(a, t, i, bomb), from = t.paths[i].at(-1), x = q.x * PX, y = q.y * PX, col = SLOT_COLORS[i]; g.globalAlpha = i === on ? 1 : 0.8;
    if (from && i === on) { g.setLineDash([9, 8]); for (const [w, s] of [[7, 'rgba(10,10,20,.75)'], [3.5, col]] as const) { g.lineWidth = w; g.strokeStyle = s; g.beginPath(); g.moveTo(from.x * PX + (i - 2) * 4, from.y * PX + (i - 2) * 4); g.lineTo(x, y); g.stroke(); } g.setLineDash([]); }
    if (i === on) { g.strokeStyle = '#fff'; g.lineWidth = sel?.kind === 'after' ? 4 : 2; round(g, x - 20, y - 20, 40, 40, 8); g.stroke(); }
    if (q.z) { g.strokeStyle = q.z === 2 ? '#8fd0ff' : '#ffd25a'; g.lineWidth = 2.5; g.setLineDash([5, 4]); g.beginPath(); g.arc(x, y, 27, 0, 7); g.stroke(); g.setLineDash([]); }
    g.fillStyle = own ? col : 'rgba(18,19,28,.85)'; g.strokeStyle = own ? '#12131c' : col; g.lineWidth = 3; round(g, x - 15, y - 15, 30, 30, 5); g.fill(); g.stroke(); g.fillStyle = own ? '#12131c' : col; g.font = `800 18px ${FONT}`; g.fillText(String(i + 1), x, y + 1);
  }
  g.globalAlpha = 1;
}
const pics = new Map<string, HTMLImageElement>();
export const planCanvas = (t: Tactic, on = -1) => { const { w, h: high } = pixels(ARENA.get(t.map)!), c = h('canvas', { width: w, height: high, 'aria-label': tr`${planName(t)} on the map` }); drawPlan(c.getContext('2d')!, t, on); return c; };

export function tacticsPage(x: Ctx): Kid {
  const { c } = x; if (!ARENA.has(map)) map = ARENAS[0].id;
  const a = ARENA.get(map)!, list = C.tacticsFor(c, map, side, eco), auto = C.isAuto(c, map, side, eco), inUse = C.tactic(c, map, side, eco), t = list.find((q) => q.id === open) ?? inUse, five = C.squad(c, C.mine(c)).slice(0, 5);
  open = t.id;
  const hist = past.get(t.id) ?? new History(); past.set(t.id, hist);
  const redraw = () => x.show(), done = () => { x.save(); x.show(); };
  /** A changed plan starts a new count, keeps its last practice result to compare with, and Auto trusts its old record half as much. */
  const moved = () => C.restart(c, t.id);
  /** Ready-made plans never change: the first edit makes your own copy and opens it. */
  const mine = (matters = true): Tactic => { if (t.own) { hist.mark(t); if (matters) moved(); return t; } const { hold: _, ...rest } = structuredClone(t), n: Tactic = { ...rest, id: `own:${c.nextId++}`, name: `${t.name} (mine)`, own: true }; c.tactics.push(n); open = n.id; if (matters) C.retry(c, t.id, n.id); if (!auto && inUse.id === t.id) C.setPlan(c, map, side, n.id, eco); const k = new History(); k.mark(n); past.set(n.id, k); return n; };
  const add = (n: Tactic) => { c.tactics.push(n); open = n.id; pick = null; done(); };
  const blank = () => add({ id: `own:${c.nextId++}`, name: eco ? tr('New eco plan') : tr('New plan'), map, side, site: 'A', tempo: eco ? 'fast' : 'normal', ...(eco && { eco }), nades: [], own: true, paths: side === 'atk' ? [[], [], [], [], []] : structuredClone(list.find(C.playable)!.paths) });
  const swap = (n: Tactic | null) => { if (!n) return; moved(); c.tactics[c.tactics.findIndex((q) => q.id === t.id)] = n; pick = null; done(); };
  const remove = () => { if (!pick) return; const n = mine(); if (pick.kind === 'nade') n.nades.splice(pick.i, 1); else if (pick.kind === 'after') C.setAfter(n, slot, null); else if (side === 'atk') n.paths[slot].splice(pick.i, 1); pick = null; done(); };

  const storeys = [[tr('Upper'), 2], [tr('Ground'), 0], [tr('Under'), 1]].filter(([, z]) => !z || (z === 2 ? a.floors > 2 : a.under?.includes('1'))) as [string, number][]; if (!storeys.some(([, z]) => z === floor)) floor = 0; if (side === 'atk') { if (tool.startsWith('hold')) tool = 'route'; } else later = false;
  if (pick && (pick.kind === 'nade' ? !t.nades[pick.i] || (side === 'atk' && isLate(t.nades[pick.i]) !== later) : (pick.kind === 'after') !== later)) pick = null;
  const lane = tool.startsWith('hold') ? (tool.slice(4) as Lane) : null, { w: VW, h: VH } = pixels(a), canvas = h('canvas', { width: VW, height: VH, tabindex: 0, 'aria-label': tr`${planName(t)} on ${a.name}` }) as HTMLCanvasElement, g = canvas.getContext('2d')!;
  let work: Tactic | null = null;
  /** Who brings each grenade of a plan, just as it will be in the match. */
  const share = (p: Tactic) => handOut(a, p, five.map((q) => q.role)).who, bring = share(t), lost = (l: number[]) => l.filter((k) => k < 0).length;
  /** The place under the pointer. Tunnels that run under solid ground can be used without changing floor. */
  const spot = (e: PointerEvent): Pt => { const q = cellAt(canvas, e, a); return a.floors < 2 ? q : { ...q, z: floor === 1 || (!isOpen(a, q.x, q.y) && isOpen(a, q.x, q.y, 1)) ? 1 : floor === 2 && isOpen(a, q.x, q.y, 2) ? 2 : 0 }; };
  /** Your spots for holding each part of the map are filled in, and the ones worked out for you are rings. */
  const paint = (p: Tactic) => drawPlan(g, p, lane ? 9 : slot, pick, later ? () => drawAfter(g, p, [0, 1, 2, 3, 4], slot, pick) : p.after?.[slot] && !lane ? () => drawAfter(g, p, [slot], slot, null) : lane ? () => { for (const l of ['A', 'M', 'B'] as const) { const own = c.holds[map]?.[l] ?? [], [, col] = HOLD[l]; g.globalAlpha = l === lane ? 1 : 0.45; for (const q of [...own, ...a.holds[l].filter((k) => own.every((o) => dist(o, k) > 2))]) { const mine = own.includes(q); g.fillStyle = mine ? col : 'rgba(18,19,28,.85)'; g.strokeStyle = mine ? '#12131c' : col; g.lineWidth = 3.5; g.beginPath(); g.arc(q.x * PX, q.y * PX, 14, 0, 7); g.fill(); g.stroke(); g.fillStyle = mine ? '#12131c' : col; g.font = `800 17px ${FONT}`; g.fillText(l, q.x * PX, q.y * PX + 1); } } g.globalAlpha = 1; } : undefined, floor, side === 'atk' ? later : undefined, later ? share(p) : undefined);
  const near = (q: Pt, l: { q: Pt; v: any }[]) => l.map((k) => ({ ...k, d: flat(k.q, q) })).filter((k) => k.d < 1).sort((m, n) => m.d - n.d)[0]?.v;
  /** Whether Terrorists can walk there at all. */
  const reached = (q: Pt) => Number.isFinite(walkDist(a, snap(a, a.atk), q));
  const shift = (i: number) => ((i - 2) * 4) / PX;
  canvas.onpointerdown = (e) => {
    if (lane) {
      const p = snap(a, spot(e)), own = c.holds[map]?.[lane] ?? [], kept = own.filter((k) => dist(k, p) > 1.2);
      if (kept.length === own.length && own.length >= 4) return toast(tr('Four spots is the most for one part of the map. Click one of yours to remove it.'));
      C.setHold(c, map, lane, kept.length < own.length ? kept : [...own, p]); return done();
    }
    const hitN = near(spot(e), t.nades.flatMap((n, i) => (side === 'def' || isLate(n) === later ? [{ q: n.at, v: i }] : [])));
    if (later && tool === 'route' && hitN === undefined) {
      const p = snap(a, spot(e)), hit = near(spot(e), (t.after ?? []).flatMap((k, i) => (k ? [{ q: k, v: i }] : [])));
      if (hit === undefined) { if (!reached(p)) return toast(tr('Nobody can walk to that spot.')); C.setAfter(mine(), slot, p); pick = { kind: 'after', i: slot }; return done(); }
      if (hit !== slot) { slot = hit; pick = null; return redraw(); }
      pick = { kind: 'after', i: slot }; canvas.setPointerCapture(e.pointerId); return paint(t);
    }
    const q = spot(e);
    const hitP = near(q, t.paths[slot].map((k, i) => ({ q: { x: k.x + shift(slot), y: k.y + shift(slot) }, v: i }))), hitS = near(q, t.paths.flatMap((l, i) => (l.length ? [{ q: { x: l.at(-1)!.x + shift(i), y: l.at(-1)!.y + shift(i) }, v: i }] : [])));
    if (hitN !== undefined) { pick = { kind: 'nade', i: hitN }; if (!later) slot = t.nades[hitN].slot; } else if (hitP !== undefined && tool === 'route') pick = { kind: 'point', i: hitP };
    else if (hitS !== undefined && hitS !== slot && tool === 'route') { slot = hitS; pick = null; return redraw(); }
    else {
      const p = snap(a, q);
      if (tool !== 'route') { const kind = tool as Nade, held = t.nades.filter((n) => isLate(n) === later && (later || n.slot === slot)), { max, name } = NADE_INFO[kind]; if (later) { if (held.length >= 10) return toast(tr('A plan can have ten grenades for after the plant.')); } else if (held.length >= 4) return toast(tr('Each player can carry four grenades.')); if (!later && held.filter((n) => n.kind === kind).length >= max) return toast(tr`Each player can carry ${max} of these: ${tr(name).toLowerCase()}.`); const more = { slot: later ? 0 : slot, kind, at: p, when: later ? ('plant' as const) : ('go' as const) }; if (lost(share({ ...t, nades: [...t.nades, more] })) > lost(bring)) return toast(later ? tr`No player has room for one more: ${tr(name).toLowerCase()}. What they throw before the plant counts too.` : tr('That room is needed for a grenade after the plant. Remove one there first.')); const n = mine(); n.nades.push(more); pick = { kind: 'nade', i: n.nades.length - 1 }; }
      else if (side === 'def') { mine().paths[slot] = [p]; pick = { kind: 'point', i: 0 }; }
      else { if (t.paths[slot].length >= 8) return toast(tr('A route can have eight points.')); const n = mine(); n.paths[slot].push(p); pick = { kind: 'point', i: n.paths[slot].length - 1 }; }
      return done();
    }
    canvas.setPointerCapture(e.pointerId); paint(t);
  };
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId) || !pick) return;
    const q = spot(e); if (!work) { const from = pick.kind === 'nade' ? t.nades[pick.i].at : pick.kind === 'after' ? t.after![slot]! : t.paths[slot][pick.i]; if (flat(q, from) < 0.7) return; work = mine(); }
    const p = snap(a, pick.kind !== 'point' ? q : { ...q, x: q.x - shift(slot), y: q.y - shift(slot) });
    if (pick.kind === 'nade') work.nades[pick.i].at = p; else if (pick.kind === 'after') { if (reached(p)) C.setAfter(work, slot, p); } else { const o = work.paths[slot][pick.i]; work.paths[slot][pick.i] = o.w ? { ...p, w: o.w } : p; }
    paint(work);
  };
  canvas.onpointerup = () => { if (!lane) done(); };
  canvas.onkeydown = (e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); } };
  paint(t);

  const go = (fn: () => void) => () => { fn(); pick = null; testing = false; redraw(); }, other = (fn: () => void) => go(() => { fn(); open = ''; rolled = 0; });
  const note = eco ? tr('Used by itself whenever your team saves money: an eco or a half buy.') : local(a.about);
  const top = h('div', { class: 'head' }, h('h1', {}, tr('Tactics')), seg(tr('Tactics'), (['edit', 'stats'] as const).map((v) => [v === 'edit' ? tr('Edit') : tr('Statistics'), v === view, go(() => { view = v; })])), h('p', { class: eco ? 'soft' : 'soft mapnote', title: note }, note),
    choose(ARENAS.map((m) => [m.id, TRAINING.has(m.id) ? tr`${m.name} (training)` : m.name]), map, (v) => other(() => { map = v; })(), tr('Map')),
    seg(tr('Side'), (['atk', 'def'] as const).map((s) => [s === 'atk' ? tr('Terrorist') : tr('Counter-Terrorist'), s === side, other(() => { side = s; })])), seg(tr('Used in'), [false, true].map((v) => [v ? tr('Eco rounds') : tr('Normal rounds'), v === eco, other(() => { eco = v; })])));
  if (view === 'stats') { const v = statsView(x, t, list, SLOT_COLORS, (g, after) => drawPlan(g, t, -1, null, after), (id) => { open = id; pick = null; redraw(); }); return h('div', { class: 'tstats' }, top, h('div', { class: 'tactic', style: shape(a) }, h('div', { class: 'tleft' }, h('div', { class: 'card compare' }, v.table), h('aside', { class: 'card planside' }, v.side)), v.board)); }

  const entry = (q: Tactic) => { const f = c.form[q.id]; return btn([h('b', {}, planName(q)), f && h('small', { title: tr`Won ${f.w} of ${f.n} (${Math.round((100 * f.w) / f.n)}%)` }, tr`${Math.round((100 * f.w) / f.n)}% of ${f.n}`), !auto && q.id === inUse.id && h('span', { class: 'pill gold' }, tr('In use'))], go(() => { open = q.id; }), { 'aria-pressed': q.id === t.id, title: planName(q) }); };
  const listed = h('div', { class: 'planlist', onscroll: () => { rolled = listed.scrollTop; } }, ([[tr('Your plans'), list.filter((q) => q.own)], [tr('Ready-made plans'), list.filter((q) => !q.own)]] as const).map(([name, l]) => l.length > 0 && [h('h3', {}, name), l.map(entry)])) as HTMLElement;
  queueMicrotask(() => { listed.scrollTop = rolled; const on = listed.querySelector('[aria-pressed="true"]')?.getBoundingClientRect(), box = listed.getBoundingClientRect(); if (on && on.bottom > box.bottom) listed.scrollTop += on.bottom - box.bottom + 6; else if (on && on.top < box.top) listed.scrollTop -= box.top - on.top + 30; });
  const away = C.goneFrom(c, map, side, eco);
  const plans = h('section', { class: 'card plans' }, h('div', { class: 'top' }, h('h2', {}, tr('Plans')), btn(tr('New'), blank, { class: 'go' })),
    h('button', { type: 'button', class: 'auto switch', role: 'switch', 'aria-checked': auto, onclick: () => { C.setPlan(c, map, side, auto ? t.id : AUTO, eco); done(); } }, h('span', {}, h('b', {}, tr('Auto')), h('small', {}, tr('Picks a plan every round'))), h('i')), listed,
    away.length > 0 && btn(tr`Restore ready-made plans (${away.length})`, () => { C.restorePlans(c, map, side, eco); done(); }, { class: 'wideb', title: away.map(planName).join(', ') }));

  const stage = h('div', { class: 'stage' }, canvas);
  if (testing) queueMicrotask(() => trial(stage, x, t));
  const nade = pick?.kind === 'nade' ? t.nades[pick.i] : undefined, point = pick?.kind === 'point' ? t.paths[slot][pick.i] : undefined;
  const stay = t.after?.[slot], far = !!stay && dist(stay, siteCentre(a, t.site)) > HEAR.shot / 2;
  const carrier = (n: { slot: number; at: Pt }) => later ? five.some((_, i) => dist(guard(a, t, i, siteCentre(a, t.site)), n.at) <= REACH) : side === 'atk' ? [...t.paths[n.slot], snap(a, a.atk)].some((q) => dist(q, n.at) <= REACH) : t.paths[n.slot].some((q) => dist(q, n.at) <= REACH);
  const using = !auto && t.id === inUse.id, line = (label: string, ...kids: Kid[]) => h('div', { class: 'line' }, h('span', {}, label), kids), drop = btn(tr('Remove selected'), remove), who = `${slot + 1} ${five[slot]?.nick ?? ''}`;
  const wipe = side === 'atk' && !later && t.paths[slot].length > 0 && btn(tr('Clear route'), () => { mine().paths[slot] = []; pick = null; done(); });
  /** Who buys and throws a grenade after the plant. */
  const bringer = (n: Tactic['nades'][number]): Kid => {
    const i = t.nades.indexOf(n), k = bring[i], away = k >= 0 && dist(guard(a, t, k, siteCentre(a, t.site)), n.at) > REACH;
    return [line(tr('Carried by'), choose([['', k >= 0 && n.by === undefined ? tr`Automatic: ${five[k].nick}` : tr('Automatic')], ...five.map((p, j): [string, string] => [String(j), `${j + 1} ${p.nick}`])], n.by === undefined ? '' : String(n.by), (v) => {
      const { by: _, ...rest } = n, next = v ? { ...rest, by: +v } : rest, l = share({ ...t, nades: t.nades.with(i, next) }); if (v && (l[i] !== +v || lost(l) > lost(bring))) { toast(tr`${five[+v].nick} has no room for it. What they throw before the plant counts too.`); return redraw(); }
      mine().nades[i] = next; done(); }, tr('Carried by'))),
      k < 0 ? h('small', { class: 'warn' }, tr('Nobody has room to carry it, so it is not thrown.')) : away && carrier(n) ? h('small', { class: 'warn' }, tr`${five[k].nick} holds too far away to throw it there.`) : carrier(n) && h('small', {}, tr('If they cannot throw it, a teammate who has one does.'))];
  };
  /** What is selected on the map, or else what a click on it does. */
  const about = (): Kid => {
    if (lane) return [h('b', {}, HOLD[lane][0]), h('p', { class: 'soft' }, `${lane === 'M' ? tr('Click to add or remove a spot where your team holds the middle.') : tr`Click to add or remove a spot where your team holds ${lane}.`} ${tr('The ready-made Counter-Terrorist plans use your spots first, then the ringed ones.')}`), c.holds[map] && h('div', { class: 'row' }, btn(tr('Clear my spots'), () => { for (const l of ['A', 'M', 'B'] as const) C.setHold(c, map, l, []); done(); }))];
    if (nade) return [h('b', {}, later ? tr`${tr(NADE_INFO[nade.kind].name)}, after the plant` : tr`${tr(NADE_INFO[nade.kind].name)}, player ${nade.slot + 1}`), choose(later ? LATER.map((k): [string, string] => [k, k === 'defuse' ? tr('During a defuse') : waits(k) ? tr`After ${waits(k)} seconds` : tr('Right away')]) : [['go', side === 'atk' ? tr('When moving in') : tr('When a push is heard')], ...[2, 5, 10, 15, 20, 30, 45].map((n): [string, string] => [String(n), tr`At ${n} seconds`])], String(nade.when), (v) => { const i = pick!.i; mine().nades[i].when = later ? (v as Later) : v === 'go' ? 'go' : +v; done(); }, tr('When to throw')), later && nade.when !== 'defuse' && waits(nade.when as Later) > 0 && (nade.kind === 'molotov' || nade.kind === 'he') && h('small', {}, tr('If someone defuses before that, it is thrown at them right away.')), later && bringer(nade), !carrier(nade) && h('small', { class: 'warn' }, later ? tr('Nobody holds close enough to throw it there.') : tr('Out of range from this route.')), h('div', { class: 'row' }, drop)];
    if (tool !== 'route') return [h('b', {}, tr(NADE_INFO[tool as Nade].name)), h('p', { class: 'soft' }, later ? tr`Click where your team should throw ${ONE[tool as Nade]} after the plant. Your team buys one for it, and whoever has one and is close enough throws it.` : tr`Click where the selected player should throw ${ONE[tool as Nade]}.`)];
    if (later) return [h('b', {}, tr`After the plant, player ${slot + 1}`), stay ? [far ? h('small', { class: 'warn' }, tr('Too far from the site to hear someone defusing.')) : !clear(a, stay, siteCentre(a, t.site)) && h('small', { class: 'warn' }, tr('No view of the middle of the site from here.')), h('p', { class: 'soft' }, tr('Drag the spot to move it.')), h('div', { class: 'row' }, btn(tr('Let them decide'), () => { C.setAfter(mine(), slot, null); pick = null; done(); }))] : h('p', { class: 'soft' }, `${t.own ? tr('Finishes their route first, then finds a spot with a view of the bomb.') : tr('Finds a spot with a view of the bomb.')} ${tr('Click the map to choose one.')} ${tr('Outlined numbers are roughly where players go by themselves.')}`)];
    if (point && side === 'atk') return [h('b', {}, `${who}, ${tr`Point ${pick!.i + 1}`.toLowerCase()}`), choose([0, 2, 4, 6, 10, 15, 20].map((n) => [String(n), n ? tr`Wait ${n} seconds` : tr('Do not wait')]), String(point.w ?? 0), (v) => { const i = pick!.i, n = mine(), { w: _, ...q } = n.paths[slot][i]; n.paths[slot][i] = +v ? { ...q, w: +v } : q; done(); }, tr('Wait at this point')), h('div', { class: 'row' }, drop, wipe)];
    return [h('b', {}, who), h('p', { class: 'soft' }, side === 'atk' ? tr('Click to add points to the selected player\'s route. Drag a point to move it.') : tr('Click where the selected player should hold.')), wipe && h('div', { class: 'row' }, wipe)];
  };
  const plan = h('section', { class: 'card theplan' },
    h('div', { class: 'top' }, h('input', { value: planName(t), maxlength: 30, 'aria-label': tr('Name'), title: tr('Name'), onchange: (e: any) => { const v = e.target.value.trim(); if (v) { mine(false).name = v; done(); } } }), btn(icon('copy'), () => add({ ...structuredClone(t), id: `own:${c.nextId++}`, name: tr`${planName(t)} copy`.slice(0, 30), own: true }), { 'aria-label': tr('Duplicate'), title: tr('Duplicate') }),
      btn(icon('bin'), () => { if (!list.some((q) => q !== t && C.playable(q))) return toast(tr('Your team needs at least one finished plan here. Make another one or restore the ready-made plans first.')); if (!confirm(t.own ? tr`Delete ${planName(t)}?` : tr`Delete ${planName(t)}? You can restore it with the button below the list of plans.`)) return; C.deletePlan(c, t.id); open = ''; pick = null; done(); }, { 'aria-label': tr('Delete'), title: tr('Delete') })),
    side === 'atk' && [line(tr('Target site'), seg(tr('Target site'), (['A', 'B'] as const).map((s) => [s, t.site === s, () => { if (s === t.site) return; const n = mine(), had = !!n.after || n.nades.some(isLate); n.site = s; delete n.after; n.nades = n.nades.filter((q) => !isLate(q)); if (had) toast(tr('Spots and grenades for after the plant belonged to the other site, so they are cleared. Undo brings them back.')); done(); }]))),
      line(tr('Move in'), choose([['fast', tr('Straight away')], ['normal', tr('After 24 seconds')], ['slow', tr('After 42 s, quietly')]], t.tempo, (v) => { mine().tempo = v as Tempo; done(); }, tr('When to move in')))],
    line(tr('Used in'), choose([['', tr('Normal rounds')], ['eco', tr('Eco rounds')]], t.eco ? 'eco' : '', (v) => { const n = mine(); if (v) n.eco = true; else delete n.eco; eco = !!v; done(); }, tr('Used in'))),
    later && line(tr('Leftover grenades'), choose([['', tr('Use freely')], ['keep', tr('Save for the defuser')]], t.keep?.some(Boolean) ? 'keep' : '', (v) => { C.setKeep(mine(), !!v); done(); }, tr('Leftover grenades'))),
    using ? h('p', { class: 'using' }, tr('Your team uses this plan')) : btn(auto ? tr('Always use this') : tr('Use this plan'), () => { C.setPlan(c, map, side, t.id, eco); done(); }, { class: 'go' }),
    h('div', { class: 'about2' }, about()));
  const pickTool = (k: typeof tool, pic: Kid, name: string) => btn([pic, h('span', {}, name)], () => { tool = k; pick = null; testing = false; redraw(); }, { 'aria-pressed': tool === k, title: name });
  const rail = h('div', { class: 'rail' }, side === 'atk' && seg(tr('Plan'), [false, true].map((v) => [v ? tr('After plant') : tr('Before plant'), v === later, go(() => { later = v; tool = 'route'; })])),
    h('div', { class: 'kit2' }, pickTool('route', icon(side === 'atk' && !later ? 'route' : 'pin'), side === 'atk' && !later ? tr('Route') : tr('Position')), side === 'def' && (['A', 'M', 'B'] as const).map((l) => pickTool(`hold${l}`, h('i', { class: 'lane', 'aria-hidden': 'true', style: `--c:${HOLD[l][1]}` }, l), HOLD[l][0])), NADES.map((k) => pickTool(k, h('img', { src: gunIcon(k), alt: '', class: 'ni' }), tr(NADE_INFO[k].name)))),
    storeys.length > 1 && h('div', { class: 'floors' }, seg(tr('Floor'), storeys.map(([n, z]) => [n, floor === z, () => { floor = z; redraw(); }]))));
  const strip = h('div', { class: 'strip' }, h('div', { class: 'team5' }, five.map((p, i) => btn([h('i', {}, i + 1), h('span', {}, h('b', {}, p.nick), h('span', { class: 'under' }, h('small', {}, later ? (t.after?.[i] ? tr('Your spot') : tr('Decides alone')) : i === 2 && side === 'atk' ? tr('Bomb') : tr(p.role)), t.nades.map((n, j) => bring[j] === i && h('img', { src: gunIcon(n.kind), alt: tr(NADE_INFO[n.kind].name), class: side === 'atk' && isLate(n) !== later ? 'other' : '' }))))], () => { slot = i; pick = null; if (lane) tool = 'route'; redraw(); }, { style: `--c:${SLOT_COLORS[i]}`, 'aria-pressed': i === slot && !lane, title: p.nick }))),
    btn(icon('undo'), () => swap(hist.undo(t)), { disabled: !t.own || !hist.canUndo, 'aria-label': tr('Undo'), title: tr('Undo') }), btn(icon('redo'), () => swap(hist.redo(t)), { disabled: !t.own || !hist.canRedo, 'aria-label': tr('Redo'), title: tr('Redo') }),
    btn([icon(testing ? 'stop' : 'play'), h('span', {}, testing ? tr('Stop test') : tr('Test run'))], () => { testing = !testing; redraw(); }, { class: 'test', 'aria-pressed': testing, 'aria-label': testing ? tr('Stop test') : tr('Test run'), title: testing ? tr('Stop test') : tr('Test run') }));
  return h('div', { class: 'tstats editing' }, top, h('div', { class: 'tactic', style: shape(a) }, plans, plan, h('div', { class: 'tboard' }, strip, rail, stage)));
}

/** Plays the plan on the editor's own canvas against a practice side. */
function trial(stage: HTMLElement, x: Ctx, t: Tactic) {
  const { w, h: high } = pixels(ARENA.get(t.map)!), c = h('canvas', { width: w, height: high, 'aria-label': tr('Test run') }) as HTMLCanvasElement, g = c.getContext('2d')!, note = h('div', { class: 'call' }, tr`Testing ${planName(t)}`);
  stage.replaceChildren(c, note);
  let m = C.practice(x.c, t), s = new Scene(m), last = performance.now(), acc = 0; s.auto = false;
  const loop = (now: number) => {
    if (!c.isConnected) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt * 2;
    while (acc >= 0.1) { acc -= 0.1; if (m.phase === 'end' && m.t > m.endT - 0.2) { m = C.practice(x.c, t); s = new Scene(m); s.auto = false; } m.step(); }
    note.textContent = m.phase === 'end' ? local(m.message) : tr`Testing ${planName(t)}`;
    s.draw(g, acc / 0.1, dt, 2); requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
