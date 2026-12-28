// The Ranking page: the best teams and players, in your own career and between all managers.
import * as C from './engine/career.ts';
import { entry, playersByRank, ratio, teamsByRank, type Entry, type Order } from './engine/ranking.ts';
import { me } from './account.ts';
import { crest, portrait } from './art.ts';
import { ask } from './net.ts';
import { flag } from './parts.ts';
import { btn, h, head, type Ctx, type Kid } from './ui.ts';

const SHOWN = 50, ORDERS: [Order, string][] = [['overall', 'Overall'], ['kills', 'Kills'], ['ratio', 'Kills / deaths']];
let what: 'Teams' | 'Players' = 'Teams', all = true, by: Order = 'overall', managers: Entry[] | null = null, trouble = '';
const signed = (n: number) => (n > 0 ? '+' : '') + n;

/** Opening the page looks at how the managers stand now. */
export const rankingAgain = () => { managers = null; trouble = ''; };
export function rankingPage(x: Ctx): Kid {
  const { c } = x, pick = (label: string, on: boolean, fn: () => void) => btn(label, () => { fn(); x.show(); }, { 'aria-pressed': on });
  if (all && !managers && !trouble) void ask<Entry[]>('ranking').then((l) => { managers = l; }, (e: Error) => { trouble = e.message; }).then(() => { if (document.querySelector('.ranking')) x.show(); });
  const list = all ? managers ?? [] : c.teams.map((t) => entry(c, t)), mine = (e: Entry) => (all ? e.by === me?.name : e.team.id === c.me);
  const about = what === 'Teams' ? all ? 'By rating. It goes up when you beat another manager, and more so when they are rated higher.' : 'Your practice league. The highest tier comes first, then wins and round difference this season.' : by === 'ratio' ? 'Kills for each death count from the third match on.' : by === 'kills' ? all ? 'Kills in matches between managers.' : 'Kills in practice matches against you.' : 'The average of a player\'s skills.';
  const crested = ({ team: t }: Entry, size = 26) => h('img', { src: crest(all ? 47 : t.id, t.tag, t.color), alt: '', class: 'crest', style: `height:${size}px` });
  const n = (v: Kid) => h('td', { class: 'n' }, v), nth = (t: string) => h('th', { class: 'n' }, t);
  /** The top of the list, and below it your own places further down. */
  const rows = <X>(l: X[], own: (v: X) => boolean, row: (v: X) => Kid[]) => { const top = l.map((v, i) => ({ v, i })).filter(({ v, i }) => i < SHOWN || own(v)); return top.map(({ v, i }, k) => h('tr', { class: [own(v) && 'me', k > 0 && i > top[k - 1].i + 1 && 'split'].filter(Boolean).join(' ') }, h('td', {}, i + 1), row(v))); };
  const teams = () => h('table', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Team'), h('th', {}, all ? 'Manager' : 'Tier'), all && nth('Rating'), ['Won', 'Lost', 'Rounds', 'Strength'].map(nth), !all && ['Titles', 'Cups'].map(nth)),
    rows(teamsByRank(list), mine, (e) => { const t = e.team; return [h('td', {}, h('span', { class: 'tm' }, crested(e), flag(t.country), t.name, h('small', {}, t.tag))), h('td', {}, all ? e.by : C.TIERS[t.tier]), all && n(h('b', {}, t.rating)), n(t.won), n(t.lost), n(signed(t.diff)), n(t.strength.toFixed(0)), !all && [n(t.titles), n(t.cups)]]; }));
  const players = () => h('table', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Player'), h('th', {}, 'Team'), h('th', {}, 'Role'), ['Overall', 'Matches', 'Kills', 'Deaths', 'K / D'].map(nth)),
    rows(playersByRank(list, by), (v) => mine(v.of), ({ p, of }) => [h('td', {}, h('span', { class: 'tm' }, h('img', { src: portrait(p.face ?? p.id, of.team.color), alt: '', class: 'face', style: 'width:30px;height:30px' }), flag(p.country), h('span', {}, h('b', {}, p.nick), h('small', { class: 'full' }, p.name)))), h('td', {}, h('span', { class: 'tm' }, crested(of, 22), of.team.name)), h('td', {}, p.role), n(p.overall.toFixed(0)), n(p.matches), n(p.kills), n(p.deaths), n(p.matches ? ratio(p).toFixed(2) : '')]));
  return h('div', { class: 'ranking' }, head('Ranking', about, h('div', { class: 'seg' }, pick('Managers', all, () => { all = true; }), pick('Practice league', !all, () => { all = false; }))),
    h('div', { class: 'row bar2' }, h('div', { class: 'seg' }, (['Teams', 'Players'] as const).map((t) => pick(t, what === t, () => { what = t; }))), what === 'Players' && h('div', { class: 'row' }, h('span', { class: 'soft' }, 'Best by'), h('div', { class: 'seg' }, ORDERS.map(([k, t]) => pick(t, by === k, () => { by = k; }))))),
    h('section', { class: 'card scroll' }, all && trouble ? h('p', {}, trouble) : all && !managers ? h('p', { class: 'soft' }, 'One moment.') : !list.length ? h('p', { class: 'soft' }, 'Nobody has a squad yet.') : what === 'Teams' ? teams() : players()));
}
