// The Play page: your club, the other managers you can play, and the matches you played against them.
import { LOCALE, local, tr } from './i18n.ts';
import * as C from './engine/career.ts';
import { TIER_FROM, pay, tierOf, type Club, type Played, type Rival } from './engine/club.ts';
import { club, fetchClub, take } from './club.ts';
import { crest } from './art.ts';
import { ask } from './net.ts';
import { flag } from './parts.ts';
import { btn, h, head, money, toast, type Ctx, type Kid } from './ui.ts';

let list: Rival[] | null = null, trouble = '';
/** Opening the page looks again at who there is, and at what happened to your club meanwhile. */
export const playAgain = () => { list = null; trouble = ''; };
export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n))}`;
/** All clubs of managers wear the same kind of crest as yours. */
export const emblem = (t: { tag: string; color: string }, size = 26) => h('img', { src: crest(47, t.tag, t.color), alt: '', class: 'crest', style: `height:${size}px` });
const when = (at: number) => { const m = Math.round((Date.now() - at) / 60000); return m < 1 ? tr('Just now') : m < 60 ? tr`${m} min ago` : m < 1440 ? tr`${Math.round(m / 60)} h ago` : new Date(at).toLocaleDateString(LOCALE === 'en' ? 'en-GB' : LOCALE, { day: 'numeric', month: 'short' }); };

async function clearAll(x: Ctx) {
  if (!confirm(tr('Clear your match history? You cannot watch these matches again. Your rating, your money and your record stay, and the other managers keep their own list.'))) return;
  try { take(x.c, await ask<Club>('club/clear', {})); toast(tr('Your match history is empty.')); } catch (e) { toast((e as Error).message); } x.show();
}
export function playPage(x: Ctx, challenge: (r: Rival) => void, watch: (m: Played) => void): Kid {
  const { c } = x, k = club.now, me = C.mine(c), tier = tierOf(k.rating);
  if (!list && !trouble) void Promise.all([ask<Rival[]>('club/rivals'), fetchClub()]).then(([l, now]) => { list = l; if (now) take(c, now); }, (e: Error) => { trouble = e.message; }).then(() => { if (document.querySelector('.rivals')) x.show(); });
  const n = (v: Kid, cls = '') => h('td', { class: `n ${cls}` }, v), nth = (t: string, title?: string) => h('th', { class: 'n', title }, t), fact = (a: string, b: Kid) => h('div', {}, h('dt', {}, a), h('dd', {}, b));
  return h('div', { class: 'rivals' }, head(tr('Play'), tr('Play the squads of other managers. They do not have to be online.')),
    h('div', { class: 'cols2' },
      h('div', {}, h('section', { class: 'card scroll' }, h('h2', {}, tr('Other managers')), trouble ? [h('p', {}, trouble), h('br'), btn(tr('Try again'), () => { playAgain(); x.show(); })] : !list ? h('p', { class: 'soft' }, tr('One moment.')) : !list.length ? [h('p', {}, tr('Nobody else has a squad yet. Once someone creates one, you can play them here.')), h('br'), btn(tr('Practise against computer teams'), () => x.show('Practice'), { class: 'go' })]
        : h('table', {}, h('tr', {}, h('th', {}, tr('Squad')), h('th', { class: 'roomy' }, tr('Manager')), h('th', { class: 'roomy' }, tr('Tier')), nth(tr('Rating')), h('th', { class: 'n roomy', title: tr('How good their starting five is') }, tr('Strength')), h('th', { class: 'n roomy' }, tr('Record')), h('th', {}, '')), list.map((r) => h('tr', {}, h('td', {}, h('span', { class: 'tm' }, emblem(r), flag(r.country), r.name)), h('td', { class: 'roomy' }, r.manager), h('td', { class: 'roomy' }, tr(C.TIERS[tierOf(r.rating)])), n(r.rating), n(r.strength.toFixed(0), 'roomy'), n(`${r.won}-${r.lost}`, 'roomy'), h('td', { class: 'n' }, btn(tr('Play'), () => challenge(r), { class: 'go small', 'aria-label': tr`Play ${r.name}` })))))),
        h('section', { class: 'card scroll' }, h('div', { class: 'rowhead' }, h('h2', {}, tr('Your matches')), k.matches.length > 0 && btn(tr('Clear history'), () => void clearAll(x), { class: 'small' })), k.matches.length ? h('table', {}, k.matches.map((m) => { const won = m.score[0] > m.score[1]; return h('tr', {}, h('td', {}, h('span', { class: `word2 ${won ? 'plus' : 'minus'}` }, (won ? tr`Won ${''}` : tr`Lost ${''}`).trim()), ` ${m.score[0]}-${m.score[1]}`), h('td', {}, h('span', { class: 'tm' }, emblem(m.foe), m.foe.name)), h('td', { class: 'where' }, local(m.mapName)), h('td', { class: 'soft roomy' }, m.home ? tr('You challenged') : tr('They challenged')), n(signed(m.change), m.change > 0 ? 'plus' : 'minus'), n(signed(m.money), 'roomy'), h('td', { class: 'soft roomy' }, when(m.at)), h('td', { class: 'n' }, btn(tr('Watch'), () => watch(m), { class: 'small', 'aria-label': tr`Watch the match against ${m.foe.name}` }))); })) : h('p', { class: 'soft' }, tr('Matches against other managers show up here, also the ones they start against you.')))),
      h('section', { class: 'card' }, h('div', { class: 'versus one' }, h('div', {}, emblem(k, 84), h('b', {}, k.name), h('small', {}, tr`Strength ${C.strength(c, me).toFixed(0)}`))), h('dl', { class: 'facts' }, fact(tr('Tier'), tr(C.TIERS[tier])), fact(tr('Rating'), k.rating), tier > 0 && fact(tr`${tr(C.TIERS[tier - 1])} starts at`, TIER_FROM[tier - 1]), fact(tr('Place'), tr`${k.place} of ${k.of}`), fact(tr('Record'), tr`${k.won} won, ${k.lost} lost`), fact(tr('In the bank'), money(k.money))),
        h('h3', {}, tr('What a match brings')), h('dl', { class: 'facts' }, fact(tr('When you win'), money(pay(k.rating, true))), fact(tr('When you lose'), money(pay(k.rating, false))), fact(tr('Wages'), signed(-C.wages(c, me)))), h('p', { class: 'soft hint' }, tr('A higher rating pays more. Your players train after every match against a manager. Practice brings no money, and what players learn there only counts there.')))));
}
