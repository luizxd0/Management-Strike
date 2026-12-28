// Published maps, and what admins do with them and with players.
import * as C from './engine/career.ts';
import type { ArenaDef } from './engine/maps.ts';
import { mark, type Altered, type Entry, type Sent, type Shared } from './engine/share.ts';
import { forgetMap } from './mapart.ts';
import { ask } from './net.ts';

/** Where your published maps stand, by their key. */
export const sent = new Map<string, Sent>();
export const desk = { /** Maps waiting for an admin. Only admins get to know. */ waiting: 0 };
/** The versions of all shared maps, by map. */
export const marks = new Map<string, string>(); const stale: string[] = [];
/** Fetches the maps every player gets, and how your own are doing. */
export async function loadShared() { const s = await ask<Shared & { mine: Sent[]; waiting?: number }>('maps'); C.setShared({ off: s.off, maps: s.maps, built: s.built, gone: s.gone, order: s.order });
  // A new version needs a new picture. Your own copy of an official map can change along with it.
  const now = new Map([...s.maps, ...(s.built ?? [])].map((m) => [m.id, m.mark])); for (const id of new Set([...now.keys(), ...marks.keys()])) if (now.get(id) !== marks.get(id)) { forgetMap(id); stale.push(id); } marks.clear(); for (const [k, v] of now) marks.set(k, v); sent.clear(); for (const m of s.mine) sent.set(m.key, m); desk.waiting = s.waiting ?? 0; }
export async function refresh(c: C.Career) { await loadShared(); C.syncMaps(c); for (const id of stale.splice(0)) { const m = c.custom.find((q) => `pub:${q.pub}` === id); if (m) forgetMap(m.id); } }
export async function publish(m: C.OwnMap) { const { key = crypto.randomUUID(), pub: _, twin: _t, ...map } = m, s = await ask<Sent>('maps/publish', { key, map }); sent.set(key, s); m.key = key; m.pub = s.id; }
export async function withdraw(m: C.OwnMap) { await ask('maps/withdraw', { key: m.key }); sent.delete(m.key!); }

export interface AdminList { off: string[]; altered: Altered[]; rows: Entry[] }
export const entries = () => ask<AdminList>('admin/maps');
export const accept = (r: Entry, official: boolean) => ask<AdminList>('admin/decide', { id: r.id, mark: r.mark, accept: true, official });
export const reject = (r: Entry, note: string) => ask<AdminList>('admin/decide', { id: r.id, mark: r.mark, accept: false, note });
export const makeOfficial = (id: number) => ask<AdminList>('admin/official', { id, on: true });
/** The number or name the server knows an official map by. The maker's own copy has another one. */
export const known = (c: C.Career, id: string): number | string => { const pub = c.custom.find((m) => m.id === id)?.pub ?? +(/^pub:(\d+)$/.exec(id)?.[1] ?? NaN); return Number.isInteger(pub) ? pub : id; };
export const change = (id: number | string, map: ArenaDef, seen: string) => ask<{ mark: string }>('admin/change', { id, map, mark: seen });
export const remove = (id: number | string) => ask<AdminList>('admin/remove', { id });
export const restore = (id: string, original = false) => ask<AdminList>('admin/restore', { id, original });
export const erase = (id: number | string) => ask<AdminList>('admin/erase', { id });
export const wipe = (password: string) => ask('admin/wipe', { password });
export const arrange = (ids: (number | string)[]) => ask('admin/order', { ids });
export { mark };
export const turn = (id: number | string, on: boolean) => ask<AdminList>('admin/turn', { id, on });

export interface Person { id: string; name: string; role: 'player' | 'admin' | 'owner'; blocked: boolean; made: number; seen: number; team: string; maps: number }
export const people = (find: string, from: number) => ask<{ players: Person[]; total: number }>(`admin/players?find=${encodeURIComponent(find)}&from=${from}`);
export const setPerson = (id: string, q: { admin?: boolean; blocked?: boolean }) => ask('admin/player', { id, ...q });
export const newPassword = (id: string) => ask<{ name: string; password: string }>('admin/password', { id });
