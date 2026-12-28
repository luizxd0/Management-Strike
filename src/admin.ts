// The Admin page, for admins only: decide about published maps, switch maps on and off, and look after players.
import { LOCALE, local, tr } from './i18n.ts';
import { ARENAS, BUILT, type ArenaDef } from './engine/maps.ts';
import type { Entry } from './engine/share.ts';
import * as C from './engine/career.ts';
import { me } from './account.ts';
import { forget, push } from './cloud.ts';
import * as S from './community.ts';
import { copied, gone, look, pill, told } from './mappage.ts';
import { editLive } from './mapeditor.ts';
import { btn, h, head, toast, type Ctx, type Kid } from './ui.ts';

let tab: 'Maps' | 'Players' = 'Maps', list: S.AdminList | null = null, saying = -1, find = '', from = 0;
const day = (t: number) => new Date(t).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }), here = () => !!document.querySelector('.maplist.admin'), PAGE = 50;
const top = (x: Ctx, sub: Kid, ...right: Kid[]) => [head(tr('Admin'), sub, right), h('div', { class: 'row doors' }, (['Maps', 'Players'] as const).map((t) => btn(t === 'Maps' ? tr('Published maps') : tr('Players'), () => { tab = t; list = null; x.show(); }, { 'aria-pressed': t === tab })))];
/** Forget what was on screen, so opening the page looks at how things are now. */
export const adminAgain = () => { list = null; saying = -1; };
export const adminPage = (x: Ctx): Kid => (tab === 'Maps' ? mapsPart(x) : playersPart(x));

function mapsPart(x: Ctx): Kid {
  const { c } = x, act = async (fn: () => Promise<S.AdminList>, done = '') => { try { list = await fn(); saying = -1; await S.refresh(c); x.save(); if (done) toast(done); } catch (e) { told(e); if (!list) return; try { list = await S.entries(); } catch { /* shown as it was */ } } if (here() && tab === 'Maps') x.show(); };
  if (!list) { void act(S.entries); return h('div', { class: 'maplist admin' }, top(x, tr('One moment.'), btn(tr('Check again'), () => void act(S.entries)))); }
  const rows = list.rows, waiting = rows.filter((r) => r.state === 'waiting').sort((a, b) => a.at - b.at), rejected = rows.filter((r) => r.state === 'rejected' && r.next).sort((a, b) => b.at - a.at), playing = rows.filter((r) => r.now), built = ARENAS.filter((a) => !a.custom), off = new Set(list.off), count = built.filter((a) => !off.has(a.id)).length + playing.filter((r) => r.on).length;
  const facts = (m: ArenaDef) => m.under || m.upper ? tr`${m.w ?? 64} x ${m.h ?? 40}, ${1 + +!!m.under + +!!m.upper} floors` : tr`${m.w ?? 64} x ${m.h ?? 40}, one floor`;
  const test = (m: ArenaDef) => btn(tr('Try it'), () => { const own = copied(c, m); C.saveMap(c, { ...own, name: m.name }); x.save(); toast(tr('Copied to your maps. You can train on it in Tactics, or open it in the editor.')); }, { title: tr('Copies it to your own maps, to train on it or look at it in the editor') });
  const why = (r: Entry) => { const t = h('input', { maxlength: 200, placeholder: tr('What should the player change?') }); requestAnimationFrame(() => t.focus()); return h('form', { class: 'why', onsubmit: (e: Event) => { e.preventDefault(); void act(() => S.reject(r, t.value), tr`${r.next!.name} was rejected.`); } }, h('label', { class: 'field' }, tr('Reason, for the player to read'), t), h('div', { class: 'row' }, h('button', { type: 'submit', class: 'go' }, tr('Reject it')), btn(tr('Cancel'), () => { saying = -1; x.show(); }))); };
  const accepts = (r: Entry) => [btn(tr`Accept from ${r.by}`, () => void act(() => S.accept(r, false), tr`${r.next!.name} is in matches now.`), { class: 'go', title: tr`Every player gets it, with ${r.by} named as its maker` }), btn(tr('Accept as official'), () => void act(() => S.accept(r, true), tr`${r.next!.name} is an official map now.`), { title: tr('Every player gets it as one of the game\'s own maps, with nobody named as its maker') })];
  const toggle = (id: number | string, name: string, on: boolean) => h('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': on, 'aria-label': tr`${name} in matches`, disabled: on && count <= 3, title: on && count <= 3 ? tr('At least three maps have to stay on') : undefined, onclick: () => void act(() => S.turn(id, !on), on ? tr`${name} is out of matches.` : tr`${name} is in matches.`) }, h('i'), on ? tr('On') : tr('Off'));
  const altered = new Map(list.altered.map((q) => [q.id, q])), lost = BUILT.filter((a) => altered.get(a.id)?.gone);
  const change = (a: ArenaDef, id: number | string) => btn(tr('Edit'), () => { editLive(a, id); x.show('Maps'); }, { 'aria-label': tr`Edit ${a.name}`, title: tr('Changes this map for every player') });
  const drop = (id: number | string, name: string, on: boolean) => btn(tr('Delete'), () => { if (confirm(gone(name, typeof id === 'string'))) void act(() => S.remove(id), tr`${name} is deleted.`); }, { 'aria-label': tr`Delete ${name}`, disabled: on && count <= 3, title: on && count <= 3 ? tr('At least three maps have to stay in matches') : undefined });
  const erase = (id: number | string, name: string) => btn(tr('Delete for good'), () => { if (confirm(tr`Delete ${name} for good? Nobody can bring it back after this. Matches played on it can never be watched again.`)) void act(() => S.erase(id), tr`${name} is deleted for good.`); }, { 'aria-label': tr`Delete ${name} for good` });
  return h('div', { class: 'maplist admin' }, top(x, `${waiting.length > 1 ? tr`${waiting.length} maps are waiting for you.` : waiting.length ? tr('One map is waiting for you.') : tr('Nothing is waiting for you.')} ${tr`${count} maps are in matches.`}`, btn(tr('Check again'), () => void act(S.entries))),
    h('h2', {}, tr('Waiting for a decision')), waiting.length ? h('div', { class: 'maps' }, waiting.map((r) => { const m = r.next!; return h('div', { class: 'card mapcard wait' }, look(m), h('div', { class: 'named' }, h('b', {}, m.name), r.now && pill(tr('New version'), 'gold')), h('small', {}, tr`By ${r.by}, ${day(r.at)}. ${facts(m)}.`), m.about && h('small', {}, local(m.about)), saying === r.id ? why(r) : h('div', { class: 'row' }, accepts(r), btn(tr('Reject'), () => { saying = r.id; x.show(); }), test(m))); })) : h('p', { class: 'soft' }, tr('Maps that players publish show up here.')),
    h('h2', {}, tr('Accepted and built-in maps')), h('div', { class: 'maps' }, built.map((a) => h('div', { class: `card mapcard ${off.has(a.id) ? 'dim' : ''}` }, look(a), h('div', { class: 'named' }, h('b', {}, a.name), toggle(a.id, a.name, !off.has(a.id))), h('div', { class: 'row' }, change(a, a.id), drop(a.id, a.name, !off.has(a.id)), altered.get(a.id)?.map && btn(tr('Back to original'), () => { if (confirm(tr`Undo everything admins changed about ${a.name}?`)) void act(() => S.restore(a.id, true), tr`${a.name} is as it came with the game.`); })))), playing.map((r) => h('div', { class: `card mapcard ${r.on ? '' : 'dim'}` }, look(r.now!), h('div', { class: 'named' }, h('b', {}, r.now!.name), toggle(r.id, r.now!.name, r.on)), !r.official && h('small', {}, tr`By ${r.by}. ${facts(r.now!)}.`), h('div', { class: 'row' }, r.official && change(r.now!, r.id), !r.official && btn(tr('Make official'), () => void act(() => S.makeOfficial(r.id), tr`${r.now!.name} is an official map now.`), { title: tr('Shows it as one of the game\'s own maps, with nobody named as its maker') }), drop(r.id, r.now!.name, r.on))))),
    lost.length > 0 && [h('h2', {}, tr('Deleted')), h('div', { class: 'maps' }, lost.map((a) => { const m = { ...(altered.get(a.id)?.map ?? a), id: `gone:${a.id}` }; return h('div', { class: 'card mapcard dim' }, look(m), h('b', {}, m.name), h('div', { class: 'row' }, btn(tr('Bring back'), () => void act(() => S.restore(a.id), tr`${m.name} is back in matches.`), { class: 'go' }), erase(a.id, m.name))); }))],
    rejected.length > 0 && [h('h2', {}, tr('Rejected')), h('div', { class: 'maps' }, rejected.map((r) => h('div', { class: 'card mapcard' }, look(r.next!), h('b', {}, r.next!.name), h('small', {}, tr`By ${r.by}, ${day(r.at)}. ${local(r.note) || tr('No reason given.')}`), h('div', { class: 'row' }, accepts(r), test(r.next!), erase(r.id, r.next!.name)))))]);
}

function playersPart(x: Ctx): Kid {
  const say = h('p', { class: 'soft', role: 'status' }, tr('One moment.')), rows = h('tbody'), more = h('div', { class: 'row' }), search = h('input', { type: 'search', value: find, placeholder: tr('Find a player'), 'aria-label': tr('Find a player'), maxlength: 20, oninput: () => { clearTimeout(wait); wait = window.setTimeout(() => { find = search.value; from = 0; void load(); }, 250); } }); let wait = 0, asked = 0;
  const act = async (fn: () => Promise<unknown>, done = '') => { try { await fn(); if (done) toast(done); } catch (e) { told(e); } await load(); };
  const does = (p: S.Person): Kid => (p.id === me?.id ? h('small', { class: 'soft' }, tr('This is you')) : p.role === 'owner' ? null : h('div', { class: 'row' },
    btn(p.role === 'admin' ? tr('Remove as admin') : tr('Make admin'), () => { if (confirm(p.role === 'admin' ? tr`Stop ${p.name} from being an admin?` : tr`Make ${p.name} an admin? They can then decide about maps and players, just like you.`)) void act(() => S.setPerson(p.id, { admin: p.role !== 'admin' }), p.role === 'admin' ? tr`${p.name} is no longer an admin.` : tr`${p.name} is an admin now.`); }),
    btn(tr('New password'), () => { if (confirm(tr`Give ${p.name} a new password? The old one stops working, and they are signed out.`)) void act(async () => { const r = await S.newPassword(p.id), box = h('dialog', { class: 'large secret', onclose: () => box.remove() }, h('h2', {}, tr`New password for ${r.name}`), h('p', {}, h('code', {}, r.password)), h('p', { class: 'soft' }, tr('Send it to them. It is shown only this once, and they can change it under Settings.')), btn(tr('Done'), () => box.close(), { class: 'go' })); document.body.append(box); box.showModal(); }); }),
    btn(p.blocked ? tr('Unblock') : tr('Block'), () => { if (p.blocked || confirm(tr`Block ${p.name}? They are signed out and cannot sign in again until you unblock them.`)) void act(() => S.setPerson(p.id, { blocked: !p.blocked }), p.blocked ? tr`${p.name} can play again.` : tr`${p.name} is blocked.`); })));
  const load = async () => {
    const mine = ++asked; try {
      const { players, total } = await S.people(find, from); if (mine !== asked) return; say.textContent = total ? (total === 1 ? tr('One player') : tr`${total} players`) : tr('Nobody is called that.');
      rows.replaceChildren(...players.map((p) => h('tr', { class: p.blocked ? 'dim' : '' }, h('td', {}, h('b', {}, p.name), ' ', p.role !== 'player' && pill(tr('Admin'), 'gold'), p.blocked && pill(tr('Blocked'), 'red')), h('td', {}, p.team || h('span', { class: 'soft' }, tr('No career yet'))), h('td', { class: 'n' }, p.maps), h('td', {}, day(p.made)), h('td', {}, day(p.seen)), h('td', {}, does(p)))));
      more.replaceChildren(...(total > PAGE ? [btn(tr('Earlier'), () => { from -= PAGE; void load(); }, { disabled: from <= 0 }), btn(tr('Later'), () => { from += PAGE; void load(); }, { disabled: from + PAGE >= total })] : []));
    } catch (e) { say.textContent = (e as Error).message; }
  };
  void load();
  const wipe = h('section', { class: 'card', hidden: true }, h('h2', {}, tr('Wipe the game')), h('p', { class: 'soft' }, tr('Deletes every other account, and all squads, matches, rankings, tactics and player maps. Your account and the official maps stay.')), h('div', { class: 'row wipe' }, btn(tr('Wipe the game'), askWipe)));
  void S.people(me?.name ?? '', 0).then((r) => { wipe.hidden = !r.players.some((p) => p.id === me?.id && p.role === 'owner'); }, () => {});
  return h('div', { class: 'maplist admin' }, top(x, tr('Make someone an admin, help a player who forgot their password, or block one.')), h('section', { class: 'card' }, h('div', { class: 'row find' }, search, say), h('div', { class: 'accounts' }, h('table', {}, h('thead', {}, h('tr', {}, [tr('Player'), tr('Team'), tr('Maps'), tr('Joined'), tr('Last here'), ''].map((t) => h('th', { class: t === tr('Maps') ? 'n' : '' }, t)))), rows)), more), wipe);
}
/** Wiping cannot be undone in the game, so it takes the password and a typed word. */
function askWipe() {
  const pass = h('input', { type: 'password', autocomplete: 'current-password', required: true, maxlength: 200 }), word = h('input', { required: true, autocomplete: 'off', spellcheck: 'false', maxlength: 10 }), say = h('p', { class: 'warn', role: 'alert' }), go = h('button', { type: 'submit', class: 'go' }, tr('Delete everything'));
  const box = h('dialog', { class: 'large secret', onclose: () => box.remove() }, h('h2', {}, tr('Wipe the game?')),
    h('ul', {}, h('li', {}, tr('All other accounts are deleted, admins too.')), h('li', {}, tr('All squads, matches, rankings and money are deleted, yours too.')), h('li', {}, tr('Your practice career, tactics and own maps are deleted.')), h('li', {}, tr('All player maps are deleted. Official maps stay.')), h('li', {}, tr('Your account stays, and you create a new squad.'))),
    h('p', { class: 'soft' }, tr('The server saves a backup first, but the game itself cannot undo this.')),
    h('form', { class: 'signin', onsubmit: async (e: Event) => {
      e.preventDefault(); if (go.disabled) return; if (word.value.trim().toUpperCase() !== tr('WIPE')) { say.textContent = tr('Type WIPE to confirm.'); return; } go.disabled = true; say.textContent = '';
      try { await push(); await S.wipe(pass.value); forget(); location.reload(); } catch (e) { say.textContent = (e as Error).message; go.disabled = false; }
    } }, h('label', { class: 'field' }, tr('Your password'), pass), h('label', { class: 'field' }, tr('Type WIPE to confirm'), word), say, h('div', { class: 'row' }, go, btn(tr('Cancel'), () => box.close()))));
  document.body.append(box); box.showModal();
}
