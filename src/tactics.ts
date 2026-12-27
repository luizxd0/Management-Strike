// Tactics editor: create, duplicate, rename, delete and draw plans, then try them out live.
import { ARENA, ARENAS, dist, snap, type Pt } from './engine/maps.ts';
import { NADES, type Nade, type Tactic, type Tempo } from './engine/types.ts';
import { NADE_INFO, REACH } from './engine/match.ts';
import { AUTO } from './engine/auto.ts';
import { changed } from './engine/stats.ts';
import * as C from './engine/career.ts';
import { statsView } from './planstats.ts';
import { FONT, NADE_COLOR, PX, VH, VW, gunIcon, mapImage, round } from './art.ts';
import { Scene } from './scene.ts';
import { History, btn, cellAt, choose, h, head, toast, type Ctx, type Kid } from './ui.ts';

export const SLOT_COLORS = ['#ff5a3c', '#3f9dff', '#4fd07a', '#c77dff', '#ffb02e'];
type Pick = { kind: 'point' | 'nade'; i: number } | null;
let map = 'saltmarket', side: 'atk' | 'def' = 'atk', slot = 0, open = '', tool: 'route' | Nade = 'route', pick: Pick = null, testing = false, eco = false, view: 'edit' | 'stats' = 'edit';
/** Opens the next visit to this screen on the numbers for one map. */
export function showStats(id: string) { map = id; view = 'stats'; open = ''; pick = null; }
const past = new Map<string, History>();

export function drawPlan(g: CanvasRenderingContext2D, t: Tactic, on: number, sel: Pick = null, after?: () => void) {
  const a = ARENA.get(t.map)!, start = snap(a, t.side === 'atk' ? a.atk : a.def);
  g.setTransform(g.canvas.width / VW, 0, 0, g.canvas.height / VH, 0, 0); g.globalAlpha = 1; g.drawImage(mapImage(a), 0, 0); g.fillStyle = 'rgba(12,13,22,.3)'; g.fillRect(0, 0, VW, VH);
  g.lineJoin = g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const i of [0, 1, 2, 3, 4].sort((x, y) => +(x === on) - +(y === on))) {
    const o = (i - 2) * 4, pts = t.side === 'atk' ? [start, ...t.paths[i]] : t.paths[i], act = i === on || on < 0, at = (q: Pt) => [q.x * PX + o, q.y * PX + o] as const, col = SLOT_COLORS[i];
    g.globalAlpha = act ? 1 : 0.5;
    for (const [w, s] of [[act ? 9 : 6, 'rgba(10,10,20,.75)'], [act ? 5 : 3, col]] as const) { g.lineWidth = w; g.strokeStyle = s; g.beginPath(); for (const q of pts) g.lineTo(...at(q)); g.stroke(); }
    t.paths[i].forEach((q, n) => {
      const [x, y] = at(q), end = n === t.paths[i].length - 1, r = end ? 15 : 8;
      if (i === on && sel?.kind === 'point' && sel.i === n) { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r + 6, 0, 7); g.stroke(); }
      g.fillStyle = col; g.strokeStyle = '#12131c'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
      if (end) { g.fillStyle = '#12131c'; g.font = `800 18px ${FONT}`; g.fillText(String(i + 1), x, y + 1); }
      if (q.w) { g.fillStyle = '#12131c'; round(g, x + 12, y - 26, 36, 19, 4); g.fill(); g.fillStyle = '#fff'; g.font = `700 13px ${FONT}`; g.fillText(`${q.w}s`, x + 30, y - 16); }
    });
  }
  g.globalAlpha = 1;
  t.nades.forEach((n, i) => {
    const x = n.at.x * PX, y = n.at.y * PX, act = n.slot === on || on < 0; g.globalAlpha = act ? 1 : 0.45;
    g.fillStyle = NADE_COLOR[n.kind] + '55'; g.beginPath(); g.arc(x, y, (n.kind === 'flash' ? 1.4 : 2.4) * PX, 0, 7); g.fill(); g.strokeStyle = NADE_COLOR[n.kind]; g.lineWidth = 2; g.setLineDash([6, 5]); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#12131cdd'; round(g, x - 15, y - 15, 30, 30, 6); g.fill(); g.strokeStyle = sel?.kind === 'nade' && sel.i === i ? '#fff' : SLOT_COLORS[n.slot]; g.lineWidth = 3; g.stroke();
    let im = pics.get(n.kind); if (!im) { im = new Image(); im.src = gunIcon(n.kind); pics.set(n.kind, im); im.onload = () => drawPlan(g, t, on, sel, after); } if (im.complete) g.drawImage(im, x - 33, y - 12, 66, 24);
  });
  g.globalAlpha = 1; after?.();
}
const pics = new Map<string, HTMLImageElement>();
export const planCanvas = (t: Tactic, on = -1) => { const c = h('canvas', { width: VW, height: VH, 'aria-label': `${t.name} on the map` }); drawPlan(c.getContext('2d')!, t, on); return c; };

export function tacticsPage(x: Ctx): Kid {
  const { c } = x; if (!ARENA.has(map)) map = ARENAS[0].id;
  const a = ARENA.get(map)!, list = C.tacticsFor(c, map, side, eco), auto = C.isAuto(c, map, side, eco), inUse = C.tactic(c, map, side, eco), t = list.find((q) => q.id === open) ?? inUse, five = C.squad(c, C.mine(c)).slice(0, 5);
  open = t.id;
  const hist = past.get(t.id) ?? new History(); past.set(t.id, hist);
  const redraw = () => x.show(), done = () => { x.save(); x.show(); };
  /** A changed plan starts a new count, keeps its last practice result to compare with, and Auto trusts its old record half as much. */
  const moved = () => { const s = c.stats[t.id], f = c.form[t.id]; C.retry(c, t.id, t.id); if (s && s.before?.[0] !== s.n) { changed(s); if (f) { f.e /= 2; f.s /= 2; } } };
  /** Ready-made plans never change: the first edit makes your own copy and opens it. */
  const mine = (matters = true): Tactic => { if (t.own) { hist.mark(t); if (matters) moved(); return t; } const n: Tactic = { ...structuredClone(t), id: `own:${c.nextId++}`, name: `${t.name} (mine)`, own: true }; c.tactics.push(n); open = n.id; if (matters) C.retry(c, t.id, n.id); if (!auto && inUse.id === t.id) C.setPlan(c, map, side, n.id, eco); const k = new History(); k.mark(n); past.set(n.id, k); return n; };
  const record = (id: string) => { const f = c.form[id]; return f && h('i', {}, `Won ${f.w} of ${f.n} (${Math.round((100 * f.w) / f.n)}%)`); };
  const add = (n: Tactic) => { c.tactics.push(n); open = n.id; pick = null; done(); };
  const blank = () => add({ id: `own:${c.nextId++}`, name: `New ${eco ? 'eco ' : ''}${side === 'atk' ? 'attack' : 'defence'}`, map, side, site: 'A', tempo: eco ? 'fast' : 'normal', ...(eco && { eco }), nades: [], own: true, paths: side === 'atk' ? [[], [], [], [], []] : structuredClone(list.find((q) => !q.own)!.paths) });
  const swap = (n: Tactic | null) => { if (!n) return; moved(); c.tactics[c.tactics.findIndex((q) => q.id === t.id)] = n; pick = null; done(); };
  const remove = () => { if (!pick) return; const n = mine(); if (pick.kind === 'nade') n.nades.splice(pick.i, 1); else if (side === 'atk') n.paths[slot].splice(pick.i, 1); pick = null; done(); };

  const canvas = h('canvas', { width: VW, height: VH, tabindex: 0, 'aria-label': `${t.name} on ${a.name}` }) as HTMLCanvasElement, g = canvas.getContext('2d')!;
  let work: Tactic | null = null;
  const near = (q: Pt, l: { q: Pt; v: any }[]) => l.map((k) => ({ ...k, d: dist(k.q, q) })).filter((k) => k.d < 1).sort((m, n) => m.d - n.d)[0]?.v;
  const shift = (i: number) => ((i - 2) * 4) / PX;
  canvas.onpointerdown = (e) => {
    const q = cellAt(canvas, e), hitN = near(q, t.nades.map((n, i) => ({ q: n.at, v: i })));
    const hitP = near(q, t.paths[slot].map((k, i) => ({ q: { x: k.x + shift(slot), y: k.y + shift(slot) }, v: i }))), hitS = near(q, t.paths.flatMap((l, i) => (l.length ? [{ q: { x: l.at(-1)!.x + shift(i), y: l.at(-1)!.y + shift(i) }, v: i }] : [])));
    if (hitN !== undefined) { pick = { kind: 'nade', i: hitN }; slot = t.nades[hitN].slot; } else if (hitP !== undefined && tool === 'route') pick = { kind: 'point', i: hitP };
    else if (hitS !== undefined && hitS !== slot && tool === 'route') { slot = hitS; pick = null; return redraw(); }
    else {
      const p = snap(a, q);
      if (tool !== 'route') { const held = t.nades.filter((n) => n.slot === slot), { max, name } = NADE_INFO[tool]; if (held.length >= 4) return toast('Each player can carry four grenades.'); if (held.filter((n) => n.kind === tool).length >= max) return toast(`Each player can carry ${max === 1 ? 'one' : 'two'} of these: ${name.toLowerCase()}.`); const n = mine(); n.nades.push({ slot, kind: tool, at: p, when: 'go' }); pick = { kind: 'nade', i: n.nades.length - 1 }; }
      else if (side === 'def') { mine().paths[slot] = [p]; pick = { kind: 'point', i: 0 }; }
      else { if (t.paths[slot].length >= 8) return toast('A route can have eight points.'); const n = mine(); n.paths[slot].push(p); pick = { kind: 'point', i: n.paths[slot].length - 1 }; }
      return done();
    }
    canvas.setPointerCapture(e.pointerId); drawPlan(g, t, slot, pick);
  };
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId) || !pick) return;
    const q = cellAt(canvas, e); if (!work) { const from = pick.kind === 'nade' ? t.nades[pick.i].at : t.paths[slot][pick.i]; if (dist(q, from) < 0.7) return; work = mine(); }
    const p = snap(a, pick.kind === 'nade' ? q : { x: q.x - shift(slot), y: q.y - shift(slot) });
    if (pick.kind === 'nade') work.nades[pick.i].at = p; else { const o = work.paths[slot][pick.i]; work.paths[slot][pick.i] = o.w ? { ...p, w: o.w } : p; }
    drawPlan(g, work, slot, pick);
  };
  canvas.onpointerup = () => done();
  canvas.onkeydown = (e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); } };
  drawPlan(g, t, slot, pick);

  const top = head('Tactics', eco ? 'Used by itself whenever your team saves money: an eco or a half buy.' : a.about, h('div', { class: 'seg' }, (['edit', 'stats'] as const).map((v) => btn(v === 'edit' ? 'Edit' : 'Statistics', () => { view = v; testing = false; redraw(); }, { 'aria-pressed': v === view }))), h('span', { class: 'bar' }), choose(ARENAS.map((m) => [m.id, m.name]), map, (v) => { map = v; open = ''; pick = null; testing = false; redraw(); }, 'Map'), ...(['atk', 'def'] as const).map((s) => btn(s === 'atk' ? 'Attack' : 'Defence', () => { side = s; open = ''; pick = null; testing = false; redraw(); }, { 'aria-pressed': s === side })), h('span', { class: 'bar' }), ...[false, true].map((v) => btn(v ? 'Eco rounds' : 'Normal rounds', () => { eco = v; open = ''; pick = null; testing = false; redraw(); }, { 'aria-pressed': v === eco })));
  const plans = h('aside', { class: 'card plans' }, h('div', { class: 'row' }, btn('New', () => { view = 'edit'; blank(); }, { class: 'go' }), btn('Duplicate', () => { view = 'edit'; add({ ...structuredClone(t), id: `own:${c.nextId++}`, name: `${t.name} copy`.slice(0, 30), own: true }); })),
        btn([h('span', {}, 'Auto'), h('small', {}, auto ? 'On: picks a plan every round' : 'Off')], () => { C.setPlan(c, map, side, auto ? t.id : AUTO, eco); done(); }, { class: 'auto', 'aria-pressed': auto }),
        list.map((q) => btn([h('span', {}, q.name), h('small', {}, [!auto && q.id === inUse.id ? 'In use' : q.own ? 'Yours' : 'Ready-made', record(q.id)])], () => { open = q.id; pick = null; testing = false; redraw(); }, { 'aria-pressed': q.id === t.id })));
  if (view === 'stats') { const v = statsView(x, t, list, SLOT_COLORS, (g, after) => drawPlan(g, t, -1, null, after), (id) => { open = id; pick = null; redraw(); }); return h('div', { class: 'tstats' }, top, h('div', { class: 'tactic' }, plans, v.middle, h('aside', { class: 'card planside' }, v.side))); }

  const stage = h('div', { class: 'stage' }, canvas);
  if (testing) queueMicrotask(() => trial(stage, x, t));
  const nade = pick?.kind === 'nade' ? t.nades[pick.i] : undefined, point = pick?.kind === 'point' ? t.paths[slot][pick.i] : undefined;
  const carrier = (n: { slot: number; at: Pt }) => side === 'atk' ? [...t.paths[n.slot], snap(a, a.atk)].some((q) => dist(q, n.at) <= REACH) : t.paths[n.slot].some((q) => dist(q, n.at) <= REACH);
  return h('div', { class: 'tstats editing' }, top,
    h('div', { class: 'tactic' }, plans,
      h('div', { class: 'tmid' }, h('div', { class: 'row tools2' },
        btn(side === 'atk' ? 'Route' : 'Position', () => { tool = 'route'; redraw(); }, { 'aria-pressed': tool === 'route' }), NADES.map((k) => btn([h('img', { src: gunIcon(k), alt: '', class: 'ni' }), NADE_INFO[k].name], () => { tool = k; redraw(); }, { 'aria-pressed': tool === k })),
        h('span', { class: 'gap' }), btn('Undo', () => swap(hist.undo(t)), { disabled: !t.own || !hist.canUndo }), btn('Redo', () => swap(hist.redo(t)), { disabled: !t.own || !hist.canRedo }), btn(testing ? 'Stop test' : 'Test run', () => { testing = !testing; redraw(); }, { 'aria-pressed': testing })),
        h('div', { class: 'fallmap' }, stage), h('p', { class: 'soft hint' }, tool === 'route' ? (side === 'atk' ? 'Click to add points to the selected player\'s route. Drag a point to move it.' : 'Click where the selected player should hold.') : `Click where the selected player should throw a ${NADE_INFO[tool].name.toLowerCase()}.`)),
      h('aside', { class: 'card' },
        h('div', { class: 'row' }, btn(!auto && t.id === inUse.id ? 'In use' : auto ? 'Always use this' : 'Use this plan', () => { C.setPlan(c, map, side, t.id, eco); done(); }, { class: 'go', disabled: !auto && t.id === inUse.id }), t.own && btn('Delete', () => { if (!confirm(`Delete ${t.name}?`)) return; c.tactics = c.tactics.filter((q) => q !== t); C.forget(c, t.id); open = ''; pick = null; done(); })),
        h('label', { class: 'field' }, 'Name', h('input', { value: t.name, maxlength: 30, onchange: (e: any) => { const v = e.target.value.trim(); if (v) { mine(false).name = v; done(); } } })),
        h('div', { class: 'field' }, 'Used in', choose([['', 'Normal rounds'], ['eco', 'Eco rounds']], t.eco ? 'eco' : '', (v) => { const n = mine(); if (v) n.eco = true; else delete n.eco; eco = !!v; done(); }, 'Used in')),
        side === 'atk' && [h('div', { class: 'field' }, 'Target site', h('div', { class: 'row' }, (['A', 'B'] as const).map((s) => btn(s, () => { mine().site = s; done(); }, { 'aria-pressed': t.site === s })))), h('div', { class: 'field' }, 'Move in', choose([['fast', 'Straight away'], ['normal', 'After 24 seconds'], ['slow', 'After 42 seconds, walking quietly']], t.tempo, (v) => { mine().tempo = v as Tempo; done(); }, 'When to move in'))],
        h('div', { class: 'slots' }, five.map((p, i) => btn([`${i + 1}  ${p.nick}`, h('small', {}, i === 2 && side === 'atk' ? 'Bomb' : p.role)], () => { slot = i; pick = null; redraw(); }, { style: `border-left-color:${SLOT_COLORS[i]}`, 'aria-pressed': i === slot }))),
        nade && h('div', { class: 'sel' }, h('b', {}, `${NADE_INFO[nade.kind].name}, player ${nade.slot + 1}`), choose([['go', side === 'atk' ? 'When moving in' : 'When a push is heard'], ...[2, 5, 10, 15, 20, 30, 45].map((n): [string, string] => [String(n), `At ${n} seconds`])], String(nade.when), (v) => { const i = pick!.i; mine().nades[i].when = v === 'go' ? 'go' : +v; done(); }, 'When to throw'), !carrier(nade) && h('small', { class: 'warn' }, 'Out of range from this route.')),
        point && side === 'atk' && h('div', { class: 'sel' }, h('b', {}, `Point ${pick!.i + 1}`), choose([0, 2, 4, 6, 10, 15, 20].map((n) => [String(n), n ? `Wait ${n} seconds` : 'Do not wait']), String(point.w ?? 0), (v) => { const i = pick!.i, n = mine(), { w: _, ...q } = n.paths[slot][i]; n.paths[slot][i] = +v ? { ...q, w: +v } : q; done(); }, 'Wait at this point')),
        h('div', { class: 'row' }, (nade || (point && side === 'atk')) && btn('Remove selected', remove), side === 'atk' && t.paths[slot].length > 0 && btn('Clear route', () => { mine().paths[slot] = []; pick = null; done(); })))));
}

/** Plays the plan on the editor's own canvas against a practice side. */
function trial(stage: HTMLElement, x: Ctx, t: Tactic) {
  const c = h('canvas', { width: VW, height: VH, 'aria-label': 'Test run' }) as HTMLCanvasElement, g = c.getContext('2d')!, note = h('div', { class: 'call' }, `Testing ${t.name}`);
  stage.replaceChildren(c, note);
  let m = C.practice(x.c, t), s = new Scene(m), last = performance.now(), acc = 0; s.auto = false;
  const loop = (now: number) => {
    if (!c.isConnected) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt * 2;
    while (acc >= 0.1) { acc -= 0.1; if (m.phase === 'end' && m.t > m.endT - 0.2) { m = C.practice(x.c, t); s = new Scene(m); s.auto = false; } m.step(); }
    note.textContent = m.phase === 'end' ? m.message : `Testing ${t.name}`;
    s.draw(g, acc / 0.1, dt, 2); requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
