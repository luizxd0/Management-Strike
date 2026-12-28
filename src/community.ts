// Talks to the game server about published maps. Without such a server the game works as before: your maps are for training.
import * as C from './engine/career.ts';
import type { Entry, Sent, Shared } from './engine/share.ts';

export const server = { /** Whether there is a game server to publish to. */ on: false };
/** Where your published maps stand, by their key. */
export const sent = new Map<string, Sent>();
const TOKEN = 'management-strike-admin';
let token = sessionStorage.getItem(TOKEN) ?? '';
export const isAdmin = () => !!token;

async function ask<T>(path: string, body?: object): Promise<T> {
  let r: Response; try { r = await fetch(`api/${path}`, { signal: AbortSignal.timeout(8000), ...(body && { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...(token && path.startsWith('admin/') && { authorization: `Bearer ${token}` }) } }) }); } catch { throw new Error('The game server does not answer. Try again in a moment.'); }
  const out = r.headers.get('content-type')?.startsWith('application/json') ? await r.json() : null; if (r.status === 401 && path !== 'admin/login') forget();
  if (!r.ok || !out) throw new Error(out?.error ?? 'There is no game server here.'); return out;
}
const forget = () => { token = ''; sessionStorage.removeItem(TOKEN); };
/** Fetches the maps every player gets. */
export async function loadShared() { try { const s = await ask<Shared>('maps'); if (Array.isArray(s.maps) && Array.isArray(s.off)) { C.setShared(s); server.on = true; } } catch { /* played without published maps */ } }
/** Asks again what is in matches, and how your own maps are doing. */
export async function refresh(c: C.Career) {
  await loadShared(); const keys = c.custom.flatMap((m) => m.key ?? []); if (server.on && keys.length) { const l = await ask<Sent[]>('maps/mine', { keys }); sent.clear(); for (const s of l) sent.set(s.key, s); }
  C.syncMaps(c);
}
export async function publish(c: C.Career, m: C.OwnMap) { const { key = crypto.randomUUID(), pub: _, ...map } = m, s = await ask<Sent>('maps/publish', { key, by: C.mine(c).name, map }); sent.set(key, s); m.key = key; m.pub = s.id; }
export async function withdraw(m: C.OwnMap) { await ask('maps/withdraw', { key: m.key }); sent.delete(m.key!); }

export interface AdminList { off: string[]; rows: Entry[] }
export async function login(password: string) { ({ token } = await ask<{ token: string }>('admin/login', { password })); sessionStorage.setItem(TOKEN, token); }
export async function logout() { try { await ask('admin/logout', {}); } finally { forget(); } }
export const entries = () => ask<AdminList>('admin/maps', {});
export const decide = (id: number, accept: boolean, note = '') => ask<AdminList>('admin/decide', { id, accept, note });
export const turn = (id: number | string, on: boolean) => ask<AdminList>('admin/turn', { id, on });
