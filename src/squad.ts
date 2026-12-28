// The squad screen: five cards that play, a bench, and everything about one player at the side.
import { tr } from './i18n.ts';
import { tierOf } from './engine/club.ts';
import { pool } from './engine/maps.ts';
import * as C from './engine/career.ts';
import { priceRange, type Club } from './engine/club.ts';
import { club, deal, take } from './club.ts';
import { emblem, signed } from './rivals.ts';
import { ROLES, STATS, STAT_INFO, overall, type Player, type Role, type Stat } from './engine/types.ts';
import { countryName } from './flags.ts';
import { me as account } from './account.ts';
import { face, flag, grade, skill } from './parts.ts';
import { btn, choose, h, money, toast, type Ctx, type Kid } from './ui.ts';

const SHORT: Record<Stat, string> = { aim: tr('Aim'), reflex: tr('Ref'), strategy: tr('Strat'), teamplay: tr('Team'), nerve: tr('Nerve'), utility: tr('Util') };
let sel = -1;
/** The player waiting for someone to trade places with, or -1. */
let moving = -1;
export function squadPage(ctx: Ctx): Kid {
  const { c } = ctx, me = C.mine(c), team = C.squad(c, me), place = (id: number) => me.ids.indexOf(id), plays = (id: number) => place(id) < 5;
  if (place(sel) < 0) sel = me.ids[0];
  if (place(moving) < 0) moving = -1;
  const act = (fn: () => unknown, bad = tr('That is not possible right now.')) => { if (fn() === false) toast(bad); ctx.save(); ctx.show(); };
  const trade = (a: number, b: number) => { moving = -1; act(() => C.swap(c, a, b)); };
  /** With one player on the bench there is nothing to ask. */
  const start = (id: number) => { const others = me.ids.filter((x) => plays(x) !== plays(id)); if (others.length === 1) return trade(id, others[0]); moving = id; sel = id; ctx.show(); };

  /** What the server says about a player: their price, when they are for sale. */
  const priced = (id: number) => club.now.players.find((x) => x.id === id)?.price;
  const ask = async (path: string, body: object, done: string) => { try { take(c, await deal<Club>(c, path, body)); ctx.save(); toast(done); } catch (e) { toast((e as Error).message); } ctx.show(); };
  const card = (p: Player, i: number) => {
    const bench = i > 4, wanted = moving >= 0 && moving !== p.id && plays(moving) === bench, el: HTMLElement = h('div', { class: ['pcard', bench && 'sub', p.id === sel && 'picked', wanted && 'wanted', p.id === moving && 'moving'].filter(Boolean).join(' '), 'data-id': p.id },
      h('div', { class: 'top' }, h('span', { class: 'num', title: bench ? tr('On the bench') : tr`Number ${i + 1} in your tactics` }, bench ? tr('Bench') : i + 1), face(p, me.color, bench ? 40 : 52), h('div', { class: 'ovr', title: tr('Overall') }, Math.round(overall(p)))),
      h('button', { type: 'button', class: 'nick', 'aria-pressed': p.id === sel, onclick: () => { if (wanted) trade(moving, p.id); else { sel = p.id; ctx.show(); } } }, flag(p.country), p.nick),
      h('small', {}, tr(p.role), i === 2 && tr(', has the bomb'), priced(p.id) && h('b', { class: 'sale' }, tr(' For sale'))),
      h('div', { class: 'mini' }, STATS.map((s) => h('span', { title: tr(STAT_INFO[s][0]) }, SHORT[s], grade(p.stats[s])))),
      h('div', { class: 'do train', title: tr('Practised after each match against a manager') }, choose(STATS.map((s) => [s, tr`Trains ${tr(STAT_INFO[s][0]).toLowerCase()}`]), p.focus, (v) => act(() => { p.focus = v as Stat; }), tr`Training for ${p.nick}`)),
      p.id === moving ? btn(tr('Cancel'), () => { moving = -1; ctx.show(); }, { class: 'do' }) : wanted ? btn(bench ? tr('Bring in') : tr('Replace'), () => trade(moving, p.id), { class: 'do go' })
        : btn(bench ? tr('Put in the five') : tr('Bench'), () => start(p.id), { class: 'do', disabled: me.ids.length <= 5, title: me.ids.length <= 5 ? tr('Sign a sixth player first') : undefined, 'aria-label': `${bench ? tr('Put in the five') : tr('Bench')}: ${p.nick}` }));
    el.addEventListener('pointerdown', (e) => { if (e.button === 0 && e.pointerType !== 'touch' && !(e.target as Element).closest('.do')) drag(e, el, p.id, trade); });
    return el;
  };

  const p = c.players[sel], at = place(sel), home = C.nation(c, me), price = priced(sel), k = club.now, [low, high] = priceRange(C.value(p)), few = me.ids.length <= C.SQUAD_MIN;
  const fact = (k: string, v: Kid) => h('div', {}, h('dt', {}, k), h('dd', {}, v)), row = (label: string, el: any) => h('label', { class: 'field' }, label, el);
  const empty = Array.from({ length: Math.max(0, C.SQUAD_MAX - team.length) }, () => h('button', { type: 'button', class: 'pcard free', onclick: () => ctx.show('Market') }, h('b', {}, '+'), tr('Find a player')));
  const fig = (k: string, v: Kid, more: Kid = null) => h('div', {}, h('dt', {}, k), h('dd', {}, v), more && h('small', {}, more)), sum = (f: (x: Player) => number) => team.reduce((n, x) => n + f(x), 0);
  const played = k.matches.slice(0, 5).reverse();
  const cost = h('input', { type: 'number', min: low, max: high, step: 1, value: Math.min(high, Math.max(low, C.value(p))), 'aria-label': tr`Price for ${p.nick}` }) as HTMLInputElement;
  const where = home ? countryName(home) : tr('International');
  return [h('section', { class: 'card about' }, h('div', { class: 'who' }, emblem(me, 60), h('div', {}, h('h1', {}, me.name, h('span', { class: 'pill' }, me.tag)), h('span', { class: 'tm', title: tr('Three starters from one country make it a national team') }, flag(home), where), h('small', {}, tr('Manager: '), h('b', {}, account?.name)))),
      h('dl', { class: 'figs' }, fig(tr('In the bank'), money(k.money), tr`Wages ${money(C.wages(c, me))}`), fig(tr('Squad value'), money(sum(C.value)), tr`${team.length} players`), fig(tr('Strength'), C.strength(c, me).toFixed(0), tr('Starting five')), fig(tr('Rating'), k.rating, tr(C.TIERS[tierOf(k.rating)])),
        fig(tr('Matches'), `${k.won}-${k.lost}`, tr`Rounds ${signed(k.diff)}`), fig(tr('Last matches'), played.length ? h('span', { class: 'form' }, played.map((x) => { const won = x.score[0] > x.score[1]; return h('i', { class: won ? 'w' : 'l', title: tr`${x.score[0]}-${x.score[1]} against ${x.foe.name}` }, won ? tr('W') : tr('L')); })) : tr('None'), tr('Against managers')), fig(tr('Practice'), c.rating ?? 1000, tr(C.TIERS[me.div])))),
    h('div', { class: 'people' }, h('div', {},
      h('div', { class: 'rowhead' }, h('h2', {}, tr('Starting five')), h('span', { class: moving >= 0 ? 'ask' : 'soft', role: 'status' }, moving >= 0 ? (plays(moving) ? tr`Who comes in for ${c.players[moving].nick}?` : tr`Who makes way for ${c.players[moving].nick}?`) : tr('Drag a card onto another to swap them.')), btn(tr('Pick best five'), () => act(() => { moving = -1; if (!C.bestFive(c)) toast(tr('Your best five already play.')); }))),
      h('div', { class: 'deck' }, team.slice(0, 5).map(card)),
      h('div', { class: 'rowhead' }, h('h2', {}, tr('Bench')), h('span', { class: 'soft' }, tr`${team.length} of ${C.SQUAD_MAX} places used`)),
      h('div', { class: 'deck subs' }, team.slice(5).map((x, i) => card(x, i + 5)), empty),
      h('div', { class: 'practice' }, h('h2', { title: tr('Knowing a map helps your team rotate and retake') }, tr('Map practice')), pool().map((a) => btn([a.name, h('small', {}, Math.round(me.maps[a.id]))], () => act(() => { c.practice = a.id; }), { 'aria-pressed': c.practice === a.id })))),
      h('aside', { class: 'card detail', 'aria-label': tr`About ${p.nick}` },
        h('div', { class: 'id' }, face(p, me.color, 64), h('div', {}, h('h2', {}, p.nick), h('div', {}, p.name), h('small', { class: 'tm' }, flag(p.country), countryName(p.country))), h('div', { class: 'big' }, Math.round(overall(p)), h('small', {}, tr`can reach ${p.potential}`))),
        h('div', { class: 'skills' }, STATS.map((s) => skill(s, p.stats[s]))),
        h('div', { class: 'pair' }, row(tr('Place'), choose(me.ids.map((id, i): [string, string] => [String(i), `${i < 5 ? tr`Number ${i + 1}` : tr`Bench ${i - 4}`}${id === sel ? '' : `, ${c.players[id].nick}`}`]), String(at), (v) => trade(sel, me.ids[+v]), tr`Place for ${p.nick}`)),
        row(tr('Role'), choose(ROLES.map((r) => [r, tr(r)]), p.role, (v) => act(() => { p.role = v as Role; }), tr`Role for ${p.nick}`))),
        h('dl', { class: 'facts' }, fact(tr('Value'), money(C.value(p))), fact(tr('Wage'), money(C.wage(p))), fact(tr('Matches'), p.matches), fact('K / D', `${p.kills} / ${p.deaths}`)),
        price ? h('div', { class: 'row' }, h('span', {}, tr('For sale at '), h('b', {}, money(price))), btn(tr('Take off sale'), () => void ask('market/offer', { id: sel, price: null }, tr`${p.nick} is no longer for sale.`)))
          : h('form', { class: 'row sell', onsubmit: (e: Event) => { e.preventDefault(); void ask('market/offer', { id: sel, price: Math.round(+cost.value) }, tr`${p.nick} is up for sale.`); } }, cost, h('button', { type: 'submit', disabled: few, title: few ? tr('You need a sixth player before you can sell one') : tr`Between ${money(low)} and ${money(high)}` }, tr('Put up for sale'))),
        btn(tr('Release'), () => { if (confirm(tr`Release ${p.nick} for nothing? They leave the game.`)) void ask('club/release', { id: sel }, tr`${p.nick} has left.`); }, { class: 'wideb', disabled: few, title: few ? tr('You need at least five players') : undefined })))];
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
