// The squad screen: five cards that play, a bench, and everything about one player at the side.
import { ARENAS } from './engine/maps.ts';
import * as C from './engine/career.ts';
import { ROLES, STATS, STAT_INFO, overall, type Player, type Role, type Stat } from './engine/types.ts';
import { countryName } from './flags.ts';
import { face, flag, grade, skill } from './parts.ts';
import { btn, choose, h, head, money, toast, type Ctx, type Kid } from './ui.ts';

let sel = -1;
/** The player waiting for someone to trade places with, or -1. */
let moving = -1;
export function squadPage(ctx: Ctx): Kid {
  const { c } = ctx, me = C.mine(c), team = C.squad(c, me), place = (id: number) => me.ids.indexOf(id), plays = (id: number) => place(id) < 5;
  if (place(sel) < 0) sel = me.ids[0];
  if (place(moving) < 0) moving = -1;
  const act = (fn: () => unknown, bad = 'That is not possible right now.') => { if (fn() === false) toast(bad); ctx.save(); ctx.show(); };
  const trade = (a: number, b: number) => { moving = -1; act(() => C.swap(c, a, b)); };
  /** With one player on the bench there is nothing to ask. */
  const start = (id: number) => { const others = me.ids.filter((x) => plays(x) !== plays(id)); if (others.length === 1) return trade(id, others[0]); moving = id; sel = id; ctx.show(); };

  const card = (p: Player, i: number) => {
    const bench = i > 4, wanted = moving >= 0 && moving !== p.id && plays(moving) === bench, el: HTMLElement = h('div', { class: ['pcard', bench && 'sub', p.id === sel && 'picked', wanted && 'wanted', p.id === moving && 'moving'].filter(Boolean).join(' '), 'data-id': p.id },
      h('div', { class: 'top' }, h('span', { class: 'num', title: bench ? 'On the bench' : `Number ${i + 1} in your tactics` }, bench ? 'Bench' : i + 1), face(p, me.color, 58), h('div', { class: 'ovr', title: 'Overall' }, Math.round(overall(p)))),
      h('button', { type: 'button', class: 'nick', 'aria-pressed': p.id === sel, onclick: () => { if (wanted) trade(moving, p.id); else { sel = p.id; ctx.show(); } } }, flag(p.country), p.nick),
      h('small', {}, i === 2 ? `${p.role}, has the bomb` : p.role, c.listed.includes(p.id) && h('b', { class: 'sale' }, ' For sale')),
      h('div', { class: 'mini' }, STATS.map((s) => h('span', { title: STAT_INFO[s][0] }, STAT_INFO[s][0].replace(' play', ''), grade(p.stats[s])))),
      h('div', { class: 'energy', title: 'Tired players perform worse' }, h('span', {}, 'Energy'), h('div', {}, h('i', { style: `width:${p.energy}%;background:${p.energy < 45 ? '#ff6a48' : p.energy < 70 ? '#f0b83f' : '#6fd46a'}` })), h('span', {}, Math.round(p.energy))),
      p.id === moving ? btn('Cancel', () => { moving = -1; ctx.show(); }, { class: 'do' }) : wanted ? btn(bench ? 'Bring in' : 'Replace', () => trade(moving, p.id), { class: 'do go' })
        : btn(bench ? 'Put in the five' : 'Bench', () => start(p.id), { class: 'do', disabled: me.ids.length <= 5, title: me.ids.length <= 5 ? 'Sign a sixth player first' : undefined, 'aria-label': `${bench ? 'Put in the five' : 'Bench'}: ${p.nick}` }));
    el.addEventListener('pointerdown', (e) => { if (e.button === 0 && e.pointerType !== 'touch' && !(e.target as Element).closest('.do')) drag(e, el, p.id, trade); });
    return el;
  };

  const p = c.players[sel], at = place(sel), offers = c.offers.filter((o) => o.player === sel), home = C.nation(c, me), listed = c.listed.includes(sel);
  const fact = (k: string, v: Kid) => h('div', {}, h('dt', {}, k), h('dd', {}, v)), row = (label: string, el: any) => h('label', { class: 'field' }, label, el);
  const empty = Array.from({ length: Math.max(0, C.SQUAD_MAX - team.length) }, () => h('button', { type: 'button', class: 'pcard free', onclick: () => ctx.show('Market') }, h('b', {}, '+'), 'Find a player'));
  return [head('Squad', h('span', { class: 'tm' }, flag(home), home ? `${countryName(home)}: ${team.slice(0, 5).filter((x) => x.country === home).length} of your five are from there.` : `International team. Three starters from one country would make it a national team.`),
      btn('Pick best five', () => act(() => { moving = -1; if (!C.bestFive(c)) toast('Your best five already play.'); }), { title: 'Counts skill and energy' })),
    h('div', { class: 'people' }, h('div', {},
      h('div', { class: 'rowhead' }, h('h2', {}, 'Starting five'), h('span', { class: moving >= 0 ? 'ask' : 'soft', role: 'status' }, moving >= 0 ? (plays(moving) ? `Who comes in for ${c.players[moving].nick}?` : `Who makes way for ${c.players[moving].nick}?`) : 'Drag a card onto another to swap them, or use the buttons. The number is the one in your tactics.')),
      h('div', { class: 'deck' }, team.slice(0, 5).map(card)),
      h('div', { class: 'rowhead' }, h('h2', {}, 'Bench'), h('span', { class: 'soft' }, `${team.length} of ${C.SQUAD_MAX} places used`)),
      h('div', { class: 'deck' }, team.slice(5).map((x, i) => card(x, i + 5)), empty),
      h('div', { class: 'two', style: 'margin-top:18px' },
        h('section', { class: 'card' }, h('h2', {}, 'Training'), h('p', { class: 'soft' }, 'Hard sessions teach more but leave players tired.'), h('br'), h('div', { class: 'row' }, (['light', 'normal', 'hard'] as const).map((k) => btn(k[0].toUpperCase() + k.slice(1), () => act(() => { c.intensity = k; }), { 'aria-pressed': c.intensity === k })))),
        h('section', { class: 'card' }, h('h2', {}, 'Map practice'), h('p', { class: 'soft' }, 'Knowing a map helps your team rotate and retake.'), h('br'), h('div', { class: 'row' }, ARENAS.map((a) => btn(`${a.name} ${Math.round(me.maps[a.id])}`, () => act(() => { c.practice = a.id; }), { 'aria-pressed': c.practice === a.id })))))),
      h('aside', { class: 'card detail', 'aria-label': `About ${p.nick}` },
        h('div', { class: 'id' }, face(p, me.color, 84), h('div', {}, h('h2', {}, p.nick), h('div', {}, p.name), h('small', { class: 'tm' }, flag(p.country), `${countryName(p.country)}, age ${p.age}`)), h('div', { class: 'big' }, Math.round(overall(p)), h('small', {}, `can reach ${p.potential}`))),
        h('div', { class: 'skills' }, STATS.map((s) => skill(s, p.stats[s]))),
        row('Place', choose(me.ids.map((id, i): [string, string] => [String(i), `${i < 5 ? `Number ${i + 1}` : `Bench ${i - 4}`}${id === sel ? '' : `, swap with ${c.players[id].nick}`}`]), String(at), (v) => trade(sel, me.ids[+v]), `Place for ${p.nick}`)),
        h('div', { class: 'pair' }, row('Role', choose(ROLES.map((r) => [r, r]), p.role, (v) => act(() => { p.role = v as Role; }), `Role for ${p.nick}`)), row('Training', choose(STATS.map((s) => [s, STAT_INFO[s][0]]), p.focus, (v) => act(() => { p.focus = v as Stat; }), `Training for ${p.nick}`))),
        h('dl', { class: 'facts' }, fact('Value', money(C.value(p))), fact('Wage per match day', money(C.wage(p))), fact('Matches', p.matches), fact('Kills / deaths', `${p.kills} / ${p.deaths}`)),
        offers.length > 0 && btn(`${offers.length === 1 ? '1 offer' : `${offers.length} offers`} waiting in the Market`, () => ctx.show('Market'), { class: 'go wideb' }),
        h('div', { class: 'row' }, btn(listed ? 'Take off sale' : 'Put up for sale', () => act(() => { c.listed = listed ? c.listed.filter((x) => x !== sel) : [...c.listed, sel]; }), { title: 'Other teams may make offers after each match day' }),
          btn('Release', () => { if (confirm(`Release ${p.nick} for nothing?`)) act(() => C.release(c, sel)); }, { disabled: me.ids.length <= C.SQUAD_MIN, title: me.ids.length <= C.SQUAD_MIN ? 'You need at least five players' : undefined }))))];
}

/** Drag one card onto another. A short movement is still a click. */
function drag(e: PointerEvent, el: HTMLElement, id: number, drop: (a: number, b: number) => void) {
  const box = el.getBoundingClientRect(), dx = e.clientX - box.left, dy = e.clientY - box.top; let ghost: HTMLElement | null = null, over: HTMLElement | null = null;
  const move = (q: PointerEvent) => {
    if (!ghost) { if (Math.hypot(q.clientX - e.clientX, q.clientY - e.clientY) < 6) return; ghost = el.cloneNode(true) as HTMLElement; ghost.classList.add('ghost'); ghost.style.width = `${box.width}px`; document.body.append(ghost); el.classList.add('lifted'); }
    ghost.style.transform = `translate(${q.clientX - dx}px, ${q.clientY - dy}px) rotate(2deg)`;
    const t = document.elementFromPoint(q.clientX, q.clientY)?.closest<HTMLElement>('.pcard[data-id]') ?? null, next = t === el ? null : t;
    if (next !== over) { over?.classList.remove('over'); next?.classList.add('over'); over = next; }
  };
  const end = (ok: boolean) => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', stop); removeEventListener('keydown', key);
    if (!ghost) return; ghost.remove(); el.classList.remove('lifted'); over?.classList.remove('over');
    // The click that follows a drag must not also select the card.
    const eat = (x: Event) => { x.stopPropagation(); x.preventDefault(); }; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 0);
    if (ok && over) drop(id, +over.dataset.id!);
  };
  const up = () => end(true), stop = () => end(false), key = (k: KeyboardEvent) => { if (k.key === 'Escape') end(false); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', stop); addEventListener('keydown', key);
}
