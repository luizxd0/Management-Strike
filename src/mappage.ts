// The Maps page: what is played in matches, and the maps you made.
import { ARENA, ARENAS, TRAINING, isArenaDef, pool, problems, type ArenaDef } from './engine/maps.ts';
import { mark } from './engine/share.ts';
import { me } from './account.ts';
import { oneFloor } from './engine/starters.ts';
import * as C from './engine/career.ts';
import * as S from './community.ts';
import { fitMap, forgetMap, mapImage, paintMap } from './mapart.ts';
import { edit, editing, editorPage } from './mapeditor.ts';
import { btn, h, head, toast, type Ctx, type Kid } from './ui.ts';

let asked = 0;
const picture = (a: ArenaDef) => fitMap(h('canvas', { width: 480, height: 300, 'aria-hidden': 'true' }), ARENA.has(a.id) ? mapImage(ARENA.get(a.id)!) : paintMap(a));
export const pill = (text: string, kind = '') => h('span', { class: `pill ${kind}` }, text), told = (e: unknown) => toast(e instanceof Error ? e.message : 'That did not work.');
/** The whole map, as large as the window allows. */
const large = (a: ArenaDef) => { const c = paintMap(a); c.setAttribute('aria-label', a.name); const box = h('dialog', { class: 'large', onclick: () => box.close(), onclose: () => box.remove() }, c, h('p', {}, a.name, h('small', { class: 'soft' }, ' Click to close.'))); document.body.append(box); box.showModal(); };
export const look = (a: ArenaDef) => h('button', { type: 'button', class: 'look', title: 'See it large', 'aria-label': `See ${a.name} large`, onclick: () => large(a) }, picture(a));

/** Where one of your maps stands: a word for it, what that means, and what you can do. */
function standing(m: C.OwnMap): { pill: Node; text: string; can?: 'publish' | 'withdraw' } {
  const bad = problems(m)[0], s = m.key ? S.sent.get(m.key) : undefined; if (bad) return { pill: pill('Not ready'), text: bad };
  if (!s) return { pill: pill('Training'), text: 'Only you can see it, to train on in Tactics. Publish it to have it in matches.', can: 'publish' };
  const now = mark(m), old = s.mark ? ' The earlier version stays in matches.' : ' Until then you can train on it.';
  if (s.state === 'waiting') return { pill: pill('Waiting', 'gold'), text: `An admin will look at it.${old}${s.sent !== now ? ' You have changed it since.' : ''}`, can: s.sent !== now ? 'publish' : 'withdraw' };
  if (s.state === 'rejected') return { pill: pill('Rejected', 'red'), text: `${s.note || 'An admin turned it down.'} You can still train on it.${s.sent === now ? ' Change it to publish it again.' : ''}`, can: s.sent === now ? undefined : 'publish' };
  if (s.mark !== now) return { pill: pill('Changed', 'gold'), text: 'The version an admin accepted is in matches. Publish again to replace it.', can: 'publish' };
  return s.on ? { pill: pill('In matches', 'green'), text: 'Every player can get it in matches.' } : { pill: pill('Switched off'), text: 'It was accepted, but an admin switched it off. You can train on it.' };
}

function downloadMap(m: C.OwnMap) {
  const { key, pub, ...map } = m;
  const url = URL.createObjectURL(new Blob([JSON.stringify(map)], { type: 'application/json' }));
  const base = m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'map';
  h('a', { href: url, download: base + '.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function mapsPage(x: Ctx): Kid {
  if (editing()) return editorPage(x);
  const { c } = x, own = new Set(c.custom.map((m) => m.id)), start = (a: ArenaDef) => { edit(a, true); x.show(); }, copy = (a: ArenaDef) => start(copied(c, a));
  // Opening the page asks the server how things stand, and shows it if anything is different.
  if (Date.now() - asked > 4000) { asked = Date.now(); const was = state(c); void S.refresh(c).then(() => { asked = Date.now(); if (state(c) !== was && document.querySelector('.maplist')) x.show(); }).catch(() => {}); }
  const act = async (fn: () => Promise<unknown>, done: string) => { try { await fn(); await S.refresh(c); toast(done); } catch (e) { told(e); } x.save(); asked = Date.now(); x.show(); };
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Map file', onchange: async () => {
    const f = file.files?.[0]; file.value = '';
    if (!f) return;
    try {
      const raw = f.size < 2e6 && JSON.parse(await f.text());
      if (!isArenaDef(raw)) return toast('That file is not a map from this game.');
      const name = raw.name.trim().slice(0, 24) || 'Map';
      C.saveMap(c, { ...copied(c, raw), name }); x.save(); toast(name + ' is in your maps now.'); x.show();
    } catch { toast('That file could not be read.'); }
  } });
  const others = pool().filter((a) => !own.has(a.id)), off = ARENAS.filter((a) => !a.custom && TRAINING.has(a.id));
  return h('div', { class: 'maplist' }, head('Maps', 'Matches are played on the maps below. Your own maps are for training, until an admin accepts them.', file, btn('Load from file', () => file.click()), btn('New map', () => start(oneFloor(`map:${c.nextId++}`)), { class: 'go' })),
    h('h2', {}, 'In matches'), h('div', { class: 'maps' }, others.map((a) => h('div', { class: 'card mapcard' }, look(a), h('b', {}, a.name), 'by' in a && h('small', {}, `Made by ${a.by}`), h('div', { class: 'row' }, btn('Copy and edit', () => copy(a)))))),
    off.length > 0 && [h('h2', {}, 'Switched off by an admin'), h('p', { class: 'soft' }, 'Not in matches now. You can still train on them.'), h('div', { class: 'maps' }, off.map((a) => h('div', { class: 'card mapcard dim' }, look(a), h('b', {}, a.name), h('div', { class: 'row' }, btn('Copy and edit', () => copy(a))))))],
    h('h2', {}, 'Your maps'), c.custom.length ? h('div', { class: 'maps' }, c.custom.map((m) => {
      const s = standing(m), again = m.key && S.sent.has(m.key);
      return h('div', { class: 'card mapcard mine' }, look(m), h('div', { class: 'named' }, h('b', {}, m.name), s.pill), h('small', {}, s.text), h('div', { class: 'row' }, btn('Edit', () => { edit(m); x.show(); }),
        s.can === 'publish' && btn(again ? 'Publish again' : 'Publish', () => { if (confirm(`Send ${m.name} to the admins? If they accept it, every player gets it, with your player name (${me?.name}) on it.`)) void act(() => S.publish(m), `${m.name} is waiting for an admin.`); }, { class: 'go' }),
        s.can === 'withdraw' && btn('Take back', () => void act(() => S.withdraw(m), `${m.name} is yours alone again.`)), btn('Copy', () => copy(m)), btn('Save as file', () => downloadMap(m)),
        btn('Delete', () => { if (!confirm(`Delete ${m.name} and its tactics?`)) return; if (s.can === 'withdraw') void S.withdraw(m).catch(() => {}); C.deleteMap(c, m.id); forgetMap(m.id); x.save(); x.show(); })));
    })) : h('p', { class: 'soft' }, 'None yet. Start a new one, or copy a map from above and change it.'));
}
/** Everything the page shows that the server decides. */
const state = (c: C.Career) => JSON.stringify([[...S.sent.values()], ARENAS.map((a) => a.id), [...TRAINING], c.custom.length]);
/** A copy of a map to change, as a new map of your own. */
export const copied = (c: C.Career, a: ArenaDef): C.OwnMap => { const { key: _k, pub: _p, by: _b, mark: _m, ...d } = a as C.OwnMap & { by?: string; mark?: string }; return { ...d, id: `map:${c.nextId++}`, name: `${a.name} copy`.slice(0, 24), custom: true, ...(!a.custom && { tuned: true }) }; };
