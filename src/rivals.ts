// The Office: your club, the other managers you can play, and the matches you played against them.
import * as C from './engine/career.ts';
import { LIMIT, pay, type Played, type Rival } from './engine/club.ts';
import { club, fetchClub, take } from './club.ts';
import { crest } from './art.ts';
import { ask } from './net.ts';
import { flag } from './parts.ts';
import { btn, h, head, money, type Ctx, type Kid } from './ui.ts';

let list: Rival[] | null = null, trouble = '';
/** Opening the page looks again at who there is, and at what happened to your club meanwhile. */
export const officeAgain = () => { list = null; trouble = ''; };
export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n))}`;
/** All clubs of managers wear the same kind of crest as yours. */
export const emblem = (t: { tag: string; color: string }, size = 26) => h('img', { src: crest(47, t.tag, t.color), alt: '', class: 'crest', style: `height:${size}px` });
const when = (at: number) => { const m = Math.round((Date.now() - at) / 60000); return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };

export function officePage(x: Ctx, challenge: (r: Rival) => void, watch: (m: Played) => void): Kid {
  const { c } = x, k = club.now, me = C.mine(c);
  if (!list && !trouble) void Promise.all([ask<Rival[]>('club/rivals'), fetchClub()]).then(([l, now]) => { list = l; if (now) take(c, now); }, (e: Error) => { trouble = e.message; }).then(() => { if (document.querySelector('.rivals')) x.show(); });
  const n = (v: Kid, cls = '') => h('td', { class: `n ${cls}` }, v), nth = (t: string, title?: string) => h('th', { class: 'n', title }, t), fact = (a: string, b: Kid) => h('div', {}, h('dt', {}, a), h('dd', {}, b));
  return h('div', { class: 'rivals' }, head('Office', 'Play the squads of other managers. They do not have to be online.', h('span', { class: 'soft' }, `${k.left} of ${LIMIT.start} matches left today`)),
    h('div', { class: 'cols2' },
      h('div', {}, h('section', { class: 'card scroll' }, h('h2', {}, 'Other managers'), trouble ? [h('p', {}, trouble), h('br'), btn('Try again', () => { officeAgain(); x.show(); })] : !list ? h('p', { class: 'soft' }, 'One moment.') : !list.length ? [h('p', {}, 'Nobody else has a squad yet. Once someone creates one, you can play them here.'), h('br'), btn('Practise against computer teams', () => x.show('Practice'), { class: 'go' })]
        : h('table', {}, h('tr', {}, h('th', {}, 'Squad'), h('th', { class: 'roomy' }, 'Manager'), nth('Rating'), h('th', { class: 'n roomy', title: 'How good their starting five is' }, 'Strength'), h('th', { class: 'n roomy' }, 'Record'), h('th', {}, '')), list.map((r) => h('tr', {}, h('td', {}, h('span', { class: 'tm' }, emblem(r), flag(r.country), r.name)), h('td', { class: 'roomy' }, r.manager), n(r.rating), n(r.strength.toFixed(0), 'roomy'), n(`${r.won}-${r.lost}`, 'roomy'), h('td', { class: 'n' }, btn('Play', () => challenge(r), { class: r.left ? 'go small' : 'small', disabled: !r.left, 'aria-label': `Play ${r.name}`, title: r.left ? `You can play them ${r.left === 1 ? 'once more' : `${r.left} more times`} today` : 'Enough for today. Try again tomorrow.' })))))),
        h('section', { class: 'card scroll' }, h('h2', {}, 'Your matches'), k.matches.length ? h('table', {}, k.matches.map((m) => { const won = m.score[0] > m.score[1]; return h('tr', {}, h('td', {}, h('span', { class: `word2 ${won ? 'plus' : 'minus'}` }, won ? 'Won' : 'Lost'), ` ${m.score[0]}-${m.score[1]}`), h('td', {}, h('span', { class: 'tm' }, emblem(m.foe), m.foe.name)), h('td', { class: 'soft roomy' }, m.home ? 'You challenged' : 'They challenged'), n(signed(m.change), m.change > 0 ? 'plus' : 'minus'), n(signed(m.money), 'roomy'), h('td', { class: 'soft roomy' }, when(m.at)), h('td', { class: 'n' }, btn('Watch', () => watch(m), { class: 'small', 'aria-label': `Watch the match against ${m.foe.name}` }))); })) : h('p', { class: 'soft' }, 'Matches against other managers show up here, also the ones they start against you.'))),
      h('section', { class: 'card' }, h('div', { class: 'versus one' }, h('div', {}, emblem(k, 84), h('b', {}, k.name), h('small', {}, `Strength ${C.strength(c, me).toFixed(0)}`))), h('dl', { class: 'facts' }, fact('Rating', k.rating), fact('Place', `${k.place} of ${k.of}`), fact('Record', `${k.won} won, ${k.lost} lost`), fact('In the bank', money(k.money))),
        h('h3', {}, 'What a match brings'), h('dl', { class: 'facts' }, fact('When you win', money(pay(k.rating, true))), fact('When you lose', money(pay(k.rating, false))), fact('Wages', signed(-C.wages(c, me)))), h('p', { class: 'soft hint' }, 'A higher rating pays more. Your players train after every match against a manager. Practice brings no money and no training.'))));
}
