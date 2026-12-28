import './style.css';
import { ARENA, pool } from './engine/maps.ts';
import { AUTO } from './engine/auto.ts';
import { NADES, ROLES, STATS, STAT_INFO, overall, type Player, type Role, type Stat } from './engine/types.ts';
import { GUNS, inHand, type Buying, type Fighter, type Match } from './engine/match.ts';
import { armouryPage } from './armoury.ts';
import * as C from './engine/career.ts';
import { SIDE_COLOR, crest, gearIcon, gunIcon, portrait } from './art.ts';
import { fitMap, mapImage } from './mapart.ts';
import { Scene } from './scene.ts';
import { planCanvas, tacticsPage } from './tactics.ts';
import { mapsPage } from './mappage.ts';
import { desk, loadShared } from './community.ts';
import { accountCard, doorPage, forgetMe, me, signOut, whoami } from './account.ts';
import { adminAgain, adminPage } from './admin.ts';
import * as cloud from './cloud.ts';
import { net } from './net.ts';
import { btn, choose, h, head, money, shape, toast, type Ctx, type Kid } from './ui.ts';
import { badge, face, flag, teamName } from './parts.ts';
import { squadPage } from './squad.ts';
import { marketPage } from './market.ts';
import { reportPage } from './report.ts';

const app = document.getElementById('app')!;
let c: C.Career, page = 'Office';
const save = () => cloud.keep(c), note = h('p', { class: 'unsaved', role: 'status' });
cloud.cloud.changed = () => { note.textContent = cloud.cloud.trouble; };

// --- Start -----------------------------------------------------------------------
const card = (...kids: Kid[]) => app.replaceChildren(h('div', { class: 'gate' }, h('div', { class: 'card' }, h('h1', {}, 'Management Strike'), kids)));
const play = (next: C.Career) => { c = next; C.syncMaps(c); show('Office'); };
/** Finds out who is playing, gets their career, and opens the start page. */
async function begin(why = '') {
  try {
    if (!(await whoami())) return void app.replaceChildren(doorPage(() => void begin(), why) as Node);
    await loadShared(); const { career, there } = await cloud.open(me!.id); if (there) return clash(there, career); gate(career);
  } catch (e) { card(h('p', {}, (e as Error).message), btn('Try again', () => void begin(), { class: 'go' })); }
}
/** The same career was played in two places. Only the player knows which one counts. */
function clash(there: cloud.Kept, mine: C.Career | null) {
  const pick = (own: boolean) => { const next = cloud.choose(there, own); if (next) play(next); else gate(null); }, facts = (x: C.Career) => `${C.mine(x).name}, season ${x.season}, day ${x.day + 1}`; let other = ''; try { other = facts(C.parseSave(there.career ?? '')); } catch { /* told without details */ }
  card(h('p', {}, 'This career was also played somewhere else, such as another device or tab. Which one do you want to go on with? The other one is gone after that.'), h('div', { class: 'picks2' },
    btn([h('b', {}, 'The one in my account'), h('small', {}, `${other && `${other}. `}Saved ${new Date(there.at).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}.`)], () => pick(false)), btn([h('b', {}, 'The one in this browser'), h('small', {}, `${mine ? `${facts(mine)}. ` : ''}Not saved to your account yet.`)], () => pick(true))));
}
cloud.cloud.clash = (there) => clash(there, c ?? null);
net.signedOut = () => { if (!me) return; forgetMe(); void begin('You were signed out. Sign in again to go on.'); };
async function leave() { if (!(await cloud.close()) && !confirm('Your last changes could not be saved to your account. They stay in this browser until you sign in here again. Sign out anyway?')) return void begin(); await signOut().catch(() => {}); void begin(); }

function gate(old: C.Career | null) {
  const before = cloud.older(), name = h('input', { id: 'n', maxlength: 22, required: true, placeholder: 'Your team name' }), tag = h('input', { id: 't', maxlength: 4, required: true, placeholder: 'TAG' }), color = h('input', { id: 'c', type: 'color', value: '#1f5fa8' });
  const take = (b: C.Career) => { if (old && !confirm(`This replaces ${C.mine(old).name} in your account with ${C.mine(b).name}. Go on?`)) return; play(b); void cloud.adopt(c); };
  card(h('p', {}, `Build a five, draw the plan, and climb from the ${C.TIERS.at(-1)} to ${C.TIERS[0]}.`),
    old && h('div', { class: 'field' }, btn(`Continue with ${C.mine(old).name}`, () => play(old), { class: 'go' })),
    before && h('div', { class: 'field' }, btn(old ? `Use ${C.mine(before).name} from this browser instead` : `Continue with ${C.mine(before).name}`, () => take(before), { class: old ? '' : 'go' }), h('small', { class: 'soft' }, 'This career is only in this browser, from before there were accounts. It moves into your account, with your maps and plans.')),
    h('form', { onsubmit: (e: Event) => { e.preventDefault(); if (old && !confirm(`This replaces your career with ${C.mine(old).name}. Your own maps stay. Start again?`)) return; const next = C.newCareer(name.value.trim() || 'My Team', (tag.value.trim() || 'ME').toUpperCase(), color.value, crypto.getRandomValues(new Int32Array(1))[0]); if (old) C.bringMaps(next, old); play(next); save(); } },
      h('div', { class: 'field' }, h('label', { for: 'n' }, 'Team name'), name), h('div', { class: 'field' }, h('label', { for: 't' }, 'Short tag'), tag), h('div', { class: 'field' }, h('label', { for: 'c' }, 'Team colour'), color),
      h('div', { class: 'row' }, h('button', { type: 'submit', class: old || before ? '' : 'go' }, 'Start a new career'), importer())),
    h('p', { class: 'soft along' }, 'Signed in as ', h('b', {}, me!.name), '. ', btn('Sign out', () => void leave(), { class: 'link' })));
}
const importer = () => { const f = h('input', { type: 'file', accept: '.json', hidden: true, onchange: async () => { try { const next = C.parseSave(await f.files[0].text()); play(next); save(); } catch (e: any) { toast(e.message.startsWith('That') ? e.message : 'That file could not be read.'); } } }); return [f, btn('Import a save', () => f.click())]; };

// --- Shell -----------------------------------------------------------------------
const ctx: Ctx = { get c() { return c; }, save, show: (p) => show(p) };
const PAGES: Record<string, () => Kid> = { Office: office, Squad: () => squadPage(ctx), Tactics: () => tacticsPage(ctx), Maps: () => mapsPage(ctx), Market: () => marketPage(ctx), Armoury: armouryPage, Season: seasonPage, Club: clubPage };
const ADMIN = 'Admin', pages = (): Record<string, () => Kid> => (me?.admin ? { ...PAGES, [ADMIN]: () => adminPage(ctx) } : PAGES);
function show(p = page) {
  const same = p === page, y = scrollY; if (!same && p === ADMIN) adminAgain(); page = p;
  const me = C.mine(c);
  document.documentElement.style.setProperty('--mine', me.color);
  app.replaceChildren(h('div', { class: 'shell' }, h('nav', {}, h('div', { class: 'club' }, badge(me, 58), h('b', {}, me.name), h('small', { class: 'tm' }, flag(C.nation(c, me)), C.TIERS[me.div]), h('br'), h('small', {}, `${money(me.money)} in the bank`)), Object.keys(pages()).map((k) => btn([k, k === ADMIN && desk.waiting > 0 && h('span', { class: 'due', title: 'Maps waiting for you' }, desk.waiting)], () => show(k), { 'aria-current': k === p ? 'page' : undefined })), note), h('main', {}, pages()[p]())));
  scrollTo(0, same ? y : 0);
}
const act = (fn: () => unknown, bad = 'That is not possible right now.') => { if (fn() === false) toast(bad); save(); show(); };
const standings = (div: number, full: boolean) => h('table', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Team'), full && h('th', { class: 'n' }, 'Strength'), h('th', { class: 'n' }, 'Won'), h('th', { class: 'n' }, 'Lost'), h('th', { class: 'n' }, 'Rounds')),
  C.table(c, div).map((t, i) => h('tr', { class: [t.id === c.me && 'me', i < 2 && div > 0 && 'up', i > 5 && div < C.TIERS.length - 1 && 'down'].filter(Boolean).join(' ') }, h('td', {}, i + 1), h('td', {}, teamName(c, t)), full && h('td', { class: 'n' }, C.strength(c, t).toFixed(0)), h('td', { class: 'n' }, t.won), h('td', { class: 'n' }, t.lost), h('td', { class: 'n' }, (t.diff > 0 ? '+' : '') + t.diff))));

function office(): Kid {
  const me = C.mine(c), d = C.today(c)!, g = C.myGame(c), them = g && C.foe(c, g);
  return [head('Office', `${C.clock(c)} of ${c.days.length}`),
    h('div', { class: 'cols' },
      h('ol', { class: 'ladder', 'aria-label': 'Tier ladder' }, C.TIERS.map((t, i) => h('li', { class: i === me.div ? 'here' : i > me.div ? 'below' : '' }, t))),
      h('div', {}, h('section', { class: 'card' }, h('h2', {}, d.label),
        them ? [h('div', { class: 'versus' }, h('div', {}, badge(me, 84), h('b', {}, me.name), h('small', {}, flag(C.nation(c, me)), ` Strength ${C.strength(c, me).toFixed(0)}`)), h('span', { class: 'soft' }, 'against'), h('div', {}, badge(them, 84), h('b', {}, them.name), h('small', {}, flag(C.nation(c, them)), ` Strength ${C.strength(c, them).toFixed(0)}, ${C.TIERS[them.div]}`))), btn('Go to the match', prematch, { class: 'go' })]
          : [h('p', {}, 'You are out of the cup, so your team trains today.'), h('br'), btn('Train and continue', () => act(() => C.finishDay(c, null)), { class: 'go' })]),
        h('section', { class: 'card' }, h('h2', {}, C.TIERS[me.div]), standings(me.div, false))),
      h('div', {}, h('section', { class: 'card' }, h('h2', {}, 'Each match day'), h('p', {}, `Sponsors and fans bring ${money(C.income(me))}. Wages cost ${money(C.wages(c, me))}.`)), h('section', { class: 'card' }, h('h2', {}, 'News'), h('div', { class: 'news' }, c.news.slice(0, 20).map((n) => h('div', {}, h('small', {}, n.day), n.text)))))) ];
}

let sDiv = -1;
function seasonPage(): Kid {
  const div = sDiv < 0 ? C.mine(c).div : sDiv;
  return [head('Season', `Season ${c.season}. The top two go up and the bottom two go down.`),
    h('div', { class: 'two' }, h('section', { class: 'card' }, h('div', { class: 'row', style: 'margin-bottom:10px' }, C.TIERS.map((t, i) => btn(t, () => { sDiv = i; show(); }, { 'aria-pressed': i === div }))), standings(div, true)),
      h('section', { class: 'card' }, h('h2', {}, 'Your calendar'), h('table', {}, c.days.map((d, i) => { const g = C.myGame(c, d), t = g && C.foe(c, g), s = g?.score && (g.a === c.me ? g.score : [g.score[1], g.score[0]]); return h('tr', { class: i === c.day ? 'me' : '' }, h('td', {}, d.label), h('td', {}, t ? teamName(c, t) : d.kind === 'cup' && i >= c.day && !d.games.length ? 'To be drawn' : 'No match'), h('td', { class: 'n' }, s ? `${s[0] > s[1] ? 'Won' : 'Lost'} ${s[0]}-${s[1]}` : '')); }))))];
}

let eTeam = -1;
function clubPage(): Kid {
  const t = c.teams[eTeam < 0 ? c.me : eTeam], field = (label: string, el: any) => h('label', { class: 'field' }, label, el);
  const text = (v: string, max: number, fn: (v: string) => void, label?: string) => h('input', { value: v, maxlength: max, 'aria-label': label, onchange: (e: any) => act(() => { if (e.target.value.trim()) fn(e.target.value.trim()); }) });
  return [head('Club', 'Rename any team or player in your own career, and keep a copy of your save.'),
    h('div', { class: 'two' }, h('section', { class: 'card' }, h('h2', {}, 'Edit names'), field('Team', choose([...c.teams].sort((a, b) => a.div - b.div).map((x) => [String(x.id), `${x.name}, ${C.TIERS[x.div]}`]), String(t.id), (v) => { eTeam = +v; show(); }, 'Team to edit')),
      field('Name', text(t.name, 22, (v) => { t.name = v; })), field('Tag', text(t.tag, 4, (v) => { t.tag = v.toUpperCase(); })), field('Colour', h('input', { type: 'color', value: t.color, onchange: (e: any) => act(() => { t.color = e.target.value; }) })),
      h('h2', {}, 'Players'), C.squad(c, t).map((p) => h('div', { class: 'row', style: 'margin-bottom:6px' }, text(p.nick, 14, (v) => { p.nick = v; }, 'Nickname'), text(p.name, 30, (v) => { p.name = v; }, 'Full name')))),
      h('div', {}, h('section', { class: 'card' }, h('h2', {}, 'Record'), h('p', {}, `${C.mine(c).titles} league titles, ${C.mine(c).cups} cups, ${money(C.mine(c).fans)} fans.`)),
        accountCard(() => void leave()), h('section', { class: 'card' }, h('h2', {}, 'Save file'), h('p', { class: 'soft' }, 'A copy of your career on your own computer. You do not need it to play.'), h('br'), h('div', { class: 'row' }, btn('Export', () => { const u = URL.createObjectURL(new Blob([JSON.stringify(c)], { type: 'application/json' })); h('a', { href: u, download: `management-strike-season-${c.season}.json` }).click(); setTimeout(() => URL.revokeObjectURL(u), 1000); }), importer(), btn('Main menu', () => gate(c))))))];
}

// --- Match day --------------------------------------------------------------------
function prematch() {
  const me = C.mine(c), them = C.foe(c, C.myGame(c)!);
  app.replaceChildren(h('main', { class: 'wide' }, head(`${me.name} against ${them.name}`, `Ban one map. They ban one too, and ${pool().length > 3 ? 'the match is drawn from the rest' : 'you play on the one that is left'}.`, btn('Back', () => show('Office'))),
    h('div', { class: 'maps' }, pool().map((a) => { const i = fitMap(h('canvas', { width: 480, height: 300 }), mapImage(a)); return btn([i, h('b', {}, `Ban ${a.name}`), h('small', {}, `You know it ${Math.round(me.maps[a.id])}, they know it ${Math.round(them.maps[a.id])}`), h('small', {}, a.about)], () => { const r = C.draftMap(c, a.id); save(); ready(r.map, r.theirBan); }); }))));
}
const PLANS: [side: 'atk' | 'def', eco: boolean, label: string][] = [['atk', false, 'Terrorist'], ['def', false, 'Counter-Terrorist'], ['atk', true, 'Terrorist eco'], ['def', true, 'Counter-Terrorist eco']];
/** A plan picker for one kind of round, with Auto on top. */
const planChoice = (map: string, side: 'atk' | 'def', eco: boolean, label: string, then: () => void) => choose([[AUTO, 'Auto'], ...C.tacticsFor(c, map, side, eco).map((t): [string, string] => [t.id, t.name])], C.isAuto(c, map, side, eco) ? AUTO : C.tactic(c, map, side, eco).id, (v) => { C.setPlan(c, map, side, v, eco); save(); then(); }, label);
function ready(map: string, theirBan: string) {
  const stage = h('div', {}), look = (side: 'atk' | 'def', eco: boolean) => stage.replaceChildren(planCanvas(C.tactic(c, map, side, eco)));
  const pickPlan = ([side, eco, label]: (typeof PLANS)[number]) => h('label', { class: 'field' }, label, planChoice(map, side, eco, label, () => look(side, eco)));
  look('atk', false);
  app.replaceChildren(h('main', { class: 'wide' }, head(`You play on ${ARENA.get(map)!.name}`, `They banned ${ARENA.get(theirBan)!.name}. You can change plans between rounds.`), h('div', { class: 'edit' }, stage, h('div', { class: 'card' }, PLANS.map(pickPlan), h('p', { class: 'soft hint' }, 'Auto picks a plan every round, from your results and what you have seen of this opponent.'), scouting(map), btn('Start match', () => watch(C.buildMatch(c, map)), { class: 'go' })))));
}

/** What earlier matches on this map say about today's opponent. */
function scouting(map: string): Kid {
  const them = C.foe(c, C.myGame(c)!), n = C.notesOn(c, them.id, map); if (!n || n[0] + n[1] < 5) return null;
  const a = Math.round((100 * n[0]) / (n[0] + n[1])), side = n[2] ? n[3] / n[2] : 0;
  return h('p', { class: 'scout' }, h('b', {}, `Scouting ${them.name}`), h('br'), `As Terrorists they went to A in ${a}% of ${n[0] + n[1]} rounds. `, Math.abs(side) > 0.06 ? `As Counter-Terrorists they lean to ${side > 0 ? 'A' : 'B'}.` : 'As Counter-Terrorists they cover both sites.');
}

function watch(m: Match) {
  let speed = 1, paused = false, acc = 0, last = performance.now(), shown = '', done = false, scale = 1;
  const shade = (team: 0 | 1) => SIDE_COLOR[team === m.tr ? 'atk' : 'def'];
  const canvas = h('canvas', { 'aria-label': 'Live match seen from above' }) as HTMLCanvasElement, g = canvas.getContext('2d')!, scene = new Scene(m), map = m.arena.id;
  const board = h('div', { class: 'board' }), L = h('div', { class: 'five' }), R = h('div', { class: 'five right' }), feed = h('div', { class: 'feed' }), call = h('div', { class: 'call', role: 'status' }), hist = h('div', { class: 'history' }), tools = h('div', { class: 'tools' }), buys = h('div', { class: 'buys' }), planTag = h('div', { class: 'plantag' }), cheer = h('div', { class: 'cheer', role: 'status', hidden: true });
  const toggle = (label: string, k: 'cones' | 'steps' | 'labels' | 'auto' | 'under' | 'blood') => btn(label, () => { scene[k] = !scene[k]; if (k === 'auto' && !scene.auto) scene.home(); drawTools(); }, { 'aria-pressed': scene[k] });
  const later = () => toast('Used from the next round.');
  const drawTools = () => { tools.replaceChildren(
    h('div', { class: 'grp play' }, h('div', { class: 'seg' }, btn(paused ? 'Play' : 'Pause', () => { paused = !paused; drawTools(); }, { class: paused ? 'go' : '' }), [1, 2, 4, 8].map((n) => btn(`${n}x`, () => { speed = n; paused = false; drawTools(); }, { 'aria-pressed': !paused && n === speed }))), h('div', { class: 'seg' }, btn('Skip round', () => m.skip(false)), btn('Finish match', () => m.skip(true)))),
    h('div', { class: 'grp plan' }, PLANS.map(([side, eco, label]) => h('label', { 'data-k': `${side}${eco}` }, h('span', {}, label), planChoice(map, side, eco, label, later))),
      h('label', {}, h('span', {}, 'Buying'), choose([['auto', 'Auto'], ['save', 'Save money'], ['force', 'Force buy']], c.buying, (v) => { c.buying = v as Buying; save(); later(); }, 'How to spend'))),
    h('div', { class: 'grp view' }, toggle('Vision', 'cones'), toggle('Footsteps', 'steps'), toggle('Weapon names', 'labels'), toggle('Blood', 'blood'), toggle('Follow action', 'auto'), m.arena.under?.includes('1') && toggle('Floor below', 'under'))); marked = ''; markPlan(); };
  /** Lights up the plan being played right now. */
  let marked = '';
  /** The team on the left of the screen: the one that starts on the left of the map, so it changes at half-time. Where teams start above and below each other, yours. */
  let left: 0 | 1 = 0, sided = -1;
  const takeSides = () => {
    if (sided === m.tr) return; const { atk, def } = m.arena, gap = m.tr === 0 ? atk.x - def.x : def.x - atk.x;
    if (sided >= 0 && !m.over) toast('The teams change sides.'); sided = m.tr; left = gap > 6 ? 1 : 0;
  };
  const markPlan = () => {
    const side = m.tr === 0 ? 'atk' : 'def', t = m.sides[0][side], k = `${side}${!!t.eco}`, why = m.sides[0].why?.[t.id], key = [k, t.id, why, m.round].join(); if (key === marked) return; marked = key;
    for (const el of tools.querySelectorAll('[data-k]') as NodeListOf<HTMLElement>) { const now = el.dataset.k === k, auto = el.querySelector('option[value="auto"]'); el.classList.toggle('now', now); if (auto) auto.textContent = now && why ? `Auto: ${t.name}` : 'Auto'; }
    planTag.style.setProperty('--c', shade(0)); planTag.replaceChildren(h('small', {}, `${side === 'atk' ? 'Terrorist' : 'Counter-Terrorist'}${t.eco ? ' eco' : ''} plan`, why && h('i', {}, 'Auto')), h('b', {}, t.name), why ? h('span', { title: why }, why) : '');
  };
  const other = () => (1 - left) as 0 | 1;
  /** Players left on each side, and who is on their own. */
  const headcount = () => {
    const up = ([0, 1] as const).map((t) => m.f.filter((f) => f.team === t && f.hp > 0)), solo = up.findIndex((l, i) => l.length === 1 && up[1 - i].length > 0), tint = (t: 0 | 1) => `color:color-mix(in srgb, ${shade(t)} 60%, white)`;
    const pips = (t: 0 | 1) => h('span', { class: 'pips', style: `--c:${shade(t)}` }, Array.from({ length: 5 }, (_, i) => h('i', { class: (t !== left ? i < up[t].length : i >= 5 - up[t].length) ? 'on' : '' })));
    const count = h('div', { class: 'count', 'aria-label': `${up[left].length} against ${up[1 - left].length}` }, pips(left), h('b', {}, h('span', { style: tint(left) }, up[left].length), 'v', h('span', { style: tint(other()) }, up[1 - left].length)), pips(other()));
    // Takes the place of the round number, so the page never jumps.
    return { count, solo: solo >= 0 && m.phase !== 'end' && h('small', { class: 'solo' }, up[0].length === up[1].length ? `${up[left][0].p.nick} against ${up[1 - left][0].p.nick}` : `${up[solo][0].p.nick} alone against ${up[1 - solo].length}`) };
  };
  /** A banner for a 4K, an ace or a won clutch. Only rebuilt when it changes, so it animates once. */
  let cheered: object | null = null;
  const celebrate = (now: number) => {
    const l = m.feats.filter((x) => x.round === now && m.t - x.t < 3.2), x = l.find((q) => q.kind === 'Ace') ?? l.at(-1) ?? null; if (x === cheered) return; cheered = x; cheer.hidden = !x; if (!x) return;
    const left = m.alone[x.by.team], also = x.kind === 'Ace' && left > 1 && m.alive(x.by.team).every((f) => f === x.by);
    cheer.className = `cheer ${x.kind === 'Ace' ? 'ace' : ''}`; cheer.style.setProperty('--c', shade(x.by.team)); cheer.replaceChildren(h('div', {}, face(x.by.p, shade(x.by.team), 58), h('div', {}, h('b', {}, x.kind === 'Clutch' ? `1v${x.n} clutch` : x.kind === 'Ace' ? 'Ace!' : '4K'), h('span', {}, x.kind === 'Clutch' ? `${x.by.p.nick} wins it alone` : x.kind === 'Ace' ? `${x.by.p.nick} took out all five${also ? `, winning a 1v${left}` : ''}` : `${x.by.p.nick} has four kills this round`))));
  };
  canvas.onwheel = (e) => { e.preventDefault(); scene.move(0, 0, Math.exp(-e.deltaY * 0.0015), scale); drawTools(); };
  canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = (e) => { if (!canvas.hasPointerCapture(e.pointerId) || (!e.movementX && !e.movementY)) return; const was = scene.auto, r = canvas.width / canvas.clientWidth; scene.move(e.movementX * r, e.movementY * r, 1, scale); if (was) drawTools(); };
  const gear = (k: Parameters<typeof gearIcon>[0], label: string, text: string | number = '', col?: string) => h('span', { class: 'gear', title: label }, h('img', { src: gearIcon(k, col), alt: label }), text);
  /** One gun line: picture, name, bullets in the magazine, and a mark for each spare magazine. */
  const armed = (f: Fighter, x: Fighter['side'], sub = false) => h('div', { class: `arm${sub ? ' sub' : ''}${f.gun === x.gun ? ' on' : ''}` }, h('img', { src: gunIcon(x.gun.id, '#e9ecf5'), alt: '' }), h('span', {}, x.gun.name),
    f.hp > 0 && f.reload && inHand(f) === x ? h('em', {}, 'reloading') : h('b', { class: x.mag <= x.gun.mag * 0.3 ? 'low' : '' }, x.mag), h('i', { class: 'mags', title: `${x.spare} spare magazines` }, Array.from({ length: x.spare }, () => h('i'))));
  const guy = (f: Fighter) => { const up = f.hp > 0; return h('div', { class: `guy${up ? '' : ' dead'}`, style: `--c:${shade(f.team)}` }, face(f.p, shade(f.team), 40),
    h('div', { class: 'info' }, h('div', { class: 'line' }, h('b', {}, `${f.slot + 1} ${f.p.nick} `, flag(f.p.country, 10)), h('span', {}, `${f.k} / ${f.d}`)), h('div', { class: 'line cash' }, h('span', {}, `$${money(f.money)}`, m.t < 6 && m.phase === 'live' && f.bought.length > 0 && h('em', {}, ` -$${money(f.bought.reduce((n, x) => n + x.cost, 0))}`)), up && f.blind > m.t ? h('small', { class: 'dazed' }, 'blinded') : up && f.quiet && f.moving && m.t >= 6 && h('small', {}, 'walking'), up && m.charge.by === f && m.charge.state === 'held' && gear('bomb', 'Carries the bomb', '', '#f0b83f'))),
    // Every card has the same rows, alive or dead, so nothing moves during a round.
    h('div', { class: 'kitbag' }, f.main && armed(f, f.main), armed(f, f.side, !!f.main), h('div', { class: `arm sub${f.gun.id === 'knife' ? ' on' : ''}` }, h('img', { src: gunIcon('knife', '#e9ecf5'), alt: '' }), h('span', {}, 'Knife')), !f.main && h('div', { class: 'arm sub' }),
      h('div', { class: 'line' }, gear('health', 'Health', Math.ceil(f.hp), f.hp > 30 ? '#6fd46a' : '#ff6a48'), up && f.armor > 0 && gear('kevlar', 'Kevlar', Math.ceil(f.armor)), up && f.helmet && gear('helmet', 'Helmet'), up && f.kit && gear('kit', 'Defuse kit', '', '#4fc3e8'), h('span', { class: 'bag' }, up && f.nades.map((n) => h('img', { src: gunIcon(n), alt: n, title: n }))))),
    h('div', { class: 'hp' }, h('i', { style: `width:${Math.max(0, f.hp)}%` }))); };
  /** One line on what a team brought: guns, armour, kits and grenades. */
  const loadout = (team: 0 | 1) => {
    const five = m.f.filter((f) => f.team === team), guns = new Map<string, [number, string]>(), count = (n: number, src: string, label: string, kind = '') => n > 0 && h('span', { title: label, class: kind }, h('img', { src, alt: label }), n);
    for (const f of five) { const { gun } = f.main ?? f.side; guns.set(gun.id, [(guns.get(gun.id)?.[0] ?? 0) + 1, gun.name]); }
    return h('div', { style: `--c:${shade(team)}` }, h('b', {}, m.economy[team].kind), [...guns].sort((a, b) => b[1][0] - a[1][0]).map(([id, [n, name]]) => count(n, gunIcon(id as keyof typeof GUNS, '#e9ecf5'), name)), h('i', {}),
      count(five.filter((f) => f.armor > 0).length, gearIcon('kevlar'), 'Kevlar'), count(five.filter((f) => f.helmet).length, gearIcon('helmet'), 'Helmet'), count(five.filter((f) => f.kit).length, gearIcon('kit', '#4fc3e8'), 'Defuse kit'),
      NADES.map((k) => count(five.reduce((n, f) => n + f.nades.filter((x) => x === k).length, 0), gunIcon(k), k, 'n')));
  };
  let painted = 0;
  const paint = (dt: number) => {
    const r = Math.min(2, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * r), hh = Math.round(canvas.clientHeight * r);
    if (w && (canvas.width !== w || canvas.height !== hh)) { canvas.width = w; canvas.height = hh; }
    scale = scene.draw(g, paused || m.over ? 1 : acc / 0.1, dt, paused ? 0 : speed);
    const t = Math.max(0, Math.ceil(m.clock)), key = [m.score, t, m.phase, m.tr, m.f.map((f) => [Math.round(f.hp), f.gun.id, inHand(f).mag, f.reload, f.nades.length, f.money, f.kit, f.quiet, f.blind > m.t, m.charge.by === f]), m.kills.length, m.t < 6, m.round, m.feats.filter((x) => m.t - x.t < 3.2).length].join();
    // Bullets change many times a second, so refresh the panels at most ten times a second.
    if (key === shown || (performance.now() - painted < 100 && !m.over)) return;
    shown = key; painted = performance.now(); takeSides(); board.classList.toggle('flip', left === 1); L.classList.toggle('ours', left === 0); R.classList.toggle('ours', left === 1);
    const side = (i: 0 | 1) => h('div', { class: 't' }, h('img', { src: crest(i ? C.foe(c, C.myGame(c)!).id : c.me, m.sides[i].tag, m.sides[i].color), alt: '', class: 'crest', style: 'height:50px' }), h('div', {}, flag(C.nation(c, i ? C.foe(c, C.myGame(c)!) : C.mine(c)), 15), ' ', m.sides[i].name, !i && h('em', { class: 'you' }, 'You'), h('small', { style: `color:color-mix(in srgb, ${shade(i)} 60%, white)` }, `${m.tr === i ? 'TR' : 'CT'}, ${m.economy[i].kind.toLowerCase()}, $${money(m.economy[i].value)} of equipment`), h('small', { class: 'soft' }, `Loss bonus $${money(m.economy[i].loss)}`)), h('span', { class: 's', style: `color:color-mix(in srgb, ${shade(i)} 65%, white)` }, m.score[i]));
    const heads = headcount();
    board.replaceChildren(side(left), planTag, h('div', { class: 'mid' }, h('b', { class: m.phase === 'set' ? 'hot' : '' }, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`), heads.solo || h('small', {}, m.phase === 'set' ? 'Bomb planted' : `Round ${m.round + (m.phase === 'end' ? 0 : 1)}, first to ${m.goal}`), heads.count), side(other()));
    L.replaceChildren(...m.f.filter((f) => f.team === left).map(guy)); R.replaceChildren(...m.f.filter((f) => f.team !== left).map(guy));
    const now = m.phase === 'end' ? m.round - 1 : m.round, name = (f: Match['f'][number]) => h('b', { style: `color:color-mix(in srgb, ${shade(f.team)} 50%, white)` }, f.p.nick);
    feed.replaceChildren(...m.kills.filter((k) => k.round === now).slice(-5).map((k) => h('div', {}, name(k.by), h('img', { src: gunIcon(k.gun, k.gun in GUNS ? '#ffffff' : undefined), alt: k.gun in GUNS ? GUNS[k.gun as keyof typeof GUNS].name : k.gun }), k.head && h('img', { src: gearIcon('head', '#ffffff'), alt: 'headshot', class: 'hs' }), name(k.who))));
    call.hidden = m.phase !== 'end'; if (m.winner !== null) { const got = (t: number) => Math.max(...m.f.filter((f) => f.team === t).map((f) => f.income)); call.replaceChildren(`${m.sides[m.winner].name}: ${m.message}`, h('small', {}, `Round income up to $${money(got(0))} for ${m.sides[0].tag}, $${money(got(1))} for ${m.sides[1].tag}`)); }
    buys.hidden = m.t > 6 || m.phase !== 'live'; if (!buys.hidden) buys.replaceChildren(loadout(left), loadout(other())); markPlan();
    celebrate(now);
    hist.replaceChildren(...m.log.map((x) => h('i', { style: `background:${SIDE_COLOR[x.side]}`, title: `${m.sides[x.winner].name}: ${x.how}` })));
  };
  const loop = (now: number) => {
    if (done || !canvas.isConnected) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!paused) { acc += dt * speed; while (acc >= 0.1) { acc -= 0.1; m.step(); } }
    paint(dt);
    if (m.over) { done = true; finish(m); return; }
    requestAnimationFrame(loop);
  };
  app.replaceChildren(h('div', { class: 'match' }, board, h('div', { class: 'pitch', style: shape(m.arena) }, L, h('div', { class: 'stage' }, canvas, feed, call, cheer, buys), R), hist, tools));
  drawTools(); scrollTo(0, 0); requestAnimationFrame(loop);
}
/** Counts the result, then shows it. What it changed is worked out from how things stood before. */
function finish(m: Match) {
  const me = C.mine(c), them = C.foe(c, C.myGame(c)!), was = { money: me.money, day: C.today(c)!, tier: me.div, foeTier: them.div, place: C.table(c, me.div).findIndex((t) => t.id === me.id) + 1 };
  C.finishDay(c, m); save(); app.replaceChildren(reportPage(ctx, m, them, was) as Node); scrollTo(0, 0);
}

// Right click does nothing in the game: no browser menu, and no accidental edits on the maps. Only the map editor uses it, to pick up what is there.
addEventListener('contextmenu', (e) => e.preventDefault(), true);
addEventListener('pointerdown', (e) => { if (e.button === 2 && !(e.target as Element).matches('.mapedit .table2 > canvas')) e.stopPropagation(); }, true);
await begin();
if (import.meta.env.DEV) Object.assign(window, { C });
