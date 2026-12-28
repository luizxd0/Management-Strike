// Who is playing: signing in, creating an account, and changing your password.
import * as C from './engine/career.ts';
import { older } from './cloud.ts';
import { ask } from './net.ts';
import { btn, h, toast, type Kid } from './ui.ts';

export interface Me { id: string; name: string; admin: boolean }
export let me: Me | null = null;
let first = false;
/** Asks the server who this browser is signed in as. */
export async function whoami() { const r = await ask<{ user: Me | null; first: boolean }>('me'); me = r.user; first = r.first; return me; }
export async function signOut() { try { await ask('account/logout', {}); } finally { me = null; } }
export const forgetMe = () => { me = null; };

const words = (id: string, label: string, kind: 'current-password' | 'new-password') => { const i = h('input', { id, type: 'password', autocomplete: kind, required: true, maxlength: 200, ...(kind === 'new-password' && { minlength: 6 }) }); return { i, field: h('div', { class: 'field' }, h('label', { for: id }, label), h('div', { class: 'pwline' }, i, h('button', { type: 'button', 'aria-label': 'Show the password', onclick: (e: any) => { const show = i.type === 'password'; i.type = show ? 'text' : 'password'; e.target.textContent = show ? 'Hide' : 'Show'; } }, 'Show'))) }; };
/** Runs a form once at a time, and shows what went wrong under it. */
const sending = (say: HTMLElement, fn: () => Promise<unknown>) => async (e: Event) => { e.preventDefault(); const b = (e.target as HTMLElement).querySelector<HTMLButtonElement>('[type=submit]')!; if (b.disabled) return; b.disabled = true; say.textContent = ''; try { await fn(); } catch (e) { say.textContent = (e as Error).message; } b.disabled = false; };

/** The page before the game: sign in, or create an account. */
export function doorPage(done: () => void, note = '', fresh = first): Kid {
  const old = older(), name = h('input', { id: 'who', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, minlength: 3, maxlength: 20 }), word = words('word', 'Password', fresh ? 'new-password' : 'current-password'), say = h('p', { class: 'warn', role: 'alert' }, note);
  const page = h('div', { class: 'gate' }, h('div', { class: 'card' }, h('h1', {}, 'Management Strike'), h('p', {}, `Build a five, draw the plan, and climb from the ${C.TIERS.at(-1)} to ${C.TIERS[0]}.`),
    h('div', { class: 'row doors' }, ([['Sign in', false], ['Create account', true]] as const).map(([t, f]) => btn(t, () => { if (f !== fresh) page.replaceWith(doorPage(done, '', f) as Node); }, { 'aria-pressed': f === fresh }))),
    fresh && first && h('p', { class: 'firstone' }, 'Nobody has an account here yet. The first account becomes the admin.'),
    h('form', { class: 'signin', onsubmit: sending(say, async () => { me = (await ask<{ user: Me }>(fresh ? 'account/register' : 'account/login', { name: name.value, password: word.i.value })).user; done(); }) },
      h('div', { class: 'field' }, h('label', { for: 'who' }, 'Player name'), name), word.field, fresh && h('small', { class: 'soft' }, 'At least 6 characters or digits. Do not use a password you also use somewhere else.'), say, h('button', { type: 'submit', class: 'go' }, fresh ? 'Create my account' : 'Enter the game')),
    old && h('p', { class: 'soft along' }, `Your career with ${C.mine(old).name} is still in this browser. You can take it into your account.`), !fresh && !first && h('p', { class: 'soft along' }, 'Forgot your password? An admin can give you a new one.')));
  return page;
}
/** The part of the Club page about your account. */
export function accountCard(leave: () => void): Kid {
  const old = words('oldword', 'Old password', 'current-password'), next = words('newword', 'New password', 'new-password'), say = h('p', { class: 'warn', role: 'alert' }), box = h('details', { class: 'change' }, h('summary', {}, 'Change password'),
    h('form', { class: 'signin', onsubmit: sending(say, async () => { await ask('account/password', { old: old.i.value, password: next.i.value }); old.i.value = next.i.value = ''; box.open = false; toast('Your password is changed. Other devices are signed out.'); }) }, h('input', { type: 'text', autocomplete: 'username', value: me!.name, hidden: true }), old.field, next.field, say, h('button', { type: 'submit', class: 'go' }, 'Save the new password')));
  return h('section', { class: 'card' }, h('h2', {}, 'Account'), h('p', {}, 'Signed in as ', h('b', {}, me!.name), me!.admin && ', an admin', '.'), h('p', { class: 'soft' }, 'Your career saves to your account after every change, so you can go on with it on any device.'), box, h('div', { class: 'row' }, btn('Sign out', leave)));
}
