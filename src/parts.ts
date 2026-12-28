// Small pieces shared by the career screens: crests, faces, flags and ratings.
import { nation, type Career, type Team } from './engine/career.ts';
import { local, tr } from './i18n.ts';
import { STAT_INFO, type Player, type Stat } from './engine/types.ts';
import { crest, portrait } from './art.ts';
import { countryName, flagImage } from './flags.ts';
import { h } from './ui.ts';

export const badge = (t: Team, size = 26) => h('img', { src: crest(t.id, t.tag, t.color), alt: '', class: 'crest', style: `height:${size}px` });
export const face = (p: Player, color: string, size = 42) => h('img', { src: portrait(p.face ?? p.id, color), alt: '', class: 'face', draggable: 'false', style: `width:${size}px;height:${size}px` });
export const flag = (code: string | null, height = 13) => h('img', { src: flagImage(code), alt: countryName(code), title: countryName(code), class: 'flag', draggable: 'false', style: `height:${height}px;width:${height * 1.5}px` });
const hue = (v: number) => Math.max(0, Math.min(140, (v - 30) * 2.3));
export const grade = (v: number) => h('span', { class: 'stat', style: `--v:${Math.round(v)}%;--h:${hue(v)}` }, Math.round(v));
/** Crest, flag and name on one line. */
export const teamName = (c: Career, t: Team) => h('span', { class: 'tm' }, badge(t), flag(nation(c, t)), t.name);
/** One skill as a bar. With another player's rating, it is marked on the bar and the difference is shown. */
export function skill(s: Stat, v: number, other?: number) {
  const d = other === undefined ? 0 : Math.round(v) - Math.round(other);
  return h('div', { class: 'skill', title: tr(STAT_INFO[s][1]) }, h('span', {}, tr(STAT_INFO[s][0])), h('div', { class: 'track', style: `--h:${hue(v)}` }, h('i', { style: `width:${v}%` }), other !== undefined && h('em', { style: `left:${other}%` })), h('b', {}, Math.round(v)), other !== undefined && gap(d));
}
export const gap = (d: number) => h('span', { class: `gap2 ${d > 0 ? 'plus' : d < 0 ? 'minus' : ''}` }, d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '=');
/** The name of a plan. Only ready-made ones are translated. */
export const planName = (t: { name: string; own?: boolean }) => (t.own ? t.name : local(t.name));
