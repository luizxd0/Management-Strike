// Who is playing: signing in, creating an account, and changing your password.
import { LANGS, lang, local, speak, tr, type Lang } from './i18n.ts';
import { flagImage } from './flags.ts';
import * as C from './engine/career.ts';
import { ask } from './net.ts';
import { btn, h, toast, type Kid } from './ui.ts';

export interface Me { id: string; name: string; admin: boolean; lang: Lang }
export let me: Me | null = null;
let first = false;
/** Asks the server who this browser is signed in as. */
export async function whoami() { const r = await ask<{ user: Me | null; first: boolean }>('me'); me = r.user; first = r.first; return me; }
export async function signOut() { try { await ask('account/logout', {}); } finally { me = null; } }
export const forgetMe = () => { me = null; };

const words = (id: string, label: string, kind: 'current-password' | 'new-password') => { const i = h('input', { id, type: 'password', autocomplete: kind, required: true, maxlength: 200, ...(kind === 'new-password' && { minlength: 6 }) }); return { i, field: h('div', { class: 'field' }, h('label', { for: id }, label), h('div', { class: 'pwline' }, i, h('button', { type: 'button', 'aria-label': tr('Show the password'), onclick: (e: any) => { const show = i.type === 'password'; i.type = show ? 'text' : 'password'; e.target.textContent = show ? tr('Hide') : tr('Show'); } }, tr('Show')))) }; };
/** Runs a form once at a time, and shows what went wrong under it. */
const sending = (say: HTMLElement, fn: () => Promise<unknown>) => async (e: Event) => { e.preventDefault(); const b = (e.target as HTMLElement).querySelector<HTMLButtonElement>('[type=submit]')!; if (b.disabled) return; b.disabled = true; say.textContent = ''; try { await fn(); } catch (e) { say.textContent = (e as Error).message; } b.disabled = false; };

/** One button for each language, with its flag. */
const languages = (pick: (l: Lang) => void) => h('div', { class: 'langs', role: 'group', 'aria-label': tr('Language') }, LANGS.map(([l, name, country]) => btn([h('img', { src: flagImage(country), alt: '' }), name], () => pick(l), { lang: l === 'pt' ? 'pt-BR' : 'en', 'aria-pressed': l === lang })));
/** Set once somebody picks a language before signing in. That choice then counts for the account too. */
const PICKED = 'management-strike-picked';
/** The page before the game: sign in, or create an account. */
export function doorPage(done: () => void, note = '', fresh = first || sessionStorage.getItem(`${PICKED}-new`) === '1'): Kid {
  sessionStorage.removeItem(`${PICKED}-new`);
  const name = h('input', { id: 'who', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, minlength: 3, maxlength: 20 }), word = words('word', tr('Password'), fresh ? 'new-password' : 'current-password'), say = h('p', { class: 'warn', role: 'alert' }, note);
  const page = h('div', { class: 'gate' }, h('div', { class: 'card' }, languages((l) => { sessionStorage.setItem(PICKED, l); sessionStorage.setItem(`${PICKED}-new`, fresh ? '1' : ''); speak(l); }), h('h1', {}, 'Management Strike'), h('p', {}, tr`Build a five, draw the plan, and climb from the ${local(C.TIERS.at(-1)!)} to ${local(C.TIERS[0])}.`),
    h('div', { class: 'row doors' }, ([[tr('Sign in'), false], [tr('Create account'), true]] as const).map(([t, f]) => btn(t, () => { if (f !== fresh) page.replaceWith(doorPage(done, '', f) as Node); }, { 'aria-pressed': f === fresh }))),
    h('form', { class: 'signin', onsubmit: sending(say, async () => { me = (await ask<{ user: Me }>(fresh ? 'account/register' : 'account/login', { name: name.value, password: word.i.value, ...((fresh || sessionStorage.getItem(PICKED)) && { lang }) })).user; sessionStorage.removeItem(PICKED); done(); }) },
      h('div', { class: 'field' }, h('label', { for: 'who' }, tr('Player name')), name), word.field, fresh && h('small', { class: 'soft' }, tr('At least 6 characters or digits. Do not use a password you also use somewhere else.')), say, h('button', { type: 'submit', class: 'go' }, fresh ? tr('Create my account') : tr('Enter the game'))),
    !fresh && !first && h('p', { class: 'soft along' }, tr('Forgot your password? An admin can give you a new one.'))));
  return page;
}
/** Your account, on the Settings page. */
export function accountCard(leave: () => void): Kid {
  const old = words('oldword', tr('Old password'), 'current-password'), next = words('newword', tr('New password'), 'new-password'), say = h('p', { class: 'warn', role: 'alert' }), box = h('details', { class: 'change' }, h('summary', {}, tr('Change password')),
    h('form', { class: 'signin', onsubmit: sending(say, async () => { await ask('account/password', { old: old.i.value, password: next.i.value }); old.i.value = next.i.value = ''; box.open = false; toast(tr('Your password is changed. Other devices are signed out.')); }) }, h('input', { type: 'text', autocomplete: 'username', value: me!.name, hidden: true }), old.field, next.field, say, h('button', { type: 'submit', class: 'go' }, tr('Save the new password'))));
  return h('section', { class: 'card' }, h('h2', {}, tr('Account')), h('p', {}, tr('Signed in as '), h('b', {}, me!.name), me!.admin && tr(', an admin'), '.'), h('p', { class: 'soft' }, tr('Your career saves to your account after every change, so you can go on with it on any device.')), box, h('div', { class: 'row' }, btn(tr('Sign out'), leave)));
}
/** Your language, on the Settings page. */
export const languageCard = (): Kid => h('section', { class: 'card' }, h('h2', {}, tr('Language')), languages((l) => { if (l !== lang) void ask('account/language', { lang: l }).then(() => speak(l), (e: Error) => toast(e.message)); }));
