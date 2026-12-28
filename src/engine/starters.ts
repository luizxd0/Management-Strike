// The map that a new one starts from in the editor. The tests also use one with a second floor under the first, and one with a catwalk above that.
import { FLOOR, MH, MW, STAIRS, WALL, autoLayout, type ArenaDef, type Rect } from './maps.ts';

/** Fills rectangles into a grid of cells, in order. */
export function carve(w: number, h: number, ...steps: [value: string, ...rects: Rect[]][]): string {
  const cells = Array<string>(w * h).fill(WALL);
  for (const [v, ...rects] of steps) for (const [x, y, rw, rh] of rects) for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) if (i > 0 && j > 0 && i < w - 1 && j < h - 1) cells[j * w + i] = v;
  return cells.join('');
}
const empty = { lanes: { A: [], M: [], B: [] }, holds: { A: [], M: [], B: [] }, labels: [], custom: true };
export const oneFloor = (id: string): ArenaDef => autoLayout({ ...structuredClone(empty), id, name: 'New map', about: 'A map of your own.', theme: 'sunny', sites: { A: [27, 5, 8, 7], B: [27, 28, 8, 7] }, atk: { x: 7.5, y: 20.5 }, def: { x: 51.5, y: 20.5 },
  cells: carve(MW, MH, [FLOOR, [3, 14, 10, 12], [50, 14, 11, 12], [22, 3, 18, 12], [22, 25, 18, 12], [13, 17, 37, 6], [7, 6, 15, 5], [7, 6, 5, 9], [7, 29, 15, 5], [7, 25, 5, 9], [40, 6, 15, 5], [51, 6, 5, 9], [40, 29, 15, 5], [51, 25, 5, 9], [29, 14, 5, 12]]),
  props: [{ k: 'bigcrate', x: 28.5, y: 6.5, w: 3, h: 3, a: 0 }, { k: 'smallcrate', x: 33.5, y: 10.5, w: 1, h: 1, a: 0 }, { k: 'bigcrate', x: 28.5, y: 33.5, w: 3, h: 3, a: 0 }, { k: 'smallcrate', x: 33.5, y: 29.5, w: 1, h: 1, a: 0 }, { k: 'crate', x: 25, y: 20, w: 2, h: 2, a: 0 }, { k: 'crate', x: 39, y: 20, w: 2, h: 2, a: 0 }, { k: 'sandbags', x: 36, y: 13.5, w: 3, h: 1, a: 0 }, { k: 'sandbags', x: 36, y: 26.5, w: 3, h: 1, a: 0 }, { k: 'palm', x: 9, y: 8, w: 2.4, h: 2.4, a: 20 }, { k: 'palm', x: 53, y: 32, w: 2.4, h: 2.4, a: 60 }] });
/** Site B lies right below site A. Two tunnels lead down to it. */
export const twoFloors = (id: string): ArenaDef => autoLayout({ ...structuredClone(empty), id, name: 'New map', about: 'Site B is right below site A.', theme: 'facility', sites: { A: [27, 15, 10, 9], B: [27, 15, 10, 9] }, low: ['B'], atk: { x: 4.5, y: 14.5 }, def: { x: 55.5, y: 20.5 },
  cells: carve(MW, MH, [FLOOR, [2, 12, 9, 16], [53, 12, 9, 16], [9, 5, 46, 6], [9, 29, 46, 6], [9, 5, 5, 30], [50, 5, 5, 30], [22, 13, 20, 14], [30, 10, 4, 4], [30, 26, 4, 4], [13, 18, 10, 4]], [STAIRS, [16, 31, 4, 3], [44, 6, 4, 3]]),
  under: carve(MW, MH, [FLOOR, [16, 20, 4, 14], [16, 20, 8, 4], [22, 13, 20, 14], [44, 6, 4, 13], [40, 15, 8, 4]]),
  props: [{ k: 'tank', x: 24.5, y: 15.5, w: 3, h: 3, a: 0 }, { k: 'railing', x: 32, y: 13.5, w: 4, h: 0.4, a: 0 }, { k: 'machine', x: 39.5, y: 25, w: 3, h: 2, a: 0 }, { k: 'smallcrate', x: 26.5, y: 23.5, w: 1, h: 1, a: 0 }, { k: 'container', x: 28.5, y: 6.5, w: 3, h: 7, a: 90 }, { k: 'bigcrate', x: 30.5, y: 32.5, w: 3, h: 3, a: 0 }, { k: 'pickup', x: 5.5, y: 25, w: 2.4, h: 5.4, a: 0 },
    { k: 'pillar', x: 27.5, y: 19.5, w: 1, h: 1, a: 0, z: 1 }, { k: 'pillar', x: 36.5, y: 19.5, w: 1, h: 1, a: 0, z: 1 }, { k: 'tank', x: 39.5, y: 24.5, w: 3, h: 3, a: 0, z: 1 }, { k: 'barrels', x: 25, y: 25, w: 2, h: 2, a: 0, z: 1 }, { k: 'crate', x: 32, y: 14, w: 2, h: 2, a: 0, z: 1 }] });
/** The same with a catwalk over site A. Stairs lead up to it from the Counter-Terrorist side, and from the way in at the top. */
export const threeFloors = (id: string): ArenaDef => { const { lanes: _, holds: _h, ...two } = twoFloors(id); return autoLayout({ ...two, ...structuredClone(empty), about: 'A catwalk over site A, and site B right below it.', def: { x: 59.5, y: 20.5 }, props: [...two.props!, { k: 'sandbags', x: 38.5, y: 18.5, w: 3, h: 1, a: 90, z: 2 }],
  upper: carve(MW, MH, [FLOOR, [38, 13, 3, 14], [41, 23, 9, 3], [30, 13, 11, 2]], [STAIRS, [50, 23, 3, 3], [30, 11, 3, 2]]) }); };
