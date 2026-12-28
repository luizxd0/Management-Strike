// The Admin page, for admins only: decide about published maps, switch maps on and off, and look after players.
import { ARENAS, type ArenaDef } from './engine/maps.ts';
import type { Entry } from './engine/share.ts';
import * as C from './engine/career.ts';
import { me } from './account.ts';
import * as S from './community.ts';
import { copied, look, pill, told } from './mappage.ts';
import { btn, h, head, toast, type Ctx, type Kid } from './ui.ts';

let tab: 'Maps' | 'Players' = 'Maps', list: S.AdminList | null = null, saying = -1, find = '', from = 0;
const day = (t: number) => new Date(t).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' }), here = () => !!document.querySelector('.maplist.admin'), PAGE = 50;
const top = (x: Ctx, sub: Kid, ...right: Kid[]) => [head('Admin', sub, right), h('div', { class: 'row doors' }, (['Maps', 'Players'] as const).map((t) => btn(t === 'Maps' ? 'Published maps' : t, () => { tab = t; list = null; x.show(); }, { 'aria-pressed': t === tab })))];
/** Forget what was on screen, so opening the page looks at how things are now. */
export const adminAgain = () => { list = null; saying = -1; };
export const adminPage = (x: Ctx): Kid => (tab === 'Maps' ? mapsPart(x) : playersPart(x));

function mapsPart(x: Ctx): Kid {
  const { c } = x, act = async (fn: () => Promise<S.AdminList>, done = '') => { try { list = await fn(); saying = -1; await S.refresh(c); x.save(); if (done) toast(done); } catch (e) { told(e); if (!list) return; try { list = await S.entries(); } catch { /* shown as it was */ } } if (here() && tab === 'Maps') x.show(); };
  if (!list) { void act(S.entries); return h('div', { class: 'maplist admin' }, top(x, 'One moment.', btn('Check again', () => void act(S.entries)))); }
  const rows = list.rows, waiting = rows.filter((r) => r.state === 'waiting').sort((a, b) => a.at - b.at), rejected = rows.filter((r) => r.state === 'rejected' && r.next).sort((a, b) => b.at - a.at), playing = rows.filter((r) => r.now), built = ARENAS.filter((a) => !a.custom), off = new Set(list.off), count = built.filter((a) => !off.has(a.id)).length + playing.filter((r) => r.on).length;
  const facts = (m: ArenaDef) => `${m.w ?? 64} x ${m.h ?? 40}, ${1 + +!!m.under + +!!m.upper} ${m.under || m.upper ? 'floors' : 'floor'}`;
  const test = (m: ArenaDef) => btn('Try it', () => { const own = copied(c, m); C.saveMap(c, { ...own, name: m.name }); x.save(); toast('Copied to your maps. You can train on it in Tactics, or open it in the editor.'); }, { title: 'Copies it to your own maps, to train on it or look at it in the editor' });
  const why = (r: Entry) => { const t = h('input', { maxlength: 200, placeholder: 'What should the player change?' }); requestAnimationFrame(() => t.focus()); return h('form', { class: 'why', onsubmit: (e: Event) => { e.preventDefault(); void act(() => S.reject(r, t.value), `${r.next!.name} was rejected.`); } }, h('label', { class: 'field' }, 'Reason, for the player to read', t), h('div', { class: 'row' }, h('button', { type: 'submit', class: 'go' }, 'Reject it'), btn('Cancel', () => { saying = -1; x.show(); }))); };
  const accepts = (r: Entry) => [btn(`Accept from ${r.by}`, () => void act(() => S.accept(r, false), `${r.next!.name} is in matches now.`), { class: 'go', title: `Every player gets it, with ${r.by} named as its maker` }), btn('Accept as official', () => void act(() => S.accept(r, true), `${r.next!.name} is an official map now.`), { title: 'Every player gets it as one of the game\'s own maps, with nobody named as its maker' })];
  const toggle = (id: number | string, name: string, on: boolean) => h('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': on, 'aria-label': `${name} in matches`, disabled: on && count <= 3, title: on && count <= 3 ? 'At least three maps have to stay on' : undefined, onclick: () => void act(() => S.turn(id, !on), `${name} is ${on ? 'out of' : 'in'} matches.`) }, h('i'), on ? 'On' : 'Off');
  return h('div', { class: 'maplist admin' }, top(x, `${waiting.length ? `${waiting.length} ${waiting.length === 1 ? 'map is' : 'maps are'} waiting for you.` : 'Nothing is waiting for you.'} ${count} maps are in matches.`, btn('Check again', () => void act(S.entries))),
    h('h2', {}, 'Waiting for a decision'), waiting.length ? h('div', { class: 'maps' }, waiting.map((r) => { const m = r.next!; return h('div', { class: 'card mapcard wait' }, look(m), h('div', { class: 'named' }, h('b', {}, m.name), r.now && pill('New version', 'gold')), h('small', {}, `By ${r.by}, ${day(r.at)}. ${facts(m)}.`), m.about && h('small', {}, m.about), saying === r.id ? why(r) : h('div', { class: 'row' }, accepts(r), btn('Reject', () => { saying = r.id; x.show(); }), test(m))); })) : h('p', { class: 'soft' }, 'Maps that players publish show up here.'),
    h('h2', {}, 'Accepted and built-in maps'), h('div', { class: 'maps' }, built.map((a) => h('div', { class: `card mapcard ${off.has(a.id) ? 'dim' : ''}` }, look(a), h('div', { class: 'named' }, h('b', {}, a.name), toggle(a.id, a.name, !off.has(a.id))))), playing.map((r) => h('div', { class: `card mapcard ${r.on ? '' : 'dim'}` }, look(r.now!), h('div', { class: 'named' }, h('b', {}, r.now!.name), toggle(r.id, r.now!.name, r.on)), h('small', {}, `${r.official ? 'Official map' : `By ${r.by}`}. ${facts(r.now!)}.`), h('div', { class: 'row' }, r.official ? btn(`Name ${r.by} as maker`, () => void act(() => S.setOfficial(r.id, false), `${r.now!.name} is a map by ${r.by} again.`)) : btn('Make official', () => void act(() => S.setOfficial(r.id, true), `${r.now!.name} is an official map now.`), { title: 'Shows it as one of the game\'s own maps, with nobody named as its maker' }))))),
    rejected.length > 0 && [h('h2', {}, 'Rejected'), h('div', { class: 'maps' }, rejected.map((r) => h('div', { class: 'card mapcard' }, look(r.next!), h('b', {}, r.next!.name), h('small', {}, `By ${r.by}, ${day(r.at)}. ${r.note || 'No reason given.'}`), h('div', { class: 'row' }, accepts(r), test(r.next!)))))]);
}

function playersPart(x: Ctx): Kid {
  const say = h('p', { class: 'soft', role: 'status' }, 'One moment.'), rows = h('tbody'), more = h('div', { class: 'row' }), search = h('input', { type: 'search', value: find, placeholder: 'Find a player', 'aria-label': 'Find a player', maxlength: 20, oninput: () => { clearTimeout(wait); wait = window.setTimeout(() => { find = search.value; from = 0; void load(); }, 250); } }); let wait = 0, asked = 0;
  const act = async (fn: () => Promise<unknown>, done = '') => { try { await fn(); if (done) toast(done); } catch (e) { told(e); } await load(); };
  const does = (p: S.Person): Kid => (p.id === me?.id ? h('small', { class: 'soft' }, 'This is you') : p.role === 'owner' ? null : h('div', { class: 'row' },
    btn(p.role === 'admin' ? 'Remove as admin' : 'Make admin', () => { if (confirm(p.role === 'admin' ? `Stop ${p.name} from being an admin?` : `Make ${p.name} an admin? They can then decide about maps and players, just like you.`)) void act(() => S.setPerson(p.id, { admin: p.role !== 'admin' }), p.role === 'admin' ? `${p.name} is no longer an admin.` : `${p.name} is an admin now.`); }),
    btn('New password', () => { if (confirm(`Give ${p.name} a new password? The old one stops working, and they are signed out.`)) void act(async () => { const r = await S.newPassword(p.id), box = h('dialog', { class: 'large secret', onclose: () => box.remove() }, h('h2', {}, `New password for ${r.name}`), h('p', {}, h('code', {}, r.password)), h('p', { class: 'soft' }, 'Send it to them. It is shown only this once, and they can change it under Club.'), btn('Done', () => box.close(), { class: 'go' })); document.body.append(box); box.showModal(); }); }),
    btn(p.blocked ? 'Unblock' : 'Block', () => { if (p.blocked || confirm(`Block ${p.name}? They are signed out and cannot sign in again until you unblock them.`)) void act(() => S.setPerson(p.id, { blocked: !p.blocked }), p.blocked ? `${p.name} can play again.` : `${p.name} is blocked.`); })));
  const load = async () => {
    const mine = ++asked; try {
      const { players, total } = await S.people(find, from); if (mine !== asked) return; say.textContent = total ? `${total} ${total === 1 ? 'player' : 'players'}${find ? ' found' : ''}` : 'Nobody is called that.';
      rows.replaceChildren(...players.map((p) => h('tr', { class: p.blocked ? 'dim' : '' }, h('td', {}, h('b', {}, p.name), ' ', p.role !== 'player' && pill('Admin', 'gold'), p.blocked && pill('Blocked', 'red')), h('td', {}, p.team || h('span', { class: 'soft' }, 'No career yet')), h('td', { class: 'n' }, p.maps), h('td', {}, day(p.made)), h('td', {}, day(p.seen)), h('td', {}, does(p)))));
      more.replaceChildren(...(total > PAGE ? [btn('Earlier', () => { from -= PAGE; void load(); }, { disabled: from <= 0 }), btn('Later', () => { from += PAGE; void load(); }, { disabled: from + PAGE >= total })] : []));
    } catch (e) { say.textContent = (e as Error).message; }
  };
  void load();
  return h('div', { class: 'maplist admin' }, top(x, 'Make someone an admin, help a player who forgot their password, or block one.'), h('section', { class: 'card' }, h('div', { class: 'row find' }, search, say), h('div', { class: 'accounts' }, h('table', {}, h('thead', {}, h('tr', {}, ['Player', 'Team', 'Maps', 'Joined', 'Last here', ''].map((t) => h('th', { class: t === 'Maps' ? 'n' : '' }, t)))), rows)), more));
}
