// Keeps your career in your account. Every change is first kept in this browser, and sent to the game server a moment later, so a lost connection never costs you anything.
import * as C from './engine/career.ts';
import { ask, Told } from './net.ts';

/** `rev` is the version in the account that this career goes on from, and `by` marks what this page has written. */
interface Note { rev: number; dirty: boolean; by: string }
export interface Kept { rev: number; mark: string; at: number; career: string | null }
const WHY = 'Not saved to your account yet. Trying again.', OLD = ['management-strike', 'eco-round'];
let key = '', note: Note = { rev: 0, dirty: false, by: '' }, now: C.Career | null = null, turn = 0, timer = 0, busy: Promise<void> | null = null, held = false, pause = 0;
export const cloud = { /** Shown to the player while something is not saved. */ trouble: '', changed: () => {}, /** The account holds a career that was played somewhere else. */ clash: (_there: Kept) => {} };
const say = (t: string) => { if (cloud.trouble !== t) { cloud.trouble = t; cloud.changed(); } };
const parse = (t: string | null) => { try { return t ? C.parseSave(t) : null; } catch { return null; } };
function write(text?: string) { try { if (text !== undefined) localStorage.setItem(key, text); localStorage.setItem(`${key}:note`, JSON.stringify(note)); } catch { clear(); } }
function clear() { try { localStorage.removeItem(`${key}:note`); localStorage.removeItem(key); } catch { /* nothing kept here */ } }
const pack = (t: string) => new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('gzip'))).blob();

/** Gets the career of an account. When this browser holds unsaved changes and the account moved on elsewhere, both come back and the player picks one. */
export async function open(user: string): Promise<{ career: C.Career | null; there?: Kept }> {
  key = `management-strike:${user}`; now = null; held = false; say(''); const r = await ask<Kept>('career'); let text: string | null = null, last: Note | null = null; try { text = localStorage.getItem(key); last = JSON.parse(localStorage.getItem(`${key}:note`) ?? 'null'); } catch { /* only the account, then */ }
  const mine = last?.dirty ? parse(text) : null; note = { rev: r.rev, dirty: false, by: crypto.randomUUID() };
  if (mine && last) { now = mine; if (last.rev === r.rev || last.by === r.mark) { keep(mine); return { career: mine }; } held = true; return { career: mine, there: r }; }
  return { career: parse(r.career) };
}
/** Notes a change. */
export function keep(c: C.Career) { now = c; note.dirty = true; turn++; write(JSON.stringify(c)); later(800); }
const later = (ms: number) => { if (!timer && !held) timer = window.setTimeout(() => void push(), ms); };
/** Sends what is not saved yet. */
export function push(): Promise<void> { clearTimeout(timer); timer = 0; return (busy ??= send().finally(() => { busy = null; if (note.dirty && now && !held) later(pause || 800); })); }
async function send() {
  if (!note.dirty || !now || held) return; const what = turn, mine = note;
  try { const { rev } = await ask<{ rev: number }>(`career?rev=${mine.rev}&mark=${mine.by}`, await pack(JSON.stringify(now))); if (mine !== note) return; note.rev = rev; if (what === turn) note.dirty = false; write(); pause = 0; say(''); } catch (e) {
    if (mine !== note) return; const code = e instanceof Told ? e.code : 0; if (code === 401) { held = true; return; }
    if (code === 409) { try { const there = await ask<Kept>('career'); if (mine !== note) return; if (there.mark === note.by) { note.rev = there.rev; return; } held = true; cloud.clash(there); return; } catch { /* tried again below */ } }
    pause = Math.min(60000, pause * 2 || 4000); say(code && code < 500 && code !== 409 ? (e as Error).message : WHY);
  }
}
/** After a clash: goes on with this browser's career, or with the one in the account. */
export function choose(there: Kept, mine: boolean): C.Career | null {
  held = false; note = { rev: there.rev, dirty: false, by: crypto.randomUUID() }; if (mine && now) { keep(now); return now; } now = null; clear(); return parse(there.career);
}
/** Leaves the account. Whatever could not be saved stays in this browser until you sign in again. */
export async function close() { await push(); if (note.dirty) await push(); clearTimeout(timer); timer = 0; const safe = !note.dirty; if (safe) clear(); now = null; note = { rev: 0, dirty: false, by: '' }; return safe; }
export const unsaved = () => note.dirty;

/** A career from before there were accounts, still in this browser. */
export const older = (): C.Career | null => { try { for (const k of OLD) { const c = parse(localStorage.getItem(k)); if (c) return c; } } catch { /* no storage */ } return null; };
/** Puts that career into the account. Once it is safely there, it is set aside, so it is not offered again. */
export async function adopt(c: C.Career) { keep(c); await push(); if (note.dirty) return; try { for (const k of OLD) { const t = localStorage.getItem(k); if (t) { localStorage.setItem(`${k}-before-accounts`, t); localStorage.removeItem(k); } } } catch { /* it is offered again */ } }
addEventListener('visibilitychange', () => { if (document.hidden) void push(); });
