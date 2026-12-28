// Your squad as the game server keeps it. What you decide about it is sent there a moment later.
import * as C from './engine/career.ts';
import type { Club, Orders } from './engine/club.ts';
import { ask } from './net.ts';
import { toast } from './ui.ts';

export const club = { now: null as unknown as Club };
let sent = '', timer = 0, busy: Promise<void> | null = null, again: () => void = () => {};
const orders = (c: C.Career): Orders => ({ players: C.squad(c, C.mine(c)).map((p) => ({ id: p.id, role: p.role, focus: p.focus })), practice: c.practice });

/** Asks for your squad. Without one, you have to create it first. */
export const fetchClub = async () => (await ask<{ club: Club | null }>('club')).club;
/** Takes over what the server says. `show` draws the page again when the squad turns out to be different. */
export function take(c: C.Career, k: Club, show?: () => void) { club.now = k; C.join(c, k); sent = JSON.stringify(orders(c)); if (show) again = show; }
/** Sends your line-up, roles and training, if you changed any. */
export function sync(c: C.Career) { if (JSON.stringify(orders(c)) !== sent) { clearTimeout(timer); timer = window.setTimeout(() => void settle(c), 500); } }
export async function settle(c: C.Career): Promise<void> {
  clearTimeout(timer); await busy; const now = JSON.stringify(orders(c)); if (now === sent) return;
  busy = ask('club/orders', orders(c)).then(() => { sent = now; }, async (e: Error) => { toast(e.message); const k = await fetchClub().catch(() => null); if (k) { take(c, k); again(); } }).finally(() => { busy = null; }); await busy;
}
/** Does something with your squad on the server, after everything you changed before. */
export async function deal<X = Club>(c: C.Career, path: string, body: object): Promise<X> { await settle(c); return ask<X>(path, body); }
