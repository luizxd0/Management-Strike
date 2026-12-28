// The Maps page: what is played in matches, the maps you made, and the page where admins decide about published maps.
import { ARENA, ARENAS, TRAINING, pool, problems, type ArenaDef } from './engine/maps.ts';
import { mark, type Entry } from './engine/share.ts';
import { oneFloor } from './engine/starters.ts';
import * as C from './engine/career.ts';
import * as S from './community.ts';
import { fitMap, forgetMap, mapImage, paintMap } from './mapart.ts';
import { edit, editing, editorPage } from './mapeditor.ts';
import { btn, h, head, toast, type Ctx, type Kid } from './ui.ts';

let admin = false, list: S.AdminList | null = null, asked = 0, saying = -1;
const picture = (a: ArenaDef) => fitMap(h('canvas', { width: 480, height: 300, 'aria-hidden': 'true' }), ARENA.has(a.id) ? mapImage(ARENA.get(a.id)!) : paintMap(a));
const pill = (text: string, kind = '') => h('span', { class: `pill ${kind}` }, text), told = (e: unknown) => toast(e instanceof Error ? e.message : 'That did not work.');
/** The whole map, as large as the window allows. */
const large = (a: ArenaDef) => { const c = paintMap(a); c.setAttribute('aria-label', a.name); const box = h('dialog', { class: 'large', onclick: () => box.close(), onclose: () => box.remove() }, c, h('p', {}, a.name, h('small', { class: 'soft' }, ' Click to close.'))); document.body.append(box); box.showModal(); };
const look = (a: ArenaDef) => h('button', { type: 'button', class: 'look', title: 'See it large', 'aria-label': `See ${a.name} large`, onclick: () => large(a) }, picture(a));

/** Where one of your maps stands: a word for it, what that means, and what you can do. */
function standing(m: C.OwnMap): { pill: Node; text: string; can?: 'publish' | 'withdraw' } {
  const bad = problems(m)[0], s = m.key ? S.sent.get(m.key) : undefined; if (bad) return { pill: pill('Not ready'), text: bad };
  if (!S.server.on) return { pill: pill('Training'), text: 'You can train on it in Tactics.' };
  if (!s) return { pill: pill('Training'), text: 'Only you can see it, to train on in Tactics. Publish it to have it in matches.', can: 'publish' };
  const now = mark(m), old = s.mark ? ' The earlier version stays in matches.' : ' Until then you can train on it.';
  if (s.state === 'waiting') return { pill: pill('Waiting', 'gold'), text: `An admin will look at it.${old}${s.sent !== now ? ' You have changed it since.' : ''}`, can: s.sent !== now ? 'publish' : 'withdraw' };
  if (s.state === 'rejected') return { pill: pill('Rejected', 'red'), text: `${s.note || 'An admin turned it down.'} You can still train on it.${s.sent === now ? ' Change it to publish it again.' : ''}`, can: s.sent === now ? undefined : 'publish' };
  if (s.mark !== now) return { pill: pill('Changed', 'gold'), text: 'The version an admin accepted is in matches. Publish again to replace it.', can: 'publish' };
  return s.on ? { pill: pill('In matches', 'green'), text: 'Every player can get it in matches.' } : { pill: pill('Switched off'), text: 'It was accepted, but an admin switched it off. You can train on it.' };
}

export function mapsPage(x: Ctx): Kid {
  if (editing()) return editorPage(x); if (admin) return adminPage(x);
  const { c } = x, own = new Set(c.custom.map((m) => m.id)), start = (a: ArenaDef) => { edit(a, true); x.show(); }, copy = (a: ArenaDef) => start(copied(c, a));
  // Opening the page asks the server how things stand, and shows it if anything is different.
  if (Date.now() - asked > 4000) { asked = Date.now(); const was = state(c); void S.refresh(c).then(() => { asked = Date.now(); if (state(c) !== was && document.querySelector('.maplist')) x.show(); }).catch(() => {}); }
  const act = async (fn: () => Promise<unknown>, done: string) => { try { await fn(); await S.refresh(c); toast(done); } catch (e) { told(e); } x.save(); asked = Date.now(); x.show(); };
  const others = pool().filter((a) => !own.has(a.id)), off = ARENAS.filter((a) => !a.custom && TRAINING.has(a.id));
  return h('div', { class: 'maplist' }, head('Maps', 'Matches are played on the maps below. Your own maps are for training, until an admin accepts them.', btn('New map', () => start(oneFloor(`map:${c.nextId++}`)), { class: 'go' }), S.server.on && btn('Admin', () => { admin = true; list = null; x.show(); })),
    h('h2', {}, 'In matches'), h('div', { class: 'maps' }, others.map((a) => h('div', { class: 'card mapcard' }, look(a), h('b', {}, a.name), h('small', {}, 'by' in a ? `Made by ${a.by}` : 'Original map'), h('div', { class: 'row' }, btn('Copy and edit', () => copy(a)))))),
    off.length > 0 && [h('h2', {}, 'Switched off by an admin'), h('p', { class: 'soft' }, 'Not in matches now. You can still train on them.'), h('div', { class: 'maps' }, off.map((a) => h('div', { class: 'card mapcard dim' }, look(a), h('b', {}, a.name), h('div', { class: 'row' }, btn('Copy and edit', () => copy(a))))))],
    h('h2', {}, 'Your maps'), c.custom.length ? h('div', { class: 'maps' }, c.custom.map((m) => {
      const s = standing(m), again = m.key && S.sent.has(m.key);
      return h('div', { class: 'card mapcard mine' }, look(m), h('div', { class: 'named' }, h('b', {}, m.name), s.pill), h('small', {}, s.text), h('div', { class: 'row' }, btn('Edit', () => { edit(m); x.show(); }),
        s.can === 'publish' && btn(again ? 'Publish again' : 'Publish', () => { if (confirm(`Send ${m.name} to the admins? If they accept it, every player gets it, with your team name (${C.mine(c).name}) on it.`)) void act(() => S.publish(c, m), `${m.name} is waiting for an admin.`); }, { class: 'go' }),
        s.can === 'withdraw' && btn('Take back', () => void act(() => S.withdraw(m), `${m.name} is yours alone again.`)), btn('Copy', () => copy(m)),
        btn('Delete', () => { if (!confirm(`Delete ${m.name} and its tactics?`)) return; if (s.can === 'withdraw') void S.withdraw(m).catch(() => {}); C.deleteMap(c, m.id); forgetMap(m.id); x.save(); x.show(); })));
    })) : h('p', { class: 'soft' }, 'None yet. Start a new one, or copy a map from above and change it.'));
}
/** Everything the page shows that the server decides. */
const state = (c: C.Career) => JSON.stringify([S.server.on, [...S.sent.values()], ARENAS.map((a) => a.id), [...TRAINING], c.custom.length]);
/** A copy of a map to change, as a new map of your own. */
const copied = (c: C.Career, a: ArenaDef): C.OwnMap => { const { key: _k, pub: _p, by: _b, mark: _m, ...d } = a as C.OwnMap & { by?: string; mark?: string }; return { ...d, id: `map:${c.nextId++}`, name: `${a.name} copy`.slice(0, 24), custom: true, ...(!a.custom && { tuned: true }) }; };

function adminPage(x: Ctx): Kid {
  const { c } = x, leave = btn('Back to maps', () => { admin = false; saying = -1; asked = 0; x.show(); });
  if (!S.isAdmin()) {
    const word = h('input', { type: 'password', id: 'adminword', autocomplete: 'current-password', required: true }), say = h('p', { class: 'warn', role: 'alert' });
    return h('div', { class: 'maplist' }, head('Map admin', 'Accept or reject the maps players publish, and switch maps on and off.', leave), h('form', { class: 'card signin', onsubmit: async (e: Event) => { e.preventDefault(); try { await S.login(word.value); x.show(); } catch (e) { say.textContent = (e as Error).message; word.select(); } } }, h('label', { class: 'field', for: 'adminword' }, 'Admin password', word), say, h('button', { type: 'submit', class: 'go' }, 'Sign in'), h('small', { class: 'soft' }, 'Whoever runs the game server finds it in the file data/admin-password.txt.')));
  }
  const act = async (fn: () => Promise<S.AdminList>, done = '') => { try { list = await fn(); saying = -1; await S.refresh(c); x.save(); if (done) toast(done); } catch (e) { told(e); } if (admin) x.show(); };
  if (!list) { void act(S.entries); return h('div', { class: 'maplist' }, head('Map admin', 'One moment.', leave)); }
  const rows = list.rows, waiting = rows.filter((r) => r.state === 'waiting').sort((a, b) => a.at - b.at), rejected = rows.filter((r) => r.state === 'rejected' && r.next).sort((a, b) => b.at - a.at), playing = rows.filter((r) => r.now), built = ARENAS.filter((a) => !a.custom), off = new Set(list.off), count = built.length - off.size + playing.filter((r) => r.on).length;
  const facts = (m: ArenaDef) => `${m.w ?? 64} x ${m.h ?? 40}, ${1 + +!!m.under + +!!m.upper} ${m.under || m.upper ? 'floors' : 'floor'}`, day = (t: number) => new Date(t).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' });
  const test = (m: ArenaDef) => btn('Try it', () => { const own = copied(c, m); C.saveMap(c, { ...own, name: m.name }); x.save(); toast('Copied to your maps. You can train on it in Tactics, or open it in the editor.'); }, { title: 'Copies it to your own maps, to train on it or look at it in the editor' });
  const why = (r: Entry) => { const t = h('input', { maxlength: 200, placeholder: 'What should the player change?' }); requestAnimationFrame(() => t.focus()); return h('form', { class: 'why', onsubmit: (e: Event) => { e.preventDefault(); void act(() => S.decide(r.id, false, t.value), `${r.next!.name} was rejected.`); } }, h('label', { class: 'field' }, 'Reason, for the player to read', t), h('div', { class: 'row' }, h('button', { type: 'submit', class: 'go' }, 'Reject it'), btn('Cancel', () => { saying = -1; x.show(); }))); };
  const toggle = (id: number | string, name: string, on: boolean) => h('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': on, 'aria-label': `${name} in matches`, disabled: on && count <= 3, title: on && count <= 3 ? 'At least three maps have to stay on' : undefined, onclick: () => void act(() => S.turn(id, !on), `${name} is ${on ? 'out of' : 'in'} matches.`) }, h('i'), on ? 'On' : 'Off');
  return h('div', { class: 'maplist admin' }, head('Map admin', `${waiting.length ? `${waiting.length} ${waiting.length === 1 ? 'map is' : 'maps are'} waiting for you.` : 'Nothing is waiting for you.'} ${count} maps are in matches.`, btn('Check again', () => void act(S.entries)), btn('Sign out', () => void S.logout().catch(() => {}).then(() => { list = null; x.show(); })), leave),
    h('h2', {}, 'Waiting for a decision'), waiting.length ? h('div', { class: 'maps' }, waiting.map((r) => { const m = r.next!; return h('div', { class: 'card mapcard wait' }, look(m), h('div', { class: 'named' }, h('b', {}, m.name), r.now && pill('New version', 'gold')), h('small', {}, `By ${r.by}, ${day(r.at)}. ${facts(m)}.`), m.about && h('small', {}, m.about), saying === r.id ? why(r) : h('div', { class: 'row' }, btn('Accept', () => void act(() => S.decide(r.id, true), `${m.name} is in matches now.`), { class: 'go' }), btn('Reject', () => { saying = r.id; x.show(); }), test(m))); })) : h('p', { class: 'soft' }, 'Maps that players publish show up here.'),
    h('h2', {}, 'Accepted and built-in maps'), h('div', { class: 'maps' }, built.map((a) => h('div', { class: `card mapcard ${off.has(a.id) ? 'dim' : ''}` }, look(a), h('div', { class: 'named' }, h('b', {}, a.name), toggle(a.id, a.name, !off.has(a.id))), h('small', {}, 'Original map'))), playing.map((r) => h('div', { class: `card mapcard ${r.on ? '' : 'dim'}` }, look(r.now!), h('div', { class: 'named' }, h('b', {}, r.now!.name), toggle(r.id, r.now!.name, r.on)), h('small', {}, `By ${r.by}. ${facts(r.now!)}.`)))),
    rejected.length > 0 && [h('h2', {}, 'Rejected'), h('div', { class: 'maps' }, rejected.map((r) => h('div', { class: 'card mapcard' }, look(r.next!), h('b', {}, r.next!.name), h('small', {}, `By ${r.by}, ${day(r.at)}. ${r.note || 'No reason given.'}`), h('div', { class: 'row' }, btn('Accept after all', () => void act(() => S.decide(r.id, true), `${r.next!.name} is in matches now.`)), test(r.next!)))))]);
}
