// What a map looks like when it is sent to other players, and which shared maps are in play.
import type { ArenaDef, Pt } from './maps.ts';

/** A map every player gets. `mark` tells its versions apart. It is either `by` a player, or `official`: then it counts as one of the game's own. */
export interface SharedMap extends ArenaDef { by?: string; official?: boolean; mark: string }
export interface Shared { /** Built-in and official maps an admin switched off. */ off: string[]; maps: SharedMap[]; /** Built-in maps that an admin changed. */ built?: SharedMap[]; /** Built-in maps that an admin deleted. */ gone?: string[]; /** The order an admin put the maps in. Any others come after them. */ order?: string[] }
/** Where a map you published stands. `mark` is the version in matches, and `sent` the one that waits or was turned down. */
export interface Sent { key: string; id: number; state: 'waiting' | 'accepted' | 'rejected'; note: string; on: boolean; mark?: string; sent?: string }
/** One published map, as admins see it. */
export interface Entry { id: number; by: string; at: number; state: Sent['state']; note: string; on: boolean; official: boolean; now?: ArenaDef; next?: ArenaDef; /** The mark of `next`. */ mark?: string }

/** A built-in map that an admin changed or deleted. */
export interface Altered { id: string; gone: boolean; /** The new version, if it was changed. */ map?: ArenaDef }

/** Only the parts that belong to a map, always in the same order. Anything else someone put in is left out. */
export function bare(d: ArenaDef): Omit<ArenaDef, 'id'> {
  const pt = (q: Pt) => ({ x: q.x, y: q.y, ...(q.z && { z: q.z }) }), lists = (o: ArenaDef['lanes']) => ({ A: o.A.map(pt), M: o.M.map(pt), B: o.B.map(pt) }), skin = (k: 'under' | 'upper' | 'mat' | 'underMat' | 'upMat') => d[k] !== undefined && { [k]: d[k] };
  return {
    name: d.name, about: d.about, theme: d.theme, ...(d.w !== undefined && { w: d.w }), ...(d.h !== undefined && { h: d.h }), cells: d.cells, ...skin('under'), ...skin('upper'), ...skin('mat'), ...skin('underMat'), ...skin('upMat'),
    sites: { A: [...d.sites.A], B: [...d.sites.B] }, ...(d.low?.length && { low: [...d.low] }), atk: pt(d.atk), def: pt(d.def), lanes: lists(d.lanes), holds: lists(d.holds), labels: d.labels.map((l) => (l[3] ? [l[0], l[1], l[2], l[3]] : [l[0], l[1], l[2]])),
    ...(d.props?.length && { props: d.props.map((p) => ({ k: p.k, x: p.x, y: p.y, w: p.w, h: p.h, a: p.a, ...(p.z && { z: p.z }), ...(p.c !== undefined && { c: p.c }) })) }), ...(d.tuned && { tuned: true }),
  };
}
/** A short mark of a map's content. Two maps with the same mark are the same map. */
export function mark(d: ArenaDef): string {
  let a = 0xdeadbeef, b = 0x41c6ce57; const s = JSON.stringify(bare(d));
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}
/** The same name written another way: "José", "jose" and "JOSE" are one. */
export const same = (name: string) => name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
