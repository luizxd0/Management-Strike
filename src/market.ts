// The transfer market between managers: who is for sale, how they compare with your players, and your own newcomers.
import * as C from './engine/career.ts';
import type { Club, Listing } from './engine/club.ts';
import { ROLES, STATS, STAT_INFO, overall, type Player, type Role, type Stat } from './engine/types.ts';
import { club, deal, take } from './club.ts';
import { countryName } from './flags.ts';
import { ask } from './net.ts';
import { face, flag, gap, grade, skill } from './parts.ts';
import { emblem } from './rivals.ts';
import { btn, choose, h, head, money, toast, type Ctx, type Kid } from './ui.ts';

let list: Listing[] | null = null, trouble = '', role = '', sort = 'overall', sel = -1, versus = -1, waiting = false;
const isStat = (k: string): k is Stat => (STATS as readonly string[]).includes(k);
/** Opening the page looks again at who is for sale. */
export const marketAgain = () => { list = null; trouble = ''; };
export function marketPage(x: Ctx): Kid {
  const { c } = x, k = club.now, me = C.mine(c), team = C.squad(c, me), full = team.length >= C.SQUAD_MAX;
  if (!list && !trouble) void ask<Listing[]>('market').then((l) => { list = l; }, (e: Error) => { trouble = e.message; }).then(() => { if (document.querySelector('.market')) x.show(); });
  /** Who a newcomer would compete with: your starter in that role, or else your weakest starter. */
  const rival = (p: Player) => { const five = team.slice(0, 5); return five.find((q) => q.role === p.role) ?? five.reduce((a, b) => (overall(b) < overall(a) ? b : a)); };
  const by: Record<string, (l: Listing) => number> = { overall: (l) => overall(l.player), potential: (l) => l.player.potential, price: (l) => -l.player.price!, gain: (l) => overall(l.player) - overall(rival(l.player)) }, key = (l: Listing) => (isStat(sort) ? l.player.stats[sort] : by[sort](l));
  const shown = (list ?? []).filter((l) => !role || l.player.role === role).sort((a, b) => key(b) - key(a)), at = shown.find((l) => l.player.id === sel) ?? shown[0];
  const go = async (path: string, body: object, done: string) => { if (waiting) return; waiting = true; try { take(c, await deal<Club>(c, path, body)); x.save(); toast(done); } catch (e) { toast((e as Error).message); } finally { waiting = false; marketAgain(); x.show(); } };
  const n = (v: Kid, cls = '') => h('td', { class: `n ${cls}` }, v), nth = (t: string) => h('th', { class: 'n' }, t), fact = (a: string, b: Kid) => h('div', {}, h('dt', {}, a), h('dd', {}, b)), fig = (a: string, b: string) => h('div', {}, h('dt', {}, a), h('dd', {}, b));
  const table = () => h('table', { class: 'pick' }, h('thead', {}, h('tr', {}, h('th', {}, 'Player'), h('th', {}, 'Role'), nth('Overall'), nth('Can reach'), isStat(sort) && nth(STAT_INFO[sort][0]), nth('Against yours'), h('th', {}, 'Squad'), nth('Price'))),
    h('tbody', {}, shown.map((l) => { const p = l.player; return h('tr', { class: l === at ? 'picked' : '', onclick: () => { sel = p.id; versus = -1; x.show(); } }, h('td', {}, h('span', { class: 'tm' }, face(p, l.club.color, 34), h('button', { type: 'button', class: 'nick', 'aria-pressed': l === at }, flag(p.country), p.nick))), h('td', {}, p.role), n(grade(overall(p))), n(p.potential), isStat(sort) && n(grade(p.stats[sort])), n(gap(Math.round(overall(p)) - Math.round(overall(rival(p))))), h('td', {}, h('span', { class: 'tm' }, emblem(l.club, 22), l.club.name)), n(money(p.price!), p.price! > k.money ? 'short' : '')); })));
  const side = () => {
    const { player: p, club: of } = at!, mine = team.find((q) => q.id === versus) ?? rival(p), price = p.price!, no = full ? 'Your squad is full. Sell or release someone first.' : price > k.money ? `You are ${money(price - k.money)} short.` : '';
    return h('aside', { class: 'card detail', 'aria-label': 'Selected player' }, h('div', { class: 'id' }, face(p, of.color, 84), h('div', {}, h('h2', {}, p.nick), h('div', {}, p.name), h('small', { class: 'tm' }, flag(p.country), countryName(p.country))), h('div', { class: 'big' }, Math.round(overall(p)), h('small', {}, `can reach ${p.potential}`))),
      h('div', { class: 'tags' }, h('span', {}, p.role), h('span', {}, h('span', { class: 'tm' }, emblem(of, 20), of.name)), h('span', {}, `Manager: ${of.manager}`)),
      h('label', { class: 'vsrow' }, h('span', {}, 'Compare with'), choose(team.map((q, i): [string, string] => [String(q.id), `${q.nick}, ${q.role}, ${Math.round(overall(q))}${i > 4 ? ' (bench)' : ''}`]), String(mine.id), (v) => { versus = +v; x.show(); }, 'Compare with')),
      h('div', { class: 'skills vs' }, STATS.map((s) => skill(s, p.stats[s], mine.stats[s]))), h('small', {}, `The white mark is ${mine.nick}.`),
      h('dl', { class: 'price' }, fact('Price', money(price)), fact('Their value', money(C.value(p))), fact('Wage a match', money(C.wage(p))), fact('Left in the bank', h('span', { class: price > k.money ? 'minus' : '' }, money(k.money - price)))),
      no ? h('p', { class: 'warn' }, no) : btn(`Buy for ${money(price)}`, () => void go('market/buy', { id: p.id, price }, `${p.nick} joined your squad.`), { class: 'go wideb' }));
  };
  return h('div', { class: 'market' }, head('Market', 'Players that other managers have put up for sale.', h('dl', { class: 'figs' }, fig('In the bank', money(k.money)), fig('Squad places', `${team.length} of ${C.SQUAD_MAX}`), fig('Wages a match', money(C.wages(c, me))))),
    h('div', { class: 'people' }, h('div', { class: 'card browse' }, h('div', { class: 'filters' }, h('div', {}, h('div', { class: 'seg' }, ([['', 'Any role'], ...ROLES.map((r) => [r, r])] as [string, string][]).map(([v, t]) => btn(t, () => { role = v; x.show(); }, { 'aria-pressed': role === v }))), choose([['overall', 'Best overall'], ['gain', 'Biggest improvement'], ['potential', 'Most potential'], ['price', 'Lowest price'], ...STATS.map((s): [string, string] => [s, `Best ${STAT_INFO[s][0].toLowerCase()}`])], sort, (v) => { sort = v; x.show(); }, 'Sort by'))),
      h('div', { class: 'scroll list' }, trouble ? h('p', {}, trouble) : !list ? h('p', { class: 'soft' }, 'One moment.') : shown.length ? table() : h('p', { class: 'soft' }, role && list.length ? 'Nobody in that role is for sale.' : 'Nobody is for sale right now. To sell one of your own players, open Squad and put them up for sale.'))),
      h('div', { class: 'aside' }, at && side(), newcomer(go, full))));
}
/** Once a week, a manager can make up one more player. */
function newcomer(go: (path: string, body: object, done: string) => Promise<void>, full: boolean): Kid {
  const at = club.now.rookieAt, early = at > Date.now(), days = Math.ceil((at - Date.now()) / 86400e3);
  const field = (label: string, max: number) => h('input', { maxlength: max, required: true, placeholder: label, 'aria-label': `${label} of the new player`, autocomplete: 'off' }), nick = field('Nickname', 14), name = field('Full name', 30), land = h('select', { required: true, 'aria-label': 'Country of the new player' }, h('option', { value: '' }, 'Country'), [...C.COUNTRIES].sort((a, b) => countryName(a).localeCompare(countryName(b))).map((v) => h('option', { value: v }, countryName(v)))), role = h('select', { 'aria-label': 'Role of the new player' }, ROLES.map((v) => h('option', { value: v }, v)));
  return h('section', { class: 'card newcomer' }, h('h2', {}, 'New player'), early ? h('p', { class: 'soft' }, `You can bring in a new player once a week. The next one can join in ${days === 1 ? '1 day' : `${days} days`}.`) : full ? h('p', { class: 'soft' }, 'A new player can join you, but your squad is full. Sell or release someone first.')
    : [h('p', { class: 'soft' }, 'Once a week you can bring in a new player for free. They start at the same level as your first ones.'), h('form', { onsubmit: (e: Event) => { e.preventDefault(); void go('club/rookie', { nick: nick.value, name: name.value, country: land.value, role: role.value as Role }, `${nick.value.trim()} joined your squad.`); } }, nick, name, land, role, h('button', { type: 'submit', class: 'go' }, 'Add to the squad'))]);
}
