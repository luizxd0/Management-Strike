// The Maps page: what is played in matches, and the maps you made.
import { local, tr } from './i18n.ts';
import { ARENA, ARENAS, TRAINING, pool, problems, type ArenaDef } from './engine/maps.ts';
import { mark } from './engine/share.ts';
import { me } from './account.ts';
import { oneFloor } from './engine/starters.ts';
import * as C from './engine/career.ts';
import * as S from './community.ts';
import { fitMap, forgetMap, mapImage, paintMap } from './mapart.ts';
import { edit, editLive, editing, editorPage } from './mapeditor.ts';
import { btn, h, head, toast, type Ctx, type Kid } from './ui.ts';

let asked = 0, lifted = false;
const picture = (a: ArenaDef) => fitMap(h('canvas', { width: 480, height: 300, 'aria-hidden': 'true' }), ARENA.has(a.id) ? mapImage(ARENA.get(a.id)!) : paintMap(a));
export const pill = (text: string, kind = '') => h('span', { class: `pill ${kind}` }, text), told = (e: unknown) => toast(e instanceof Error ? e.message : tr('That did not work.'));
/** The whole map, as large as the window allows. */
const large = (a: ArenaDef) => { const c = paintMap(a); c.setAttribute('aria-label', a.name); const box = h('dialog', { class: 'large', onclick: () => box.close(), onclose: () => box.remove() }, c, h('p', {}, a.name, h('small', { class: 'soft' }, tr(' Click to close.')))); document.body.append(box); box.showModal(); };
export const look = (a: ArenaDef) => h('button', { type: 'button', class: 'look', title: tr('See it large'), 'aria-label': tr`See ${a.name} large`, onclick: () => large(a) }, picture(a));

/** Where one of your maps stands: a word for it, what that means, and what you can do. */
function standing(m: C.OwnMap): { pill: Node; text: string; can?: 'publish' | 'withdraw' } {
  const bad = problems(m)[0], s = m.key ? S.sent.get(m.key) : undefined; if (bad) return { pill: pill(tr('Not ready')), text: local(bad) };
  if (!s) return { pill: pill(tr('Training')), text: tr('Only you can see it, to train on in Tactics. Publish it to have it in matches.'), can: 'publish' };
  const now = mark(m), old = s.mark ? tr(' The earlier version stays in matches.') : tr(' Until then you can train on it.');
  if (s.state === 'waiting') return { pill: pill(tr('Waiting'), 'gold'), text: tr`An admin will look at it.${old}${s.sent !== now ? tr(' You have changed it since.') : ''}`, can: s.sent !== now ? 'publish' : 'withdraw' };
  if (s.state === 'rejected') return { pill: pill(tr('Rejected'), 'red'), text: tr`${local(s.note) || tr('An admin turned it down.')} You can still train on it.${s.sent === now ? tr(' Change it to publish it again.') : ''}`, can: s.sent === now ? undefined : 'publish' };
  if (s.mark !== now) return { pill: pill(tr('Changed'), 'gold'), text: tr('The version an admin accepted is in matches. Publish again to replace it.'), can: 'publish' };
  return s.on ? { pill: pill(tr('In matches'), 'green'), text: tr('Every player can get it in matches.') } : { pill: pill(tr('Switched off')), text: tr('It was accepted, but an admin switched it off. You can train on it.') };
}

function downloadMap(m: C.OwnMap) {
  const { key, pub, twin, ...map } = m;
  const url = URL.createObjectURL(new Blob([JSON.stringify(map)], { type: 'application/json' }));
  const base = m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'map';
  h('a', { href: url, download: base + '.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Lets admins put the cards in another order: with the mouse by any part of a card, by touch or with the arrow keys by its grip. */
function sortable(grid: HTMLElement, done: (ids: string[]) => Promise<unknown>) {
  const cards = () => [...grid.children] as HTMLElement[], ids = () => cards().map((e) => e.dataset.id!), order = (l: string[]) => grid.append(...l.map((id) => cards().find((e) => e.dataset.id === id)!));
  const save = (was: string[]) => { if (ids().join() === was.join()) { lifted = false; return Promise.resolve(); } lifted = true; return done(ids()).finally(() => { lifted = false; }); };
  grid.addEventListener('pointerdown', (e) => {
    const on = e.target as Element, el = on.closest<HTMLElement>('.mapcard'); if (e.button || lifted || !el || (!on.closest('.grip') && (e.pointerType === 'touch' || on.closest('.row')))) return;
    const was = ids(), box = el.getBoundingClientRect(), stop = new AbortController(), { signal } = stop; let ghost: HTMLElement | null = null;
    const lift = () => {
      lifted = true; grid.setPointerCapture(e.pointerId); ghost = el.cloneNode(true) as HTMLElement; ghost.classList.add('ghost'); ghost.style.width = `${box.width}px`;
      const from = el.querySelector('canvas'), to = ghost.querySelector('canvas'); if (from && to) to.getContext('2d')!.drawImage(from, 0, 0); document.body.append(ghost); el.classList.add('lifted');
    };
    const end = (keep: boolean) => {
      stop.abort(); if (!ghost) return; ghost.remove(); el.classList.remove('lifted'); if (!keep) order(was);
      // Letting go is not a click on the picture.
      const no = (c: Event) => { c.stopPropagation(); c.preventDefault(); }; addEventListener('click', no, { capture: true, once: true }); setTimeout(() => removeEventListener('click', no, true)); void save(was);
    };
    addEventListener('pointermove', (m) => {
      if (m.pointerId !== e.pointerId) return; if (!ghost) { if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 6) return; lift(); }
      ghost!.style.transform = `translate(${m.clientX - e.clientX + box.left}px, ${m.clientY - e.clientY + box.top}px)`;
      const over = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>('.mapcard'); if (!over || over === el || over.parentElement !== grid) return;
      const l = cards(); if (l.indexOf(over) > l.indexOf(el)) over.after(el); else over.before(el);
    }, { signal });
    addEventListener('pointerup', (u) => { if (u.pointerId === e.pointerId) end(true); }, { signal }); addEventListener('pointercancel', (u) => { if (u.pointerId === e.pointerId) end(false); }, { signal }); addEventListener('keydown', (k) => { if (k.key === 'Escape') end(false); }, { signal });
  });
  grid.addEventListener('keydown', (e) => {
    const el = (e.target as Element).closest('.grip')?.closest<HTMLElement>('.mapcard'), to = e.key === 'ArrowLeft' ? el?.previousElementSibling : e.key === 'ArrowRight' ? el?.nextElementSibling : null; if (!el || !to || lifted) return;
    e.preventDefault(); const was = ids(); if (e.key === 'ArrowLeft') to.before(el); else to.after(el); void save(was).then(() => document.querySelector<HTMLElement>(`.mapcard[data-id="${el.dataset.id}"] .grip`)?.focus());
  });
  return grid;
}

export function mapsPage(x: Ctx): Kid {
  if (editing()) return editorPage(x);
  const { c } = x, yours = c.custom.filter((m) => !C.official.has(m.id)), own = new Set(yours.map((m) => m.id)), start = (a: ArenaDef) => { edit(a, true); x.show(); }, copy = (a: ArenaDef) => start(copied(c, a));
  // Opening the page asks the server how things stand, and shows it if anything is different.
  if (Date.now() - asked > 4000) { asked = Date.now(); const was = state(c); void S.refresh(c).then(() => { asked = Date.now(); if (state(c) !== was && !lifted && document.querySelector('.maplist')) x.show(); }).catch(() => {}); }
  const act = async (fn: () => Promise<unknown>, done: string) => { try { await fn(); await S.refresh(c); toast(done); } catch (e) { told(e); } x.save(); asked = Date.now(); x.show(); };
  const others = pool().filter((a) => !own.has(a.id)), off = ARENAS.filter((a) => (!a.custom || C.official.has(a.id)) && TRAINING.has(a.id));
  /** Admins change and delete the game's own maps right here. */
  const rule = (a: ArenaDef, on: boolean) => me?.admin && (!a.custom || C.official.has(a.id)) && [btn(tr('Edit'), () => { editLive(a, S.known(c, a.id)); x.show(); }, { 'aria-label': tr`Edit ${a.name}`, title: tr('Changes this map for every player') }), btn(tr('Delete'), () => { if (confirm(gone(a.name, !a.custom))) void act(() => S.remove(S.known(c, a.id)), tr`${a.name} is deleted.`); }, { 'aria-label': tr`Delete ${a.name}`, disabled: on && pool().length <= 3, title: on && pool().length <= 3 ? tr('At least three maps have to stay in matches') : undefined })];
  // Admins have more buttons on a card, so this one is short for them.
  const duplicate = (a: ArenaDef) => btn(me?.admin ? tr('Copy') : tr('Copy and edit'), () => copy(a), { title: tr('Makes a copy of your own to change'), 'aria-label': tr`Copy ${a.name} and edit the copy` });
  const inOrder = (grid: HTMLElement) => (me?.admin ? sortable(grid, (ids) => act(() => S.arrange(ids.map((id) => S.known(c, id))), tr('Every player sees this order now.'))) : grid);
  return h('div', { class: 'maplist' }, head(tr('Maps'), tr('Matches are played on the maps below. Your own maps are for training, until an admin accepts them.'), btn(tr('New map'), () => start({ ...oneFloor(`map:${c.nextId++}`), name: tr('New map'), about: tr('A map of your own.') }), { class: 'go' })),
    h('h2', {}, tr('In matches')), !!me?.admin && h('p', { class: 'soft' }, tr('Drag the maps to change their order for every player.')), inOrder(h('div', { class: `maps ${me?.admin ? 'sortable' : ''}` }, others.map((a) => h('div', { class: 'card mapcard', 'data-id': a.id }, look(a), h('div', { class: 'named' }, h('b', {}, a.name), !!me?.admin && h('button', { type: 'button', class: 'grip', title: tr('Drag to move. The left and right arrow keys work too.'), 'aria-label': tr`Move ${a.name}` })), 'by' in a && !!a.by && h('small', {}, tr`Made by ${a.by}`), h('div', { class: 'row' }, rule(a, true), duplicate(a)))))),
    off.length > 0 && [h('h2', {}, tr('Switched off by an admin')), h('p', { class: 'soft' }, tr('Not in matches now. You can still train on them.')), h('div', { class: 'maps' }, off.map((a) => h('div', { class: 'card mapcard dim' }, look(a), h('b', {}, a.name), h('div', { class: 'row' }, rule(a, false), duplicate(a)))))],
    h('h2', {}, tr('Your maps')), yours.length ? h('div', { class: 'maps' }, yours.map((m) => {
      const s = standing(m), again = m.key && S.sent.has(m.key);
      return h('div', { class: 'card mapcard mine' }, look(m), h('div', { class: 'named' }, h('b', {}, m.name), s.pill), h('small', {}, s.text), h('div', { class: 'row' }, btn(tr('Edit'), () => { edit(m); x.show(); }),
        s.can === 'publish' && btn(again ? tr('Publish again') : tr('Publish'), () => { if (confirm(tr`Send ${m.name} to the admins? If they accept it, every player gets it, with your player name (${me?.name}) on it. They can also make it an official map, which names nobody and leaves your list.`)) void act(() => S.publish(m), tr`${m.name} is waiting for an admin.`); }, { class: 'go' }),
        s.can === 'withdraw' && btn(tr('Take back'), () => void act(() => S.withdraw(m), tr`${m.name} is yours alone again.`)), btn(tr('Copy'), () => copy(m)), btn(tr('Save as file'), () => downloadMap(m)),
        btn(tr('Delete'), () => { if (!confirm(tr`Delete ${m.name} and its tactics?`)) return; if (s.can === 'withdraw') void S.withdraw(m).catch(() => {}); C.deleteMap(c, m.id); forgetMap(m.id); x.save(); x.show(); })));
    })) : h('p', { class: 'soft' }, tr('None yet. Start a new one, or copy a map from above and change it.')));
}
/** What an admin should know before deleting a map. */
export const gone = (name: string, built: boolean) => tr`Delete ${name} for every player? ${built ? tr('You can bring it back later under Admin.') : tr('It moves to the rejected maps under Admin, where you can accept it again.')} Matches already played on it can no longer be watched while it is gone.`;
/** Everything the page shows that the server decides. */
const state = (c: C.Career) => JSON.stringify([[...S.marks],[...S.sent.values()], ARENAS.map((a) => a.id), [...TRAINING], [...C.official], c.custom.length]);
/** A copy of a map to change, as a new map of your own. */
export const copied = (c: C.Career, a: ArenaDef): C.OwnMap => { const { key: _k, pub: _p, twin: _t, by: _b, mark: _m, official: _o, ...d } = a as C.OwnMap & { by?: string; mark?: string; official?: boolean }; return { ...d, id: `map:${c.nextId++}`, name: tr`${a.name} copy`.slice(0, 24), custom: true, ...(!a.custom && { tuned: true }) }; };
