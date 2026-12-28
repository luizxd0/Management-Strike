import './style.css';
import { LOCALE, local, speak, tr } from './i18n.ts';
import { ARENA, pool } from './engine/maps.ts';
import { AUTO } from './engine/auto.ts';
import { NADES, ROLES, STAT_INFO, overall } from './engine/types.ts';
import { NADE_INFO } from './engine/gear.ts';
import { GUNS, inHand, type Buying, type Fighter, type Match } from './engine/match.ts';
import { armouryPage } from './armoury.ts';
import * as C from './engine/career.ts';
import { SIDE_COLOR, crest, gearIcon, gunIcon, portrait } from './art.ts';
import { fitMap, mapImage } from './mapart.ts';
import { Scene } from './scene.ts';
import { planCanvas, tacticsPage } from './tactics.ts';
import { mapsPage } from './mappage.ts';
import { desk, loadShared, refresh } from './community.ts';
import { accountCard, doorPage, languageCard, forgetMe, me, signOut, whoami } from './account.ts';
import { adminAgain, adminPage } from './admin.ts';
import * as cloud from './cloud.ts';
import { ask, net, type Told } from './net.ts';
import { btn, choose, h, head, money, shape, toast, type Ctx, type Kid } from './ui.ts';
import { badge, face, flag, planName, teamName } from './parts.ts';
import { squadPage } from './squad.ts';
import { marketAgain, marketPage } from './market.ts';
import { club, deal, fetchClub, settle, sync, take } from './club.ts';
import { emblem, playAgain, playPage, signed } from './rivals.ts';
import { nth, reportPage, type View } from './report.ts';
import { FIRST, tierOf, type Club, type Played, type Rival } from './engine/club.ts';
import { again, digest, flip, type Replay } from './engine/versus.ts';
import { learn } from './engine/auto.ts';
import { tally } from './engine/stats.ts';
import { rankingAgain, rankingPage } from './ranking.ts';
import { countryName } from './flags.ts';

/** Which version of the match code this page was built with. */
declare const __REV__: string;
const UPDATED = 'management-strike-updated', app = document.getElementById('app')!;
let c: C.Career, page = 'Play';
const save = () => { cloud.keep(c); sync(c); }, note = h('p', { class: 'unsaved', role: 'status' });
cloud.cloud.changed = () => { note.textContent = cloud.cloud.trouble; };

// --- Start -----------------------------------------------------------------------
const card = (...kids: Kid[]) => app.replaceChildren(h('div', { class: 'gate' }, h('div', { class: 'card' }, h('h1', {}, 'Management Strike'), kids)));
const play = (next: C.Career, k: Club) => { c = next; C.syncMaps(c); take(c, k, () => show()); show('Play'); };
/** Finds out who is playing, gets their career, and opens the start page. */
async function begin(why = '') {
  try {
    if (!(await whoami())) return void app.replaceChildren(doorPage(() => void begin(), why) as Node); if (speak(me!.lang)) return;
    await loadShared(); const { career, there } = await cloud.open(me!.id); if (there) return clash(there, career); await gate(career);
  } catch (e) { card(h('p', {}, (e as Error).message), btn(tr('Try again'), () => void begin(), { class: 'go' })); }
}
/** The same career was played in two places. Only the player knows which one counts. */
function clash(there: cloud.Kept, mine: C.Career | null) {
  const pick = (own: boolean) => { const next = cloud.choose(there, own); void gate(next); }, facts = (x: C.Career) => tr`${C.mine(x).name}, season ${x.season}, day ${x.day + 1}`; let other = ''; try { other = facts(C.parseSave(there.career ?? '')); } catch { /* told without details */ }
  card(h('p', {}, tr('This career was also played somewhere else, such as another device or tab. Which one do you want to go on with? The other one is gone after that.')), h('div', { class: 'picks2' },
    btn([h('b', {}, tr('The one in my account')), h('small', {}, tr`${other && `${other}. `}Saved ${new Date(there.at).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' })}.`)], () => pick(false)), btn([h('b', {}, tr('The one in this browser')), h('small', {}, tr`${mine ? `${facts(mine)}. ` : ''}Not saved to your account yet.`)], () => pick(true))));
}
cloud.cloud.clash = (there) => clash(there, c ?? null);
net.signedOut = () => { if (!me) return; forgetMe(); void begin(tr('You were signed out. Sign in again to go on.')); };
async function leave() { if (!(await cloud.close()) && !confirm(tr('Your last changes could not be saved to your account. They stay in this browser until you sign in here again. Sign out anyway?'))) return void begin(); await signOut().catch(() => {}); void begin(); }

/** Go on with your squad, or create one. */
async function gate(old: C.Career | null) {
  const out = h('p', { class: 'soft along' }, tr('Signed in as '), h('b', {}, me!.name), '. ', btn(tr('Sign out'), () => void leave(), { class: 'link' })), k = await fetchClub(); if (!k) return create(old, out);
  // A squad whose tactics cannot be read any more still plays. It only starts with the ready-made plans.
  const go = () => { play(old ?? C.newCareer(k.name, k.tag, k.color, seed()), k); save(); };
  const updated = sessionStorage.getItem(UPDATED); sessionStorage.removeItem(UPDATED);
  card(h('p', {}, updated ? tr('The game has been updated. Your match was not played yet, so go on and start it again.') : tr('Build a squad, draw the plan, and beat the other managers.')), h('div', { class: 'row' }, btn(tr`Continue with ${k.name}`, go, { class: 'go' }), k.fresh && btn(tr('Start over'), () => create(old, out, k), { title: tr('Possible until your first match or transfer') })), out);
}
const seed = () => crypto.getRandomValues(new Int32Array(1))[0];
/** A new manager names a squad and its first players. */
function create(old: C.Career | null, out: Node, k: Club | null = null) {
  const name = h('input', { id: 'n', maxlength: 22, required: true, placeholder: tr('Your squad name') }), tag = h('input', { id: 't', maxlength: 4, required: true, placeholder: tr('TAG') }), color = h('input', { id: 'c', type: 'color', value: '#1f5fa8' }), say = h('p', { class: 'warn', role: 'alert' });
  const five = Array.from({ length: FIRST }, (_, i) => ROLES[i % 5]).map((role, i) => {
    const input = (label: string, max: number) => h('input', { maxlength: max, required: true, placeholder: label, 'aria-label': tr`${label} of player ${i + 1}`, autocomplete: 'off' }), nick = input(tr('Nickname'), 14), full = input(tr('Full name'), 30), shown = h('span', {}, flag(null, 18));
    const land = h('select', { required: true, 'aria-label': tr`Country of player ${i + 1}`, onchange: () => shown.replaceChildren(flag(land.value, 18)) }, h('option', { value: '' }, tr('Country')), [...C.COUNTRIES].sort((a, b) => countryName(a).localeCompare(countryName(b))).map((k) => h('option', { value: k }, countryName(k))));
    return { nick, full, land, row: h('div', { class: 'rookie' }, h('span', {}, h('b', {}, i + 1), h('small', { title: tr('You can change the role later, under Squad') }, i > 4 ? tr('Bench') : tr(role))), nick, full, h('span', { class: 'land' }, shown, land)), put: (q: C.Rookie) => { nick.value ||= q.nick; full.value ||= q.name; if (!land.value) { land.value = q.country; shown.replaceChildren(flag(q.country, 18)); } } };
  });
  let busy = false;
  const start = async (e: Event) => {
    e.preventDefault(); if (busy) return; const team = name.value.trim(), short = tag.value.trim().toUpperCase(), squad = five.map((f): C.Rookie => ({ nick: f.nick.value.trim(), name: f.full.value.trim(), country: f.land.value }));
    if (!team || !short || squad.some((q) => !q.nick || !q.name || !q.country)) return void (say.textContent = tr('Give your squad and all its players a name.')); 
    if (k && !confirm(tr`This replaces ${k.name} and its players. Start over?`)) return;
    busy = true; say.textContent = ''; let made: Club; try { made = await ask<Club>('club', { name: team, tag: short, color: color.value, players: squad }); } catch (x) { return void (say.textContent = (x as Error).message); } finally { busy = false; }
    const next = C.newCareer(team, short, color.value, seed()); if (old) C.bringMaps(next, old); play(next, made); save();
  };
  card(h('h2', {}, tr('Create your squad')), h('p', {}, tr`Name your squad and its first ${FIRST} players. Five play, and one is on the bench or for sale. No two players in the game share a nickname or a full name.`),
    h('form', { class: 'create', onsubmit: start }, h('div', { class: 'naming' }, h('div', { class: 'field' }, h('label', { for: 'n' }, tr('Squad name')), name), h('div', { class: 'field' }, h('label', { for: 't' }, tr('Short tag')), tag), h('div', { class: 'field' }, h('label', { for: 'c' }, tr('Colour')), color)),
      h('div', { class: 'rookies' }, five.map((f) => f.row)), say, h('div', { class: 'row' }, h('button', { type: 'submit', class: 'go' }, tr('Start playing')), btn(tr('Fill in the rest for me'), () => void ask<C.Rookie[]>('club/ideas').then((l) => five.forEach((f, i) => f.put(l[i])), (x: Error) => { say.textContent = x.message; })), k && btn(tr('Back'), () => void gate(old)))), out);
}

// --- Shell -----------------------------------------------------------------------
const ctx: Ctx = { get c() { return c; }, save, show: (p) => show(p) };
const PAGES: Record<string, () => Kid> = { Play: () => playPage(ctx, prechallenge, (m) => void rewatch(m)), Squad: () => squadPage(ctx), Tactics: () => tacticsPage(ctx), Maps: () => mapsPage(ctx), Market: () => marketPage(ctx), Armoury: armouryPage, Practice: practicePage, Ranking: () => rankingPage(ctx), Settings: settingsPage };
const ADMIN = 'Admin', pages = (): Record<string, () => Kid> => (me?.admin ? { ...PAGES, [ADMIN]: () => adminPage(ctx) } : PAGES);
function show(p = page) {
  const same = p === page, y = scrollY; if (!same && p === ADMIN) adminAgain(); if (!same) { if (p === 'Ranking') rankingAgain(); if (p === 'Play') playAgain(); if (p === 'Market') marketAgain(); } page = p;
  const me = C.mine(c);
  document.documentElement.style.setProperty('--mine', me.color);
  app.replaceChildren(h('div', { class: 'shell' }, h('nav', {}, h('div', { class: 'club' }, emblem(me, 58), h('b', {}, me.name), h('small', { class: 'tm' }, flag(C.nation(c, me)), tr(C.TIERS[tierOf(club.now.rating)])), h('br'), h('small', {}, tr`Rating ${club.now.rating}`), h('br'), h('small', {}, tr`${money(club.now.money)} in the bank`)), Object.keys(pages()).map((k) => btn([tr(k), k === ADMIN && desk.waiting > 0 && h('span', { class: 'due', title: tr('Maps waiting for you') }, desk.waiting)], () => show(k), { 'aria-current': k === p ? 'page' : undefined })), note), h('main', {}, pages()[p]())));
  scrollTo(0, same ? y : 0);
}
const act = (fn: () => unknown, bad = tr('That is not possible right now.')) => { if (fn() === false) toast(bad); save(); show(); };
const standings = (div: number, full: boolean) => h('table', {}, h('tr', {}, h('th', {}, ''), h('th', {}, tr('Team')), full && h('th', { class: 'n' }, tr('Strength')), h('th', { class: 'n' }, tr('Won')), h('th', { class: 'n' }, tr('Lost')), h('th', { class: 'n' }, tr('Rounds'))),
  C.table(c, div).map((t, i) => h('tr', { class: [t.id === c.me && 'me', i < 2 && div > 0 && 'up', i > 5 && div < C.TIERS.length - 1 && 'down'].filter(Boolean).join(' ') }, h('td', {}, i + 1), h('td', {}, teamName(c, t)), full && h('td', { class: 'n' }, C.fit(c, t).toFixed(0)), h('td', { class: 'n' }, t.won), h('td', { class: 'n' }, t.lost), h('td', { class: 'n' }, (t.diff > 0 ? '+' : '') + t.diff))));

let sDiv = -1;
/** What your players learned in practice so far. */
function drillCard(): Kid {
  const me = C.mine(c), real = C.squad(c, me);
  return h('section', { class: 'card scroll' }, h('h2', {}, tr('Your players in practice')), h('table', {}, h('tr', {}, h('th', {}, tr('Player')), h('th', {}, tr('Trains')), [tr('Overall'), tr('Learned'), tr('Matches'), 'K / D'].map((t) => h('th', { class: 'n' }, t))),
    C.drilled(c, me).map((p, i) => { const up = overall(p) - overall(real[i]); return h('tr', {}, h('td', {}, h('span', { class: 'tm' }, face(p, me.color, 28), p.nick)), h('td', {}, tr(STAT_INFO[p.focus][0])), [overall(p).toFixed(0), h('span', { class: up > 0.05 ? 'plus' : 'soft' }, `+${up.toFixed(1)}`), p.matches, `${p.kills} / ${p.deaths}`].map((v) => h('td', { class: 'n' }, v))); })), h('p', { class: 'soft hint' }, tr('They train after every practice match, on top of their real skills. It only counts here. Choose what they train under Squad.')));
}
function startOver() {
  if (!confirm(tr('Start practice over from scratch? The league goes back to season 1, and your players lose what they learned in practice. The practice rating, all practice records and the statistics of every plan are wiped.\n\nYour squad, your money, your matches against managers and your tactics stay.'))) return;
  C.startOver(c, seed()); sDiv = -1; save(); toast(tr('Practice starts from scratch.')); show();
}
/** The league against computer teams: for trying things out. What players learn here stays here. */
function practicePage(): Kid {
  const me = C.mine(c), d = C.today(c)!, g = C.myGame(c), them = g && C.foe(c, g), div = sDiv < 0 ? me.div : sDiv;
  return [head(tr('Practice'), tr`A league of computer teams, to try out your tactics. It brings no money, and what your players learn here only counts here. ${local(C.clock(c))} of ${c.days.length}.`, btn(tr('Start over'), startOver, { title: tr('Wipes the practice league and all its records') })),
    h('div', { class: 'two' }, h('div', {}, h('section', { class: 'card' }, h('h2', {}, local(d.label)),
        them ? [h('div', { class: 'versus' }, h('div', {}, badge(me, 84), h('b', {}, me.name), h('small', {}, flag(C.nation(c, me)), tr` Strength ${C.fit(c, me).toFixed(0)}`)), h('span', { class: 'soft' }, tr('against')), h('div', {}, badge(them, 84), h('b', {}, them.name), h('small', {}, flag(C.nation(c, them)), tr` Strength ${C.strength(c, them).toFixed(0)}, ${tr(C.TIERS[them.div])}`))), btn(tr('Go to the match'), prematch, { class: 'go' })]
          : [h('p', {}, tr('You are out of the cup, so there is no match today.')), h('br'), btn(tr('Next day'), () => act(() => C.finishDay(c, null)), { class: 'go' })]),
        h('section', { class: 'card scroll' }, h('div', { class: 'row', style: 'margin-bottom:10px' }, C.TIERS.map((t, i) => btn(tr(t), () => { sDiv = i; show(); }, { 'aria-pressed': i === div }))), standings(div, true), h('p', { class: 'soft hint' }, tr('The top two go up and the bottom two go down.')))),
      h('div', {}, drillCard(), h('section', { class: 'card' }, h('h2', {}, tr('News')), h('div', { class: 'news' }, c.news.slice(0, 6).map((n) => h('div', {}, h('small', {}, local(n.day)), local(n.text))))), h('section', { class: 'card scroll' }, h('h2', {}, tr('Calendar')), h('table', {}, c.days.map((d, i) => { const g = C.myGame(c, d), t = g && C.foe(c, g), s = g?.score && (g.a === c.me ? g.score : [g.score[1], g.score[0]]); return h('tr', { class: i === c.day ? 'me' : '' }, h('td', {}, local(d.label)), h('td', {}, t ? teamName(c, t) : d.kind === 'cup' && i >= c.day && !d.games.length ? tr('To be drawn') : tr('No match')), h('td', { class: 'soft' }, g?.map ? ARENA.get(g.map)?.name ?? tr('Deleted map') : ''), h('td', { class: 'n' }, s ? s[0] > s[1] ? tr`Won ${`${s[0]}-${s[1]}`}` : tr`Lost ${`${s[0]}-${s[1]}`}` : '')); })))))];
}

function settingsPage(): Kid { return [head(tr('Settings'), tr('Your account and your language.')), h('div', { class: 'settings' }, accountCard(() => void leave()), languageCard())]; }

// --- Matches against managers --------------------------------------------------------
function prechallenge(r: Rival) {
  let busy = false; const say = h('p', { class: 'warn', role: 'status' }), pickBan = async (ban: string) => {
    if (busy) return; busy = true; say.textContent = tr('The match is about to start.');
    try { await cloud.push(); const { id, club: k } = await deal<{ id: number; club: Club }>(c, 'club/challenge', { id: r.id, ban, rev: __REV__ }), before = club.now; take(c, k); playAgain(); await rewatch(k.matches.find((m) => m.id === id)!, before); } catch (e) {
      // An older page could not show the match, so get the new one first. Nothing has been played yet.
      if ((e as Told).code === 426) { sessionStorage.setItem(UPDATED, '1'); return location.reload(); }
      busy = false; say.textContent = (e as Error).message;
    }
  };
  app.replaceChildren(h('main', { class: 'wide' }, head(tr`${C.mine(c).name} against ${r.name}`, tr`Ban one map. Their side bans one too, and ${pool().length > 3 ? tr('the match is drawn from the rest') : tr('you play on the one that is left')}. Both teams use the tactics they have saved, and nobody can change them during the match.`, btn(tr('Back'), () => { if (!busy) show('Play'); })), say,
    h('div', { class: 'maps' }, pool().map((a) => { const i = fitMap(h('canvas', { width: 480, height: 300 }), mapImage(a)); return btn([i, h('b', {}, tr`Ban ${a.name}`), h('small', {}, tr`You know it ${Math.round(C.mine(c).maps[a.id])}`), h('small', {}, local(a.about))], () => void pickBan(a.id)); }))));
}
/** What a new tier looks like on the page after a match. */
const climb = (was: number, now: number): [string, Kid, string?] => [tr('Tier'), now < was ? tr`You climb to ${tr(C.TIERS[now])}` : tr`You drop to ${tr(C.TIERS[now])}`, now < was ? 'plus' : 'minus'];
/** Shows a match the server played. `before` is your club as it was, when the match has only just been played. */
async function rewatch(q: Played, before?: Club) {
  // An admin may have changed a map since this page was opened.
  let got: { home: boolean; replay: Replay }; try { await refresh(c); got = await ask(`club/match?id=${q.id}`); } catch (e) { return void toast((e as Error).message); }
  const { home, replay } = got, own = c.custom.find((m) => `pub:${m.pub}` === replay.map)?.id, fair = { ...replay, map: ARENA.has(replay.map) ? replay.map : own ?? '' }, us = home ? 0 : 1;
  // The match is only shown when it comes out just as it did on the server. After a change to the game or the map it may not.
  const same = () => { if (!ARENA.has(fair.map)) return null; const m = again(fair); m.skip(true); return digest(m) === replay.digest ? m : null; }, played = same();
  if (played && before && home) { learn(c.form, played); tally(c.stats, played); save(); }
  if (!played) { if (before) show('Play'); return void toast(`${q.score[0] > q.score[1] ? tr`You won ${`${q.score[0]}-${q.score[1]}`}.` : tr`You lost ${`${q.score[0]}-${q.score[1]}`}.`} ${tr('This match cannot be shown any more, because the game or the map has changed since.')}`); }
  const teams = replay.sides.map((s, i) => ({ crest: c.me, tag: s.tag, color: s.color, country: s.country, under: i === us ? me!.name : q.foe.manager })) as View['teams'];
  watch(again(fair), { us, live: false, label: tr('Match between managers'), teams, done: (m) => {
    if (!home) { flip(m); teams.reverse(); } app.replaceChildren(reportPage(ctx, m, teams, tr('Match between managers'), [[tr('Rating'), signed(q.change), q.change > 0 ? 'plus' : 'minus'], [tr('Money, after wages'), signed(q.money), q.money >= 0 ? 'plus' : 'minus'], ...(before && tierOf(before.rating) !== tierOf(club.now.rating) ? [climb(tierOf(before.rating), tierOf(club.now.rating))] : []), ...(before ? [[tr('Your place'), tr`${nth(club.now.place)} of ${club.now.of}${club.now.place !== before.place ? tr`, was ${nth(before.place)}` : ''}`] as [string, Kid]] : []), [tr('Training'), tr('Your players learned from this match')]], 'Play') as Node); scrollTo(0, 0);
  } });
}

// --- Practice matches ---------------------------------------------------------------
function prematch() {
  const me = C.mine(c), them = C.foe(c, C.myGame(c)!);
  app.replaceChildren(h('main', { class: 'wide' }, head(tr`${me.name} against ${them.name}`, tr`Ban one map. They ban one too, and ${pool().length > 3 ? tr('the match is drawn from the rest') : tr('you play on the one that is left')}.`, btn(tr('Back'), () => show('Practice'))),
    h('div', { class: 'maps' }, pool().map((a) => { const i = fitMap(h('canvas', { width: 480, height: 300 }), mapImage(a)); return btn([i, h('b', {}, tr`Ban ${a.name}`), h('small', {}, tr`You know it ${Math.round(C.knows(c, me, a.id))}, they know it ${Math.round(them.maps[a.id])}`), h('small', {}, local(a.about))], () => { const r = C.draftMap(c, a.id); save(); ready(r.map, r.theirBan); }); }))));
}
const PLANS: [side: 'atk' | 'def', eco: boolean, label: string][] = [['atk', false, tr('Terrorist')], ['def', false, tr('Counter-Terrorist')], ['atk', true, tr('Terrorist eco')], ['def', true, tr('Counter-Terrorist eco')]];
/** A plan picker for one kind of round, with Auto on top. */
const planChoice = (map: string, side: 'atk' | 'def', eco: boolean, label: string, then: () => void) => choose([[AUTO, tr('Auto')], ...C.tacticsFor(c, map, side, eco).map((t): [string, string] => [t.id, planName(t)])], C.isAuto(c, map, side, eco) ? AUTO : C.tactic(c, map, side, eco).id, (v) => { C.setPlan(c, map, side, v, eco); save(); then(); }, label);
function ready(map: string, theirBan: string) {
  const stage = h('div', {}), look = (side: 'atk' | 'def', eco: boolean) => stage.replaceChildren(planCanvas(C.tactic(c, map, side, eco)));
  const pickPlan = ([side, eco, label]: (typeof PLANS)[number]) => h('label', { class: 'field' }, label, planChoice(map, side, eco, label, () => look(side, eco)));
  look('atk', false);
  app.replaceChildren(h('main', { class: 'wide' }, head(tr`You play on ${ARENA.get(map)!.name}`, tr`They banned ${ARENA.get(theirBan)!.name}. You can change plans between rounds.`), h('div', { class: 'edit' }, stage, h('div', { class: 'card' }, PLANS.map(pickPlan), h('p', { class: 'soft hint' }, tr('Auto picks a plan every round, from your results and what you have seen of this opponent.')), scouting(map), btn(tr('Start match'), () => watch(C.buildMatch(c, map), practiceView()), { class: 'go' })))));
}

/** What earlier matches on this map say about today's opponent. */
function scouting(map: string): Kid {
  const them = C.foe(c, C.myGame(c)!), n = C.notesOn(c, them.id, map); if (!n || n[0] + n[1] < 5) return null;
  const a = Math.round((100 * n[0]) / (n[0] + n[1])), side = n[2] ? n[3] / n[2] : 0;
  return h('p', { class: 'scout' }, h('b', {}, tr`Scouting ${them.name}`), h('br'), tr`As Terrorists they went to A in ${a}% of ${n[0] + n[1]} rounds. `, Math.abs(side) > 0.06 ? tr`As Counter-Terrorists they lean to ${side > 0 ? 'A' : 'B'}.` : tr('As Counter-Terrorists they cover both sites.'));
}

function practiceView(): View { const me = C.mine(c), them = C.foe(c, C.myGame(c)!), one = (t: C.Team) => ({ crest: t.id, tag: t.tag, color: t.color, country: C.nation(c, t), under: tr(C.TIERS[t.div]) }); return { us: 0, live: true, label: C.today(c)!.label, teams: [one(me), one(them)], done: finish }; }
function watch(m: Match, v: View) {
  let speed = 1, paused = false, acc = 0, last = performance.now(), shown = '', done = false, scale = 1;
  const shade = (team: 0 | 1) => SIDE_COLOR[team === m.tr ? 'atk' : 'def'];
  const canvas = h('canvas', { 'aria-label': tr('Live match seen from above') }) as HTMLCanvasElement, g = canvas.getContext('2d')!, scene = new Scene(m), map = m.arena.id;
  const board = h('div', { class: 'board' }), L = h('div', { class: 'five' }), R = h('div', { class: 'five right' }), feed = h('div', { class: 'feed' }), call = h('div', { class: 'call', role: 'status' }), hist = h('div', { class: 'history' }), tools = h('div', { class: 'tools' }), buys = h('div', { class: 'buys' }), planTag = h('div', { class: 'plantag' }), cheer = h('div', { class: 'cheer', role: 'status', hidden: true });
  const toggle = (label: string, k: 'cones' | 'steps' | 'labels' | 'auto' | 'under' | 'blood') => btn(label, () => { scene[k] = !scene[k]; if (k === 'auto' && !scene.auto) scene.home(); drawTools(); }, { 'aria-pressed': scene[k] });
  const later = () => toast(tr('Used from the next round.'));
  const drawTools = () => { tools.replaceChildren(...[
    h('div', { class: 'grp play' }, h('div', { class: 'seg' }, btn(paused ? tr('Resume') : tr('Pause'), () => { paused = !paused; drawTools(); }, { class: paused ? 'go' : '' }), [1, 2, 4, 8].map((n) => btn(`${n}x`, () => { speed = n; paused = false; drawTools(); }, { 'aria-pressed': !paused && n === speed }))), h('div', { class: 'seg' }, btn(tr('Skip round'), () => m.skip(false)), btn(tr('Finish match'), () => m.skip(true)))),
    v.live && h('div', { class: 'grp plan' }, PLANS.map(([side, eco, label]) => h('label', { 'data-k': `${side}${eco}` }, h('span', {}, label), planChoice(map, side, eco, label, later))),
      h('label', {}, h('span', {}, tr('Buying')), choose([['auto', tr('Auto')], ['save', tr('Save money')], ['force', tr('Force buy')]], c.buying, (v) => { c.buying = v as Buying; save(); later(); }, tr('How to spend')))),
    h('div', { class: 'grp view' }, toggle(tr('Vision'), 'cones'), toggle(tr('Footsteps'), 'steps'), toggle(tr('Weapon names'), 'labels'), toggle(tr('Blood'), 'blood'), toggle(tr('Follow action'), 'auto'), m.arena.under?.includes('1') && toggle(tr('Floor below'), 'under'))].filter((x) => !!x) as Node[]); marked = ''; markPlan(); };
  /** Lights up the plan being played right now. */
  let marked = '';
  /** The team on the left of the screen: the one that starts on the left of the map, so it changes at half-time. Where teams start above and below each other, yours. */
  let left: 0 | 1 = 0, sided = -1;
  const takeSides = () => {
    if (sided === m.tr) return; const { atk, def } = m.arena, gap = m.tr === 0 ? atk.x - def.x : def.x - atk.x;
    if (sided >= 0 && !m.over) toast(tr('The teams change sides.')); sided = m.tr; left = gap > 6 ? 1 : 0;
  };
  const markPlan = () => {
    const side = m.tr === v.us ? 'atk' : 'def', t = m.sides[v.us][side], k = `${side}${!!t.eco}`, why = m.sides[v.us].why?.[t.id], key = [k, t.id, why, m.round].join(); if (key === marked) return; marked = key;
    for (const el of tools.querySelectorAll('[data-k]') as NodeListOf<HTMLElement>) { const now = el.dataset.k === k, auto = el.querySelector('option[value="auto"]'); el.classList.toggle('now', now); if (auto) auto.textContent = now && why ? tr`Auto: ${planName(t)}` : tr('Auto'); }
    planTag.style.setProperty('--c', shade(v.us)); planTag.replaceChildren(h('small', {}, tr`${PLANS.find(([s, e]) => s === side && e === !!t.eco)![2]} plan`, why && h('i', {}, tr('Auto'))), h('b', {}, planName(t)), why ? h('span', { title: local(why) }, local(why)) : '');
  };
  const other = () => (1 - left) as 0 | 1;
  /** Players left on each side, and who is on their own. */
  const headcount = () => {
    const up = ([0, 1] as const).map((t) => m.f.filter((f) => f.team === t && f.hp > 0)), solo = up.findIndex((l, i) => l.length === 1 && up[1 - i].length > 0), tint = (t: 0 | 1) => `color:color-mix(in srgb, ${shade(t)} 60%, white)`;
    const pips = (t: 0 | 1) => h('span', { class: 'pips', style: `--c:${shade(t)}` }, Array.from({ length: 5 }, (_, i) => h('i', { class: (t !== left ? i < up[t].length : i >= 5 - up[t].length) ? 'on' : '' })));
    const count = h('div', { class: 'count', 'aria-label': tr`${up[left].length} against ${up[1 - left].length}` }, pips(left), h('b', {}, h('span', { style: tint(left) }, up[left].length), 'v', h('span', { style: tint(other()) }, up[1 - left].length)), pips(other()));
    // Takes the place of the round number, so the page never jumps.
    return { count, solo: solo >= 0 && m.phase !== 'end' && h('small', { class: 'solo' }, up[0].length === up[1].length ? tr`${up[left][0].p.nick} against ${up[1 - left][0].p.nick}` : tr`${up[solo][0].p.nick} alone against ${up[1 - solo].length}`) };
  };
  /** A banner for a 4K, an ace or a won clutch. Only rebuilt when it changes, so it animates once. */
  let cheered: object | null = null;
  const celebrate = (now: number) => {
    const l = m.feats.filter((x) => x.round === now && m.t - x.t < 3.2), x = l.find((q) => q.kind === 'Ace') ?? l.at(-1) ?? null; if (x === cheered) return; cheered = x; cheer.hidden = !x; if (!x) return;
    const left = m.alone[x.by.team], also = x.kind === 'Ace' && left > 1 && m.alive(x.by.team).every((f) => f === x.by);
    cheer.className = `cheer ${x.kind === 'Ace' ? 'ace' : ''}`; cheer.style.setProperty('--c', shade(x.by.team)); cheer.replaceChildren(h('div', {}, face(x.by.p, shade(x.by.team), 58), h('div', {}, h('b', {}, x.kind === 'Clutch' ? tr`1v${x.n} clutch` : x.kind === 'Ace' ? tr('Ace!') : '4K'), h('span', {}, x.kind === 'Clutch' ? tr`${x.by.p.nick} wins it alone` : x.kind === 'Ace' ? tr`${x.by.p.nick} took out all five${also ? tr`, winning a 1v${left}` : ''}` : tr`${x.by.p.nick} has four kills this round`))));
  };
  canvas.onwheel = (e) => { e.preventDefault(); scene.move(0, 0, Math.exp(-e.deltaY * 0.0015), scale); drawTools(); };
  canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = (e) => { if (!canvas.hasPointerCapture(e.pointerId) || (!e.movementX && !e.movementY)) return; const was = scene.auto, r = canvas.width / canvas.clientWidth; scene.move(e.movementX * r, e.movementY * r, 1, scale); if (was) drawTools(); };
  const gear = (k: Parameters<typeof gearIcon>[0], label: string, text: string | number = '', col?: string) => h('span', { class: 'gear', title: label }, h('img', { src: gearIcon(k, col), alt: label }), text);
  /** One gun line: picture, name, bullets in the magazine, and a mark for each spare magazine. */
  const armed = (f: Fighter, x: Fighter['side'], sub = false) => h('div', { class: `arm${sub ? ' sub' : ''}${f.gun === x.gun ? ' on' : ''}` }, h('img', { src: gunIcon(x.gun.id, '#e9ecf5'), alt: '' }), h('span', {}, tr(x.gun.name)),
    f.hp > 0 && f.reload && inHand(f) === x ? h('em', {}, tr('reloading')) : h('b', { class: x.mag <= x.gun.mag * 0.3 ? 'low' : '' }, x.mag), h('i', { class: 'mags', title: tr`${x.spare} spare magazines` }, Array.from({ length: x.spare }, () => h('i'))));
  const guy = (f: Fighter) => { const up = f.hp > 0; return h('div', { class: `guy${up ? '' : ' dead'}`, style: `--c:${shade(f.team)}` }, face(f.p, shade(f.team), 40),
    h('div', { class: 'info' }, h('div', { class: 'line' }, h('b', {}, `${f.slot + 1} ${f.p.nick} `, flag(f.p.country, 10)), h('span', {}, `${f.k} / ${f.d}`)), h('div', { class: 'line cash' }, h('span', {}, `$${money(f.money)}`, m.t < 6 && m.phase === 'live' && f.bought.length > 0 && h('em', {}, ` -$${money(f.bought.reduce((n, x) => n + x.cost, 0))}`)), up && f.blind > m.t ? h('small', { class: 'dazed' }, tr('blinded')) : up && f.quiet && f.moving && m.t >= 6 && h('small', {}, tr('walking')), up && m.charge.by === f && m.charge.state === 'held' && gear('bomb', tr('Carries the bomb'), '', '#f0b83f'))),
    // Every card has the same rows, alive or dead, so nothing moves during a round.
    h('div', { class: 'kitbag' }, f.main && armed(f, f.main), armed(f, f.side, !!f.main), h('div', { class: `arm sub${f.gun.id === 'knife' ? ' on' : ''}` }, h('img', { src: gunIcon('knife', '#e9ecf5'), alt: '' }), h('span', {}, tr('Knife'))), !f.main && h('div', { class: 'arm sub' }),
      h('div', { class: 'line' }, gear('health', tr('Health'), Math.ceil(f.hp), f.hp > 30 ? '#6fd46a' : '#ff6a48'), up && f.armor > 0 && gear('kevlar', tr('Kevlar'), Math.ceil(f.armor)), up && f.helmet && gear('helmet', tr('Helmet')), up && f.kit && gear('kit', tr('Defuse kit'), '', '#4fc3e8'), h('span', { class: 'bag' }, up && f.nades.map((n) => h('img', { src: gunIcon(n), alt: tr(NADE_INFO[n].name), title: tr(NADE_INFO[n].name) }))))),
    h('div', { class: 'hp' }, h('i', { style: `width:${Math.max(0, f.hp)}%` }))); };
  /** One line on what a team brought: guns, armour, kits and grenades. */
  const loadout = (team: 0 | 1) => {
    const five = m.f.filter((f) => f.team === team), guns = new Map<string, [number, string]>(), count = (n: number, src: string, label: string, kind = '') => n > 0 && h('span', { title: label, class: kind }, h('img', { src, alt: label }), n);
    for (const f of five) { const { gun } = f.main ?? f.side; guns.set(gun.id, [(guns.get(gun.id)?.[0] ?? 0) + 1, gun.name]); }
    return h('div', { style: `--c:${shade(team)}` }, h('b', {}, tr(m.economy[team].kind)), [...guns].sort((a, b) => b[1][0] - a[1][0]).map(([id, [n, name]]) => count(n, gunIcon(id as keyof typeof GUNS, '#e9ecf5'), name)), h('i', {}),
      count(five.filter((f) => f.armor > 0).length, gearIcon('kevlar'), tr('Kevlar')), count(five.filter((f) => f.helmet).length, gearIcon('helmet'), tr('Helmet')), count(five.filter((f) => f.kit).length, gearIcon('kit', '#4fc3e8'), tr('Defuse kit')),
      NADES.map((k) => count(five.reduce((n, f) => n + f.nades.filter((x) => x === k).length, 0), gunIcon(k), tr(NADE_INFO[k].name), 'n')));
  };
  let painted = 0;
  const paint = (dt: number) => {
    const r = Math.min(2, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * r), hh = Math.round(canvas.clientHeight * r);
    if (w && (canvas.width !== w || canvas.height !== hh)) { canvas.width = w; canvas.height = hh; }
    scale = scene.draw(g, paused || m.over ? 1 : acc / 0.1, dt, paused ? 0 : speed);
    const t = Math.max(0, Math.ceil(m.clock)), key = [m.score, t, m.phase, m.tr, m.f.map((f) => [Math.round(f.hp), f.gun.id, inHand(f).mag, f.reload, f.nades.length, f.money, f.kit, f.quiet, f.blind > m.t, m.charge.by === f]), m.kills.length, m.t < 6, m.round, m.feats.filter((x) => m.t - x.t < 3.2).length].join();
    // Bullets change many times a second, so refresh the panels at most ten times a second.
    if (key === shown || (performance.now() - painted < 100 && !m.over)) return;
    shown = key; painted = performance.now(); takeSides(); board.classList.toggle('flip', left === 1); L.classList.toggle('ours', left === v.us); R.classList.toggle('ours', left !== v.us);
    const side = (i: 0 | 1) => h('div', { class: 't' }, h('img', { src: crest(v.teams[i].crest, m.sides[i].tag, m.sides[i].color), alt: '', class: 'crest', style: 'height:50px' }), h('div', {}, flag(v.teams[i].country, 15), ' ', m.sides[i].name, i === v.us && h('em', { class: 'you' }, tr('You')), h('small', { style: `color:color-mix(in srgb, ${shade(i)} 60%, white)` }, tr`${m.tr === i ? tr('TR') : tr('CT')}, ${tr(m.economy[i].kind).toLowerCase()}, $${money(m.economy[i].value)} of equipment`), h('small', { class: 'soft' }, tr`Loss bonus $${money(m.economy[i].loss)}`)), h('span', { class: 's', style: `color:color-mix(in srgb, ${shade(i)} 65%, white)` }, m.score[i]));
    const heads = headcount();
    board.replaceChildren(side(left), planTag, h('div', { class: 'mid' }, h('b', { class: m.phase === 'set' ? 'hot' : '' }, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`), heads.solo || h('small', {}, m.phase === 'set' ? tr('Bomb planted') : tr`Round ${m.round + (m.phase === 'end' ? 0 : 1)}, first to ${m.goal}`), heads.count), side(other()));
    L.replaceChildren(...m.f.filter((f) => f.team === left).map(guy)); R.replaceChildren(...m.f.filter((f) => f.team !== left).map(guy));
    const now = m.phase === 'end' ? m.round - 1 : m.round, name = (f: Match['f'][number]) => h('b', { style: `color:color-mix(in srgb, ${shade(f.team)} 50%, white)` }, f.p.nick);
    feed.replaceChildren(...m.kills.filter((k) => k.round === now).slice(-5).map((k) => h('div', {}, name(k.by), h('img', { src: gunIcon(k.gun, k.gun in GUNS ? '#ffffff' : undefined), alt: k.gun in GUNS ? tr(GUNS[k.gun as keyof typeof GUNS].name) : k.gun }), k.head && h('img', { src: gearIcon('head', '#ffffff'), alt: tr('headshot'), class: 'hs' }), k.blind && h('img', { src: gearIcon('blind', '#ffffff'), alt: tr('was blind'), class: 'eye' }), name(k.who))));
    call.hidden = m.phase !== 'end'; if (m.winner !== null) { const got = (t: number) => Math.max(...m.f.filter((f) => f.team === t).map((f) => f.income)); call.replaceChildren(`${m.sides[m.winner].name}: ${local(m.message)}`, h('small', {}, tr`Round income up to $${money(got(0))} for ${m.sides[0].tag}, $${money(got(1))} for ${m.sides[1].tag}`)); }
    buys.hidden = m.t > 6 || m.phase !== 'live'; if (!buys.hidden) buys.replaceChildren(loadout(left), loadout(other())); markPlan();
    celebrate(now);
    hist.replaceChildren(...m.log.map((x) => h('i', { style: `background:${SIDE_COLOR[x.side]}`, title: `${m.sides[x.winner].name}: ${local(x.how)}` })));
  };
  const loop = (now: number) => {
    if (done || !canvas.isConnected) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!paused) { acc += dt * speed; while (acc >= 0.1) { acc -= 0.1; m.step(); } }
    paint(dt);
    if (m.over) { done = true; v.done(m); return; }
    requestAnimationFrame(loop);
  };
  app.replaceChildren(h('div', { class: 'match' }, board, h('div', { class: 'pitch', style: shape(m.arena) }, L, h('div', { class: 'stage' }, canvas, feed, call, cheer, buys), R), hist, tools));
  drawTools(); scrollTo(0, 0); requestAnimationFrame(loop);
}
/** Counts a practice result, then shows it. What it changed is worked out from how things stood before. */
function finish(m: Match) {
  const me = C.mine(c), v = practiceView(), d = C.today(c)!, tier = me.div, was = c.rating ?? 1000, won = m.score[0] > m.score[1], place = () => C.table(c, me.div).findIndex((t) => t.id === me.id) + 1, before = place(), fit = C.fit(c, me); C.finishDay(c, m); save();
  const learned = (C.fit(c, me) - fit).toFixed(1), over = c.day === 0, now = place(), up = me.div < tier, facts: [string, Kid, string?][] = [[tr('Practice rating'), `${c.rating} (${signed(c.rating! - was)})`, won ? 'plus' : 'minus']];
  if (over) facts.push([tr('Season over'), me.div === tier ? tr`You stay in ${tr(C.TIERS[tier])}` : up ? tr`You climb to ${tr(C.TIERS[me.div])}` : tr`You drop to ${tr(C.TIERS[me.div])}`, me.div === tier ? '' : up ? 'plus' : 'minus']); else if (d.kind === 'league') facts.push([tr`${tr(C.TIERS[me.div])} table`, tr`${nth(now)} of 8${now === before ? '' : tr`, was ${nth(before)}`}`]); else facts.push([tr('Cup'), d.label === 'Cup final' ? (won ? tr('You won the Cup') : tr('Runners-up')) : won ? tr('You go through') : tr('You are out')]);
  facts.push([tr('Training, for practice only'), tr`Strength +${learned}`, 'plus']); app.replaceChildren(reportPage(ctx, m, v.teams, d.label, facts, 'Practice') as Node); scrollTo(0, 0);
}

// Right click does nothing in the game: no browser menu, and no accidental edits on the maps. Only the map editor uses it, to pick up what is there.
addEventListener('contextmenu', (e) => e.preventDefault(), true);
addEventListener('pointerdown', (e) => { if (e.button === 2 && !(e.target as Element).matches('.mapedit .table2 > canvas')) e.stopPropagation(); }, true);
await begin();
if (import.meta.env.DEV) Object.assign(window, { C });
