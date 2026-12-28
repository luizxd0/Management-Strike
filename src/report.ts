// The end of a match: the result, how it went round by round, who played well, and what it means for the season.
import { lang, local, tr } from './i18n.ts';
import type { Match, Round } from './engine/match.ts';
import { attacker, summary, type Pair } from './engine/summary.ts';
import { PRESETS } from './engine/types.ts';
import { crest, gearIcon } from './art.ts';
import { face, flag, planName } from './parts.ts';
import { showStats } from './tactics.ts';
import { btn, h, type Ctx, type Kid } from './ui.ts';

const tally = (l: string[]) => [...new Set(l)].map((x) => { const n = l.filter((y) => y === x).length; return n > 1 ? `${n} x ${local(x)}` : local(x); }).join(', ');
const HOW: Record<string, () => string> = { 'Bomb exploded': () => gearIcon('bomb', '#fff'), 'Bomb defused': () => gearIcon('kit', '#fff'), 'Terrorists eliminated': () => gearIcon('head', '#fff'), 'Counter-Terrorists eliminated': () => gearIcon('head', '#fff') };
export const nth = (n: number) => lang === 'pt' ? `${n}º` : `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || Math.floor((n % 100) / 10) === 1 ? 0 : n % 10]}`;

/** How a match looks on screen. `us` is your place in it, and `live` says that you can still change plans. */
export interface View { us: 0 | 1; live: boolean; label: string; teams: [Shown, Shown]; done: (m: Match) => void }
export interface Shown { crest: number; tag: string; color: string; country: string | null; under: string }
/** `facts` is what the result means for you, and `back` the page that comes next. Your team is always the first one here. */
export function reportPage(x: Ctx, m: Match, teams: [Shown, Shown], label: string, facts: [string, Kid, string?][], back: string): Kid {
  const { c } = x, s = summary(m), won = m.score[0] > m.score[1], badge = (t: Shown, size: number) => h('img', { src: crest(t.crest, t.tag, t.color), alt: '', class: 'crest', style: `height:${size}px` }), color = (t: number) => m.sides[t].color;
  const crew = (t: 0 | 1) => h('section', { class: 'card crew' }, h('table', {}, h('tr', {}, h('th', {}, h('span', { class: 'tm' }, badge(teams[t], 24), h('b', {}, m.sides[t].name))), h('th', { class: 'n' }, 'K'), h('th', { class: 'n' }, 'D'), h('th', { class: 'n', title: tr('Damage per round') }, tr('Dmg')), h('th', { class: 'n', title: tr('Share of kills that were headshots') }, tr('HS')), h('th', { class: 'n', title: tr('First kill of the round') }, tr('First')), h('th', { class: 'n' }, tr('Rating'))),
    m.f.filter((f) => f.team === t).sort((a, b) => m.rating(b) - m.rating(a)).map((f) => { const p = s.player(f), r = m.rating(f), best = tally(m.highlights(f)); return h('tr', { class: f === s.star ? 'star' : '' }, h('td', {}, h('span', { class: 'tm' }, face(f.p, color(t), 32), h('span', {}, h('span', { class: 'nm' }, flag(f.p.country, 11), f.p.nick), h('small', { class: best ? 'gold' : '' }, best || tr(f.p.role))))), h('td', { class: 'n' }, f.k), h('td', { class: 'n' }, f.d), h('td', { class: 'n' }, Math.round(f.dmg / m.round)), h('td', { class: 'n' }, `${p.heads}%`), h('td', { class: 'n' }, p.first), h('td', { class: `n rt ${r >= 1.15 ? 'plus' : r < 0.8 ? 'minus' : ''}` }, r.toFixed(2))); })));
  const versus = (label: string, [a, b]: Pair, unit = '') => h('div', { class: 'vsrow' }, h('b', { class: a > b ? 'up' : '' }, `${a}${unit}`), h('div', {}, h('small', {}, label), h('div', { class: 'vsbar' }, h('i', { style: `width:${a + b ? (100 * a) / (a + b) : 50}%;background:${color(0)}` }), h('i', { style: `flex:1;background:${color(1)}` }))), h('b', { class: b > a ? 'up' : '' }, `${b}${unit}`));
  const mark = (q: Round, i: number) => { const t = q.winner, src = HOW[q.how]?.(); return h('div', { class: `rd ${t ? 'low' : ''} ${i === 12 || (i === 24) ? 'half' : ''}`, title: tr`Round ${i + 1}: ${m.sides[t].name}, ${local(q.how).toLowerCase()}` }, h('span', { style: `background:${q.side === 'atk' ? '#a86b32' : '#2f6fc4'}` }, src ? h('img', { src, alt: local(q.how) }) : 'T'), h('small', {}, i + 1)); };
  const f = s.star, sp = s.player(f), planned = (id: string) => { const t = [...c.tactics, ...PRESETS].find((t) => t.id === id); return t ? planName(t) : tr('Deleted plan'); };
  return h('main', { class: `report ${won ? 'won' : 'lost'}` },
    h('header', {}, h('div', { class: 'side' }, h('div', {}, h('b', {}, m.sides[0].name), h('small', {}, flag(teams[0].country), ' ', teams[0].under)), badge(teams[0], 74)),
      h('div', { class: 'res' }, h('div', { class: 'word' }, won ? tr('Victory') : tr('Defeat')), h('div', { class: 'score' }, h('span', {}, m.score[0]), h('i', {}, ':'), h('span', {}, m.score[1])), h('small', {}, `${m.arena.name}, ${local(label)[0].toLowerCase()}${local(label).slice(1)}`)),
      h('div', { class: 'side' }, badge(teams[1], 74), h('div', {}, h('b', {}, m.sides[1].name), h('small', {}, flag(teams[1].country), ' ', teams[1].under)))),
    h('div', { class: 'halves' }, s.parts.map((p) => h('span', {}, `${tr(p.name)} `, h('b', {}, `${p.score[0]}:${p.score[1]}`), p.side && h('small', {}, ` ${tr`as ${p.side}`}`)))),
    h('div', { class: 'card flow', role: 'img', 'aria-label': tr`Rounds in order: ${m.log.map((q) => (q.winner ? tr('lost') : tr('won'))).join(', ')}` }, h('div', { class: 'who' }, h('span', {}, m.sides[0].tag), h('span', {}, m.sides[1].tag)), h('div', { class: 'rds' }, m.log.map(mark))),
    h('div', { class: 'mid3' }, crew(0), h('section', { class: 'card duel' }, versus(tr('Damage per round'), s.damage), versus(tr('Headshots'), s.heads, '%'), versus(tr('First kills'), s.first), versus(tr('Won as TR'), s.asTR), versus(tr('Won as CT'), s.asCT), versus(tr('Bombs planted'), s.plants), versus(tr('Bombs defused'), s.defuses), versus(tr('Clutches'), s.clutches)), crew(1)),
    h('div', { class: 'low3' },
      h('section', { class: 'card mvp' }, face(f.p, color(f.team), 84), h('div', {}, h('small', { class: 'gold' }, tr('Player of the match')), h('h2', {}, flag(f.p.country, 14), ' ', f.p.nick), h('small', {}, `${m.sides[f.team].name}. ${tr`${f.k} kills, ${sp.heads}% headshots`}${m.highlights(f).length ? `, ${tally(m.highlights(f))}` : ''}.`)), h('div', { class: 'big' }, m.rating(f).toFixed(2), h('small', {}, tr('rating')))),
      h('section', { class: 'card' }, h('h3', {}, tr('Your plans')), h('div', { class: 'used' }, s.plans.slice(0, 6).map((p) => h('div', { title: tr(p.side) }, h('span', {}, planned(p.id)), h('b', { class: p.w * 2 > p.n ? 'plus' : p.w * 2 < p.n ? 'minus' : '' }, tr`${p.w} of ${p.n}`)))), h('button', { type: 'button', class: 'link', onclick: () => { showStats(m.arena.id); x.show('Tactics'); } }, tr('Open plan statistics'))),
      h('section', { class: 'card' }, h('h3', {}, tr('What it means')), h('dl', { class: 'facts' }, facts.map(([k, v, cls]) => h('div', {}, h('dt', {}, k), h('dd', { class: cls }, v)))))),
    h('footer', {}, btn(tr('Continue'), () => x.show(back), { class: 'go' })));
}
