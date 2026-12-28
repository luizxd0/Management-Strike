// The transfer market between managers: who is for sale, how they compare with your players, and your own newcomers.
import { tr } from './i18n.ts';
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
  const table = () => h('table', { class: 'pick' }, h('thead', {}, h('tr', {}, h('th', {}, tr('Player')), h('th', {}, tr('Role')), nth(tr('Overall')), nth(tr('Can reach')), isStat(sort) && nth(tr(STAT_INFO[sort][0])), nth(tr('Against yours')), h('th', {}, tr('Squad')), nth(tr('Price')))),
    h('tbody', {}, shown.map((l) => { const p = l.player; return h('tr', { class: l === at ? 'picked' : '', onclick: () => { sel = p.id; versus = -1; x.show(); } }, h('td', {}, h('span', { class: 'tm' }, face(p, l.club.color, 34), h('button', { type: 'button', class: 'nick', 'aria-pressed': l === at }, flag(p.country), p.nick))), h('td', {}, tr(p.role)), n(grade(overall(p))), n(p.potential), isStat(sort) && n(grade(p.stats[sort])), n(gap(Math.round(overall(p)) - Math.round(overall(rival(p))))), h('td', {}, h('span', { class: 'tm' }, emblem(l.club, 22), l.club.name)), n(money(p.price!), p.price! > k.money ? 'short' : '')); })));
  const side = () => {
    const { player: p, club: of } = at!, mine = team.find((q) => q.id === versus) ?? rival(p), price = p.price!, no = full ? tr('Your squad is full. Sell or release someone first.') : price > k.money ? tr`You are ${money(price - k.money)} short.` : '';
    return h('aside', { class: 'card detail', 'aria-label': tr('Selected player') }, h('div', { class: 'id' }, face(p, of.color, 84), h('div', {}, h('h2', {}, p.nick), h('div', {}, p.name), h('small', { class: 'tm' }, flag(p.country), countryName(p.country))), h('div', { class: 'big' }, Math.round(overall(p)), h('small', {}, tr`can reach ${p.potential}`))),
      h('div', { class: 'tags' }, h('span', {}, tr(p.role)), h('span', {}, h('span', { class: 'tm' }, emblem(of, 20), of.name)), h('span', {}, tr`Manager: ${of.manager}`)),
      h('label', { class: 'vsrow' }, h('span', {}, tr('Compare with')), choose(team.map((q, i): [string, string] => [String(q.id), `${q.nick}, ${tr(q.role)}, ${Math.round(overall(q))}${i > 4 ? tr(' (bench)') : ''}`]), String(mine.id), (v) => { versus = +v; x.show(); }, tr('Compare with'))),
      h('div', { class: 'skills vs' }, STATS.map((s) => skill(s, p.stats[s], mine.stats[s]))), h('small', {}, tr`The white mark is ${mine.nick}.`),
      h('dl', { class: 'price' }, fact(tr('Price'), money(price)), fact(tr('Their value'), money(C.value(p))), fact(tr('Wage a match'), money(C.wage(p))), fact(tr('Left in the bank'), h('span', { class: price > k.money ? 'minus' : '' }, money(k.money - price)))),
      no ? h('p', { class: 'warn' }, no) : btn(tr`Buy for ${money(price)}`, () => void go('market/buy', { id: p.id, price }, tr`${p.nick} joined your squad.`), { class: 'go wideb' }));
  };
  return h('div', { class: 'market' }, head(tr('Market'), tr('Players that other managers have put up for sale.'), h('dl', { class: 'figs' }, fig(tr('In the bank'), money(k.money)), fig(tr('Squad places'), tr`${team.length} of ${C.SQUAD_MAX}`), fig(tr('Wages a match'), money(C.wages(c, me))))),
    h('div', { class: 'people' }, h('div', { class: 'card browse' }, h('div', { class: 'filters' }, h('div', {}, h('div', { class: 'seg' }, ([['', tr('Any role')], ...ROLES.map((r) => [r, tr(r)])] as [string, string][]).map(([v, t]) => btn(t, () => { role = v; x.show(); }, { 'aria-pressed': role === v }))), choose([['overall', tr('Best overall')], ['gain', tr('Biggest improvement')], ['potential', tr('Most potential')], ['price', tr('Lowest price')], ...STATS.map((s): [string, string] => [s, tr`Best ${tr(STAT_INFO[s][0]).toLowerCase()}`])], sort, (v) => { sort = v; x.show(); }, tr('Sort by')))),
      h('div', { class: 'scroll list' }, trouble ? h('p', {}, trouble) : !list ? h('p', { class: 'soft' }, tr('One moment.')) : shown.length ? table() : h('p', { class: 'soft' }, role && list.length ? tr('Nobody in that role is for sale.') : tr('Nobody is for sale right now. To sell one of your own players, open Squad and put them up for sale.')))),
      h('div', { class: 'aside' }, at && side(), newcomer(go, full))));
}
/** Once a week, a manager can make up one more player. */
function newcomer(go: (path: string, body: object, done: string) => Promise<void>, full: boolean): Kid {
  const at = club.now.rookieAt, early = at > Date.now(), days = Math.ceil((at - Date.now()) / 86400e3);
  const field = (label: string, max: number) => h('input', { maxlength: max, required: true, placeholder: label, 'aria-label': tr`${label} of the new player`, autocomplete: 'off' }), nick = field(tr('Nickname'), 14), name = field(tr('Full name'), 30), land = h('select', { required: true, 'aria-label': tr('Country of the new player') }, h('option', { value: '' }, tr('Country')), [...C.COUNTRIES].sort((a, b) => countryName(a).localeCompare(countryName(b))).map((v) => h('option', { value: v }, countryName(v)))), role = h('select', { 'aria-label': tr('Role of the new player') }, ROLES.map((v) => h('option', { value: v }, tr(v))));
  return h('section', { class: 'card newcomer' }, h('h2', {}, tr('New player')), early ? h('p', { class: 'soft' }, days === 1 ? tr('You can bring in a new player once a week. The next one can join in one day.') : tr`You can bring in a new player once a week. The next one can join in ${days} days.`) : full ? h('p', { class: 'soft' }, tr('A new player can join you, but your squad is full. Sell or release someone first.'))
    : [h('p', { class: 'soft' }, tr('Once a week you can bring in a new player for free. They start at the same level as your first ones.')), h('form', { onsubmit: (e: Event) => { e.preventDefault(); void go('club/rookie', { nick: nick.value, name: name.value, country: land.value, role: role.value as Role }, tr`${nick.value.trim()} joined your squad.`); } }, nick, name, land, role, h('button', { type: 'submit', class: 'go' }, tr('Add to the squad')))]);
}
