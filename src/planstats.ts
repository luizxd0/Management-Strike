// The statistics side of the Tactics screen: how a plan does, why rounds are lost, and how plans compare.
import * as C from './engine/career.ts';
import { FALLS, type PlanStats } from './engine/stats.ts';
import type { Tactic } from './engine/types.ts';
import { ARENA } from './engine/maps.ts';
import { PX } from './art.ts';
import { pixels } from './mapart.ts';
import { gap } from './parts.ts';
import { btn, h, shape, toast, type Ctx, type Kid } from './ui.ts';

export const ROUNDS = 200;
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
/** Points won above or below what is usual with the same money and players. */
const edge = (s: PlanStats) => Math.round((100 * (s.w - s.x)) / s.n);
let source: 'match' | 'practice' = 'match', running = '', note = '';

export function statsView(x: Ctx, t: Tactic, list: Tactic[], colors: string[], draw: (g: CanvasRenderingContext2D, after: () => void) => void, open: (id: string) => void): { middle: Kid; side: Kid } {
  const { c } = x, five = C.squad(c, C.mine(c)).slice(0, 5), from = source === 'match' ? c.stats : c.trials, s: PlanStats | undefined = from[t.id], atk = t.side === 'atk';
  const run = async (plans: Tactic[]) => {
    if (running) return; const id = (running = String(Math.random())), said = () => document.querySelector('.progress'); source = 'practice'; note = 'Starting.'; x.show();
    for (const [i, q] of plans.entries()) {
      const g = C.rehearse(c, q, ROUNDS); let r = g.next(), n = 0;
      while (!r.done) {
        for (let k = 0; k < 4 && !r.done; k++) { r = g.next(); n++; }
        note = `${plans.length > 1 ? `${q.name}, plan ${i + 1} of ${plans.length}: ` : ''}round ${Math.min(n, ROUNDS)} of ${ROUNDS}`; const el = said(); if (el) el.textContent = note;
        await new Promise((ok) => setTimeout(ok, 0));
        // Leaving the screen, or pressing Stop, ends the run and keeps the old result.
        if (running !== id || !said()) { if (running === id) running = ''; return; }
      }
      x.save();
    }
    running = ''; x.show();
  };
  const canRun = t.paths.some((l) => l.length);

  const a = ARENA.get(t.map)!, canvas = h('canvas', { width: pixels(a).w, height: pixels(a).h, 'aria-label': `Where your players fell using ${t.name}` }) as HTMLCanvasElement, g = canvas.getContext('2d')!;
  draw(g, () => { g.lineCap = 'round'; for (const [i, fx, fy] of s?.falls ?? []) for (const [w, col] of [[7, '#0b0c13'], [3.4, colors[i]]] as const) { const px = fx * PX, py = fy * PX; g.lineWidth = w; g.strokeStyle = col; g.beginPath(); g.moveTo(px - 6, py - 6); g.lineTo(px + 6, py + 6); g.moveTo(px + 6, py - 6); g.lineTo(px - 6, py + 6); g.stroke(); } });

  const rows = list.map((q) => [q, from[q.id] as PlanStats | undefined] as const).sort(([, a], [, b]) => (b?.n ? edge(b) : -999) - (a?.n ? edge(a) : -999));
  const cell = (v: Kid) => h('td', { class: 'n' }, v), middle = h('div', { class: 'tmid' },
    h('div', { class: 'row tools2' }, h('div', { class: 'seg' }, (['match', 'practice'] as const).map((k) => btn(k === 'match' ? 'Your matches' : 'Practice', () => { source = k; x.show(); }, { 'aria-pressed': source === k }))), h('span', { class: 'gap' }),
      running ? [h('span', { class: 'progress soft', role: 'status' }, note), btn('Stop', () => { running = ''; x.show(); })] : [btn(`Practise ${ROUNDS} rounds`, () => { if (!canRun) return toast('Draw the plan first.'); run([t]); }, { class: 'go', title: 'Plays this plan against a team just like yours' }), btn('Practise every plan', () => run(list.filter((q) => q.paths.some((l) => l.length))), { title: 'Compares all the plans in this list' }),
        btn('Reset all statistics', () => { if (!confirm('Reset the statistics of every plan, on all maps? Match and practice numbers go back to zero, and Auto starts learning again. Your plans stay.')) return; C.forgetAll(c); x.save(); x.show(); toast('All plan statistics are back to zero.'); }, { disabled: ![c.form, c.stats, c.trials].some((l) => Object.keys(l).length), title: 'Every plan, on all maps' })]),
    h('div', { class: 'fallmap' }, h('div', { class: 'stage', style: shape(a) }, canvas)),
    h('p', { class: 'soft hint' }, s?.falls.length ? `Crosses show where your players fell, in each player's colour${s.falls.length >= FALLS ? `: the latest ${FALLS}` : ''}.` : 'Once this plan has been played, crosses show where your players fall.'),
    h('div', { class: 'card compare' }, h('table', { class: 'pick' }, h('thead', {}, h('tr', {}, h('th', {}, 'Plan'), ...['Rounds', 'Won', 'Against expected', 'First kill', atk ? 'Planted' : 'They planted', atk ? 'Held after plant' : 'Retaken'].map((v) => h('th', { class: 'n' }, v)))),
      h('tbody', {}, rows.map(([q, r]) => h('tr', { class: q.id === t.id ? 'picked' : '', onclick: () => open(q.id) }, h('td', {}, h('button', { type: 'button', class: 'nick', 'aria-pressed': q.id === t.id }, q.name)), cell(r?.n ?? 0), r?.n ? [cell(`${pct(r.w, r.n)}%`), cell(gap(edge(r))), cell(`${pct(r.first, r.n)}%`), cell(`${pct(r.planted, r.n)}%`), cell(r.planted ? `${pct(r.held, r.planted)}%` : '-')] : Array.from({ length: 5 }, () => cell(h('span', { class: 'soft' }, '-')))))))));

  const older = source === 'match' ? (c.form[t.id]?.n ?? 0) - (s?.n ?? 0) : 0;
  const was = s?.before;
  if (!s?.n) return { middle, side: [h('h2', {}, t.name), h('p', { class: 'soft' }, source === 'match' ? `No details yet. They are kept for every match round this plan is used in${older > 0 ? `, starting now. Before that it won ${c.form[t.id].w} of ${c.form[t.id].n} rounds` : ''}. Practise it to get numbers right away.` : was ? `You changed this plan. The version before it won ${pct(was[1], was[0])}% of ${was[0]} practice rounds. Practise again to compare.` : 'Not practised yet. A practice run plays this plan against a team just like yours, with a different answer every round.')] };

  const line = (label: string, a: number, b: number, title: string) => h('div', { class: 'skill rate', title }, h('span', {}, label), h('div', { class: 'track', style: '--h:210' }, h('i', { style: `width:${pct(a, b)}%` })), h('b', {}, b ? `${pct(a, b)}%` : '-'));
  const lost = s.n - s.w, firsts = s.f.reduce((a, b) => a + b, 0), since = s.before && s.before[0] < s.n ? [s.n - s.before[0], s.w - s.before[1]] : null, d = edge(s);
  const side = [h('h2', {}, t.name),
    h('div', { class: 'winrate' }, h('b', {}, `${pct(s.w, s.n)}%`), h('div', {}, h('div', {}, `won, ${s.w} of ${s.n} rounds`), h('small', { title: 'The usual result with the same money and players' }, 'Expected: ', `${pct(s.x, s.n)}% `, gap(d)))),
    h('small', {}, `With ${s.n} round${s.n === 1 ? '' : 's'}, luck alone can shift this by ${Math.min(50, Math.round(98 / Math.sqrt(s.n)))} points.`, older > 0 && ` ${older} earlier rounds have no details.`),
    source === 'practice' && was && h('div', { class: 'scout' }, h('b', {}, 'Since your change: ', gap(pct(s.w, s.n) - pct(was[1], was[0]))), h('br'), `The version before it won ${pct(was[1], was[0])}% of ${was[0]}. ${Math.abs(s.w / s.n - was[1] / was[0]) * 100 < 98 * Math.sqrt(1 / s.n + 1 / was[0]) ? 'That is close enough to be luck.' : 'That is more than luck.'}`),
    source === 'match' && s.before && h('div', { class: 'scout' }, since ? [h('b', {}, `Since your last change: ${pct(since[1], since[0])}%`), h('br'), `Won ${since[1]} of ${since[0]}. Before it: ${pct(s.before[1], s.before[0])}% of ${s.before[0]}.`] : 'You changed this plan after these rounds. The new version has not been played yet.'),
    h('div', { class: 'skills' }, line('First kill', s.first, s.n, 'Rounds in which your team got the first kill'), line(atk ? 'Bomb planted' : 'They planted', s.planted, s.n, 'Rounds with the bomb planted'), line(atk ? 'Held after plant' : 'Retaken', s.held, s.planted, atk ? 'Rounds won once the bomb was down' : 'Rounds still won after they planted')),
    lost > 0 && h('div', {}, h('h3', {}, 'How rounds were lost'), h('dl', { class: 'facts' }, Object.entries(s.lost).sort((a, b) => b[1] - a[1]).map(([k, n]) => h('div', {}, h('dt', {}, k), h('dd', {}, `${pct(n, lost)}%`))))),
    h('table', { class: 'slim' }, h('tr', {}, h('th', {}, 'Player'), h('th', { class: 'n', title: 'Kills per round' }, 'Kills'), h('th', { class: 'n', title: 'Deaths per round' }, 'Deaths'), h('th', { class: 'n', title: 'Share of rounds in which they were the first of your team to fall' }, 'Falls first')), five.map((p, i) => h('tr', {}, h('td', {}, h('i', { class: 'dot', style: `background:${colors[i]}` }), `${i + 1} ${p.nick}`), cell((s.k[i] / s.n).toFixed(2)), cell((s.d[i] / s.n).toFixed(2)), cell(`${pct(s.f[i], firsts)}%`)))),
    h('div', {}, h('h3', {}, 'What stands out'), h('ul', { class: 'tips' }, advice(s, t, five.map((p) => p.nick)).map((v) => h('li', {}, v)))),
    btn('Start counting again', () => { if (!confirm(`Clear the ${source === 'match' ? 'match' : 'practice'} statistics of ${t.name}?${source === 'match' ? ' Auto forgets this plan too.' : ''}`)) return; if (source === 'match') { delete c.stats[t.id]; delete c.form[t.id]; } else delete c.trials[t.id]; x.save(); x.show(); }, { class: 'wideb' })];
  return { middle, side };
}

/** Plain readings of the numbers. No remedies: in tests, the same change helped one plan and hurt the next. The limits come from 200 practice rounds of every ready-made plan. */
export function advice(s: PlanStats, t: Tactic, names: string[]): string[] {
  if (s.n < 20) return [`Too few rounds to say. Play it ${20 - s.n} more times, or practise it.`];
  const out: string[] = [], atk = t.side === 'atk', firsts = s.f.reduce((a, b) => a + b, 0), i = s.f.indexOf(Math.max(...s.f)), share = pct(s.f[i], firsts), plant = pct(s.planted, s.n), after = pct(s.held, s.planted), late = pct(s.lost['Time ran out'] ?? 0, s.n);
  if (late >= 10) out.push(`Time runs out in ${late}% of rounds. Move in sooner or shorten the routes.`);
  if (atk && plant < 45) out.push(`The bomb goes down in only ${plant}% of rounds. Most rounds end on the way in.`);
  if (atk && plant >= 60 && after < 50 && !t.eco) out.push(`You reach the site but win only ${after}% once the bomb is down.`);
  if (!atk && plant >= 80) out.push(`They plant in ${plant}% of rounds.`);
  if (!atk && s.planted >= 12 && after < 35 && !t.eco) out.push(`You retake the site only ${after}% of the time.`);
  if (firsts >= 12 && share >= 50) out.push(`Player ${i + 1}, ${names[i]}, is the first to fall in ${share}% of rounds. The crosses in their colour show where.`);
  const d = edge(s), noise = 98 / Math.sqrt(s.n);
  if (d > noise) out.push(`It wins ${d} points more than expected. Keep it.`); else if (d < -noise) out.push(`It wins ${-d} points less than expected. Change it, or use another one.`);
  if (out.length) return [...out.slice(0, 4), 'Change one thing at a time, then practise again. The result is compared with the version before.'];
  return ['Nothing unusual. It does about as well as expected.'];
}
