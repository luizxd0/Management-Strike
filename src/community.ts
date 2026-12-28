// Published maps, and what admins do with them and with players.
import * as C from './engine/career.ts';
import type { Entry, Sent, Shared } from './engine/share.ts';
import { ask } from './net.ts';

/** Where your published maps stand, by their key. */
export const sent = new Map<string, Sent>();
export const desk = { /** Maps waiting for an admin. Only admins get to know. */ waiting: 0 };
/** Fetches the maps every player gets, and how your own are doing. */
export async function loadShared() { const s = await ask<Shared & { mine: Sent[]; waiting?: number }>('maps'); C.setShared({ off: s.off, maps: s.maps }); sent.clear(); for (const m of s.mine) sent.set(m.key, m); desk.waiting = s.waiting ?? 0; }
export async function refresh(c: C.Career) { await loadShared(); C.syncMaps(c); }
export async function publish(m: C.OwnMap) { const { key = crypto.randomUUID(), pub: _, ...map } = m, s = await ask<Sent>('maps/publish', { key, map }); sent.set(key, s); m.key = key; m.pub = s.id; }
export async function withdraw(m: C.OwnMap) { await ask('maps/withdraw', { key: m.key }); sent.delete(m.key!); }

export interface AdminList { off: string[]; rows: Entry[] }
export const entries = () => ask<AdminList>('admin/maps');
export const accept = (r: Entry, official: boolean) => ask<AdminList>('admin/decide', { id: r.id, mark: r.mark, accept: true, official });
export const reject = (r: Entry, note: string) => ask<AdminList>('admin/decide', { id: r.id, mark: r.mark, accept: false, note });
export const setOfficial = (id: number, on: boolean) => ask<AdminList>('admin/official', { id, on });
export const turn = (id: number | string, on: boolean) => ask<AdminList>('admin/turn', { id, on });

export interface Person { id: string; name: string; role: 'player' | 'admin' | 'owner'; blocked: boolean; made: number; seen: number; team: string; maps: number }
export const people = (find: string, from: number) => ask<{ players: Person[]; total: number }>(`admin/players?find=${encodeURIComponent(find)}&from=${from}`);
export const setPerson = (id: string, q: { admin?: boolean; blocked?: boolean }) => ask('admin/player', { id, ...q });
export const newPassword = (id: string) => ask<{ name: string; password: string }>('admin/password', { id });
