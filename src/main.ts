import './style.css';
import { ARENA, ARENAS } from './engine/maps.ts';
import { AUTO } from './engine/auto.ts';
import { NADES, ROLES, STATS, STAT_INFO, overall, type Player, type Role, type Stat } from './engine/types.ts';
import { GUNS, inHand, type Buying, type Fighter, type Match } from './engine/match.ts';
import { armouryPage } from './armoury.ts';
import * as C from './engine/career.ts';
import { SIDE_COLOR, VH, VW, crest, gearIcon, gunIcon, mapImage, portrait } from './art.ts';
import { Scene } from './scene.ts';
import { planCanvas, tacticsPage } from './tactics.ts';
import { mapsPage } from './mapeditor.ts';
import { btn, choose, h, head, money, toast, type Ctx, type Kid } from './ui.ts';

const badge = (t: C.Team, size = 26) => h('img', { src: crest(t.id, t.tag, t.color), alt: '', class: 'crest', style: `height:${size}px` });
const face = (p: Player, color: string, size = 42) => h('img', { src: portrait(p.id, color), alt: '', class: 'face', style: `width:${size}px;height:${size}px` });
const grade = (v: number) => h('span', { class: 'stat', style: `--v:${Math.round(v)}%;--h:${Math.max(0, Math.min(140, (v - 30) * 2.3))}` }, Math.round(v));

// Careers from before the game was renamed are still found under the old key.
const app = document.getElementById('app')!, KEY = 'management-strike', OLD_KEY = 'eco-round';
let c: C.Career, page = 'Office';
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { toast('This browser could not save your career. Export it from Club.'); } };
const load = () => { try { const s = localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY); return s ? C.parseSave(s) : null; } catch { return null; } };

// --- Start -----------------------------------------------------------------------
function gate() {
  const old = load(), name = h('input', { id: 'n', maxlength: 22, required: true, placeholder: 'Your team name' }), tag = h('input', { id: 't', maxlength: 4, required: true, placeholder: 'TAG' }), color = h('input', { id: 'c', type: 'color', value: '#1f5fa8' });
  app.replaceChildren(h('div', { class: 'gate' }, h('div', { class: 'card' }, h('h1', {}, 'Management Strike'), h('p', {}, 'Build a five, draw the plan, and climb from Tier 4 to Tier S.'),
    old && h('div', { class: 'field' }, btn(`Continue with ${C.mine(old).name}`, () => { c = old; show('Office'); }, { class: 'go' })),
    h('form', { onsubmit: (e: Event) => { e.preventDefault(); if (old && !confirm(`This replaces your career with ${C.mine(old).name}. Start again?`)) return; c = C.newCareer(name.value.trim() || 'My Team', (tag.value.trim() || 'ME').toUpperCase(), color.value, crypto.getRandomValues(new Int32Array(1))[0]); save(); show('Office'); } },
      h('div', { class: 'field' }, h('label', { for: 'n' }, 'Team name'), name), h('div', { class: 'field' }, h('label', { for: 't' }, 'Short tag'), tag), h('div', { class: 'field' }, h('label', { for: 'c' }, 'Team colour'), color),
      h('div', { class: 'row' }, h('button', { type: 'submit', class: old ? '' : 'go' }, 'Start a new career'), importer())))));
}
const importer = () => { const f = h('input', { type: 'file', accept: '.json', hidden: true, onchange: async () => { try { c = C.parseSave(await f.files[0].text()); save(); show('Office'); } catch (e: any) { toast(e.message.startsWith('That') ? e.message : 'That file could not be read.'); } } }); return [f, btn('Import a save', () => f.click())]; };

// --- Shell -----------------------------------------------------------------------
const ctx: Ctx = { get c() { return c; }, save, show: (p) => show(p) };
const PAGES: Record<string, () => Kid> = { Office: office, Squad: squadPage, Tactics: () => tacticsPage(ctx), Maps: () => mapsPage(ctx), Market: marketPage, Armoury: armouryPage, Season: seasonPage, Club: clubPage };
function show(p = page) {
  const same = p === page, y = scrollY; page = p;
  const me = C.mine(c);
  document.documentElement.style.setProperty('--mine', me.color);
  app.replaceChildren(h('div', { class: 'shell' }, h('nav', {}, h('div', { class: 'club' }, badge(me, 58), h('b', {}, me.name), h('small', {}, C.TIERS[me.div]), h('br'), h('small', {}, `${money(me.money)} in the bank`)), Object.keys(PAGES).map((k) => btn(k, () => show(k), { 'aria-current': k === p ? 'page' : undefined }))), h('main', {}, PAGES[p]())));
  scrollTo(0, same ? y : 0);
}
const act = (fn: () => unknown, bad = 'That is not possible right now.') => { if (fn() === false) toast(bad); save(); show(); };
const standings = (div: number, full: boolean) => h('table', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Team'), full && h('th', { class: 'n' }, 'Strength'), h('th', { class: 'n' }, 'Won'), h('th', { class: 'n' }, 'Lost'), h('th', { class: 'n' }, 'Rounds')),
  C.table(c, div).map((t, i) => h('tr', { class: [t.id === c.me && 'me', i < 2 && div > 0 && 'up', i > 5 && div < C.TIERS.length - 1 && 'down'].filter(Boolean).join(' ') }, h('td', {}, i + 1), h('td', {}, h('span', { class: 'tm' }, badge(t), t.name)), full && h('td', { class: 'n' }, C.strength(c, t).toFixed(0)), h('td', { class: 'n' }, t.won), h('td', { class: 'n' }, t.lost), h('td', { class: 'n' }, (t.diff > 0 ? '+' : '') + t.diff))));

function office(): Kid {
  const me = C.mine(c), d = C.today(c)!, g = C.myGame(c), them = g && C.foe(c, g);
  return [head('Office', `${C.clock(c)} of ${c.days.length}`),
    h('div', { class: 'cols' },
      h('ol', { class: 'ladder', 'aria-label': 'Tier ladder' }, C.TIERS.map((t, i) => h('li', { class: i === me.div ? 'here' : i > me.div ? 'below' : '' }, t))),
      h('div', {}, h('section', { class: 'card' }, h('h2', {}, d.label),
        them ? [h('div', { class: 'versus' }, h('div', {}, badge(me, 84), h('b', {}, me.name), h('small', {}, `Strength ${C.strength(c, me).toFixed(0)}`)), h('span', { class: 'soft' }, 'against'), h('div', {}, badge(them, 84), h('b', {}, them.name), h('small', {}, `Strength ${C.strength(c, them).toFixed(0)}, ${C.TIERS[them.div]}`))), btn('Go to the match', prematch, { class: 'go' })]
          : [h('p', {}, 'You are out of the cup, so your team trains today.'), h('br'), btn('Train and continue', () => act(() => C.finishDay(c, null)), { class: 'go' })]),
        h('section', { class: 'card' }, h('h2', {}, C.TIERS[me.div]), standings(me.div, false))),
      h('div', {}, h('section', { class: 'card' }, h('h2', {}, 'Each match day'), h('p', {}, `Sponsors and fans bring ${money(C.income(me))}. Wages cost ${money(C.wages(c, me))}.`)), h('section', { class: 'card' }, h('h2', {}, 'News'), h('div', { class: 'news' }, c.news.slice(0, 20).map((n) => h('div', {}, h('small', {}, n.day), n.text)))))) ];
}

const statHeads = () => STATS.map((s) => h('th', { title: STAT_INFO[s][1] }, STAT_INFO[s][0]));
const who = (p: Player, color = C.mine(c).color) => h('td', {}, h('span', { class: 'tm' }, face(p, color), h('span', {}, h('b', {}, p.nick), h('br'), h('small', {}, `${p.name}, ${p.country}, ${p.age}`))));
function squadPage(): Kid {
  const me = C.mine(c), move = (i: number, by: number) => act(() => { const [x] = me.ids.splice(i, 1); me.ids.splice(i + by, 0, x); });
  return [head('Squad', 'The first five play. Their order is their number in your tactics, and number 3 carries the charge.'),
    h('div', { class: 'card scroll' }, h('table', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Player'), h('th', {}, 'Role'), h('th', {}, 'Overall'), statHeads(), h('th', {}, 'Energy'), h('th', {}, 'Train'), h('th', {}, 'K / D'), h('th', {}, '')),
      C.squad(c, me).map((p, i) => h('tr', { class: i === 5 ? 'split' : '' }, h('td', {}, i < 5 ? i + 1 : 'Bench'), who(p),
        h('td', {}, choose(ROLES.map((r) => [r, r]), p.role, (v) => act(() => { p.role = v as Role; }), `Role for ${p.nick}`)), h('td', {}, grade(overall(p)), h('small', {}, ` max ${p.potential}`)), STATS.map((s) => h('td', {}, grade(p.stats[s]))), h('td', { class: 'n' }, `${Math.round(p.energy)}%`),
        h('td', {}, choose(STATS.map((s) => [s, STAT_INFO[s][0]]), p.focus, (v) => act(() => { p.focus = v as Stat; }), `Training for ${p.nick}`)), h('td', { style: 'white-space:nowrap' }, `${p.kills} / ${p.deaths}`),
        h('td', {}, h('div', { class: 'acts' }, btn('▲', () => move(i, -1), { disabled: i === 0, 'aria-label': `Move ${p.nick} up` }), btn('▼', () => move(i, 1), { disabled: i === me.ids.length - 1, 'aria-label': `Move ${p.nick} down` }), btn(c.listed.includes(p.id) ? 'Unlist' : 'Sell', () => act(() => { c.listed = c.listed.includes(p.id) ? c.listed.filter((x) => x !== p.id) : [...c.listed, p.id]; }), { title: 'Put on the transfer list' }), btn('Release', () => { if (confirm(`Release ${p.nick} for nothing?`)) act(() => C.release(c, p.id)); }, { disabled: me.ids.length <= C.SQUAD_MIN }))))))),
    h('div', { class: 'two', style: 'margin-top:18px' },
      h('section', { class: 'card' }, h('h2', {}, 'Training'), h('p', { class: 'soft' }, 'Hard sessions teach more but leave players tired, and tired players perform worse.'), h('br'), h('div', { class: 'row' }, (['light', 'normal', 'hard'] as const).map((k) => btn(k[0].toUpperCase() + k.slice(1), () => act(() => { c.intensity = k; }), { 'aria-pressed': c.intensity === k })))),
      h('section', { class: 'card' }, h('h2', {}, 'Map practice'), h('p', { class: 'soft' }, 'Knowing a map helps your team rotate and retake.'), h('br'), h('div', { class: 'row' }, ARENAS.map((a) => btn(`${a.name} ${Math.round(me.maps[a.id])}`, () => act(() => { c.practice = a.id; }), { 'aria-pressed': c.practice === a.id })))))];
}

// --- Market ----------------------------------------------------------------------
let mRole = '', mFrom = 'can', mSort = 'overall';
function marketPage(): Kid {
  const me = C.mine(c), owner = new Map(c.teams.flatMap((t) => t.ids.map((i) => [i, t] as const)));
  const list = Object.values(c.players).filter((p) => !me.ids.includes(p.id) && (!mRole || p.role === mRole) && (mFrom === 'all' || (mFrom === 'free' ? !owner.has(p.id) : !C.blocked(c, p.id))))
    .sort((x, y) => (mSort === 'overall' ? overall(y) - overall(x) : mSort === 'potential' ? y.potential - x.potential : mSort === 'fee' ? C.asking(c, x.id) - C.asking(c, y.id) : y.stats[mSort as Stat] - x.stats[mSort as Stat])).slice(0, 40);
  return [head('Market', `${money(me.money)} available. ${me.ids.length} of ${C.SQUAD_MAX} places used.`,
    choose([['can', 'I can sign'], ['free', 'Free agents'], ['all', 'Everyone']], mFrom, (v) => { mFrom = v; show(); }, 'Who to show'), choose([['', 'Any role'], ...ROLES.map((r): [string, string] => [r, r])], mRole, (v) => { mRole = v; show(); }, 'Role'),
    choose([['overall', 'Best overall'], ['potential', 'Most potential'], ['fee', 'Lowest fee'], ...STATS.map((s): [string, string] => [s, `Best ${STAT_INFO[s][0].toLowerCase()}`])], mSort, (v) => { mSort = v; show(); }, 'Sort by')),
    c.offers.length > 0 && h('section', { class: 'card', style: 'margin-bottom:18px' }, h('h2', {}, 'Offers for your players'), c.offers.map((o) => h('div', { class: 'row', style: 'margin-top:6px' }, h('span', {}, `${c.teams[o.team].name} offer ${money(o.fee)} for ${c.players[o.player].nick}, valued at ${money(C.value(c.players[o.player]))}.`), btn('Accept', () => act(() => C.acceptOffer(c, o), 'You need at least five players left.')), btn('Decline', () => act(() => { c.offers = c.offers.filter((x) => x !== o); }))))),
    h('div', { class: 'card scroll' }, list.length ? h('table', {}, h('tr', {}, h('th', {}, 'Player'), h('th', {}, 'Role'), h('th', {}, 'Overall'), statHeads(), h('th', {}, 'Team'), h('th', { class: 'n' }, 'Wage'), h('th', { class: 'n' }, 'Fee'), h('th', {}, '')),
      list.map((p) => { const no = C.blocked(c, p.id), t = owner.get(p.id); return h('tr', {}, who(p, t?.color ?? '#6b7280'), h('td', {}, p.role), h('td', {}, grade(overall(p)), h('small', {}, ` max ${p.potential}`)), STATS.map((s) => h('td', {}, grade(p.stats[s]))), h('td', {}, t ? h('span', { class: 'tm' }, badge(t), t.name) : 'Free agent'), h('td', { class: 'n' }, money(C.wage(p))), h('td', { class: 'n' }, money(C.asking(c, p.id))), h('td', {}, no ? h('small', {}, no) : btn('Sign', () => act(() => C.sign(c, p.id))))); })) : h('p', {}, 'Nobody matches. Try showing everyone.'))];
}

let sDiv = -1;
function seasonPage(): Kid {
  const div = sDiv < 0 ? C.mine(c).div : sDiv;
  return [head('Season', `Season ${c.season}. The top two go up and the bottom two go down.`),
    h('div', { class: 'two' }, h('section', { class: 'card' }, h('div', { class: 'row', style: 'margin-bottom:10px' }, C.TIERS.map((t, i) => btn(t, () => { sDiv = i; show(); }, { 'aria-pressed': i === div }))), standings(div, true)),
      h('section', { class: 'card' }, h('h2', {}, 'Your calendar'), h('table', {}, c.days.map((d, i) => { const g = C.myGame(c, d), t = g && C.foe(c, g), s = g?.score && (g.a === c.me ? g.score : [g.score[1], g.score[0]]); return h('tr', { class: i === c.day ? 'me' : '' }, h('td', {}, d.label), h('td', {}, t ? h('span', { class: 'tm' }, badge(t), t.name) : d.kind === 'cup' && i >= c.day && !d.games.length ? 'To be drawn' : 'No match'), h('td', { class: 'n' }, s ? `${s[0] > s[1] ? 'Won' : 'Lost'} ${s[0]}-${s[1]}` : '')); }))))];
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
        h('section', { class: 'card' }, h('h2', {}, 'Save file'), h('p', { class: 'soft' }, 'Your career saves in this browser after every change.'), h('br'), h('div', { class: 'row' }, btn('Export', () => { const u = URL.createObjectURL(new Blob([JSON.stringify(c)], { type: 'application/json' })); h('a', { href: u, download: `management-strike-season-${c.season}.json` }).click(); setTimeout(() => URL.revokeObjectURL(u), 1000); }), importer(), btn('Main menu', gate)))))];
}

// --- Match day --------------------------------------------------------------------
function prematch() {
  const me = C.mine(c), them = C.foe(c, C.myGame(c)!);
  app.replaceChildren(h('main', { class: 'wide' }, head(`${me.name} against ${them.name}`, 'Ban one map. They ban one too, and the match is drawn from the rest.', btn('Back', () => show('Office'))),
    h('div', { class: 'maps' }, ARENAS.map((a) => { const i = h('canvas', { width: 480, height: 300 }); i.getContext('2d')!.drawImage(mapImage(a), 0, 0, 480, 300); return btn([i, h('b', {}, `Ban ${a.name}`), h('small', {}, `You know it ${Math.round(me.maps[a.id])}, they know it ${Math.round(them.maps[a.id])}`), h('small', {}, a.about)], () => { const r = C.draftMap(c, a.id); save(); ready(r.map, r.theirBan); }); }))));
}
const PLANS: [side: 'atk' | 'def', eco: boolean, label: string][] = [['atk', false, 'Attack'], ['def', false, 'Defence'], ['atk', true, 'Eco attack'], ['def', true, 'Eco defence']];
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
  return h('p', { class: 'scout' }, h('b', {}, `Scouting ${them.name}`), h('br'), `They attacked A in ${a}% of ${n[0] + n[1]} rounds. `, Math.abs(side) > 0.06 ? `Their defence leans to ${side > 0 ? 'A' : 'B'}.` : 'Their defence is balanced.');
}

function watch(m: Match) {
  let speed = 1, paused = false, acc = 0, last = performance.now(), shown = '', done = false, scale = 1;
  const shade = (team: 0 | 1) => SIDE_COLOR[team === m.tr ? 'atk' : 'def'];
  const canvas = h('canvas', { 'aria-label': 'Live match seen from above' }) as HTMLCanvasElement, g = canvas.getContext('2d')!, scene = new Scene(m), map = m.arena.id;
  const board = h('div', { class: 'board' }), L = h('div', { class: 'five' }), R = h('div', { class: 'five right' }), feed = h('div', { class: 'feed' }), call = h('div', { class: 'call', role: 'status' }), hist = h('div', { class: 'history' }), tools = h('div', { class: 'tools' }), buys = h('div', { class: 'buys' }), planTag = h('div', { class: 'plantag' }), cheer = h('div', { class: 'cheer', role: 'status', hidden: true });
  const toggle = (label: string, k: 'cones' | 'steps' | 'labels' | 'auto') => btn(label, () => { scene[k] = !scene[k]; if (k === 'auto' && !scene.auto) scene.cam = { x: VW / 2, y: VH / 2, z: 1 }; drawTools(); }, { 'aria-pressed': scene[k] });
  const later = () => toast('Used from the next round.');
  const drawTools = () => { tools.replaceChildren(
    h('div', { class: 'grp play' }, h('div', { class: 'seg' }, btn(paused ? 'Play' : 'Pause', () => { paused = !paused; drawTools(); }, { class: paused ? 'go' : '' }), [1, 2, 4, 8].map((n) => btn(`${n}x`, () => { speed = n; paused = false; drawTools(); }, { 'aria-pressed': !paused && n === speed }))), h('div', { class: 'seg' }, btn('Skip round', () => m.skip(false)), btn('Finish match', () => m.skip(true)))),
    h('div', { class: 'grp plan' }, PLANS.map(([side, eco, label]) => h('label', { 'data-k': `${side}${eco}` }, h('span', {}, label), planChoice(map, side, eco, label, later))),
      h('label', {}, h('span', {}, 'Buying'), choose([['auto', 'Auto'], ['save', 'Save money'], ['force', 'Force buy']], c.buying, (v) => { c.buying = v as Buying; save(); later(); }, 'How to spend'))),
    h('div', { class: 'grp view' }, toggle('Vision', 'cones'), toggle('Footsteps', 'steps'), toggle('Weapon names', 'labels'), toggle('Follow action', 'auto'))); marked = ''; markPlan(); };
  /** Lights up the plan being played right now. */
  let marked = '';
  const markPlan = () => {
    const side = m.tr === 0 ? 'atk' : 'def', t = m.sides[0][side], k = `${side}${!!t.eco}`, why = m.sides[0].why?.[t.id], key = [k, t.id, why, m.round].join(); if (key === marked) return; marked = key;
    for (const el of tools.querySelectorAll('[data-k]') as NodeListOf<HTMLElement>) { const now = el.dataset.k === k, auto = el.querySelector('option[value="auto"]'); el.classList.toggle('now', now); if (auto) auto.textContent = now && why ? `Auto: ${t.name}` : 'Auto'; }
    planTag.style.setProperty('--c', shade(0)); planTag.replaceChildren(h('small', {}, `${t.eco ? 'Eco ' : ''}${side === 'atk' ? 'attack' : 'defence'} plan`.replace(/^./, (x) => x.toUpperCase()), why && h('i', {}, 'Auto')), h('b', {}, t.name), why ? h('span', { title: why }, why) : '');
  };
  /** Players left on each side, and who is on their own. */
  const headcount = () => {
    const up = ([0, 1] as const).map((t) => m.f.filter((f) => f.team === t && f.hp > 0)), solo = up.findIndex((l, i) => l.length === 1 && up[1 - i].length > 0), tint = (t: 0 | 1) => `color:color-mix(in srgb, ${shade(t)} 60%, white)`;
    const pips = (t: 0 | 1) => h('span', { class: 'pips', style: `--c:${shade(t)}` }, Array.from({ length: 5 }, (_, i) => h('i', { class: (t ? i < up[t].length : i >= 5 - up[t].length) ? 'on' : '' })));
    const count = h('div', { class: 'count', 'aria-label': `${up[0].length} against ${up[1].length}` }, pips(0), h('b', {}, h('span', { style: tint(0) }, up[0].length), 'v', h('span', { style: tint(1) }, up[1].length)), pips(1));
    // Takes the place of the round number, so the page never jumps.
    return { count, solo: solo >= 0 && m.phase !== 'end' && h('small', { class: 'solo' }, up[0].length === up[1].length ? `${up[0][0].p.nick} against ${up[1][0].p.nick}` : `${up[solo][0].p.nick} alone against ${up[1 - solo].length}`) };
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
    h('div', { class: 'info' }, h('div', { class: 'line' }, h('b', {}, `${f.slot + 1} ${f.p.nick}`), h('span', {}, `${f.k} / ${f.d}`)), h('div', { class: 'line cash' }, h('span', {}, `$${money(f.money)}`, m.t < 6 && m.phase === 'live' && f.bought.length > 0 && h('em', {}, ` -$${money(f.bought.reduce((n, x) => n + x.cost, 0))}`)), up && f.blind > m.t ? h('small', { class: 'dazed' }, 'blinded') : up && f.quiet && f.moving && m.t >= 6 && h('small', {}, 'walking'), up && m.charge.by === f && m.charge.state === 'held' && gear('bomb', 'Carries the bomb', '', '#f0b83f'))),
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
    shown = key; painted = performance.now();
    const side = (i: 0 | 1) => h('div', { class: 't' }, h('img', { src: crest(i ? C.foe(c, C.myGame(c)!).id : c.me, m.sides[i].tag, m.sides[i].color), alt: '', class: 'crest', style: 'height:50px' }), h('div', {}, m.sides[i].name, h('small', { style: `color:color-mix(in srgb, ${shade(i)} 60%, white)` }, `${m.tr === i ? 'TR' : 'CT'}, ${m.economy[i].kind.toLowerCase()}, $${money(m.economy[i].value)} of equipment`), h('small', { class: 'soft' }, `Loss bonus $${money(m.economy[i].loss)}`)), h('span', { class: 's', style: `color:color-mix(in srgb, ${shade(i)} 65%, white)` }, m.score[i]));
    const heads = headcount();
    board.replaceChildren(side(0), planTag, h('div', { class: 'mid' }, h('b', { class: m.phase === 'set' ? 'hot' : '' }, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`), heads.solo || h('small', {}, m.phase === 'set' ? 'Bomb planted' : `Round ${m.round + (m.phase === 'end' ? 0 : 1)}, first to ${m.goal}`), heads.count), side(1));
    L.replaceChildren(...m.f.filter((f) => f.team === 0).map(guy)); R.replaceChildren(...m.f.filter((f) => f.team === 1).map(guy));
    const now = m.phase === 'end' ? m.round - 1 : m.round, name = (f: Match['f'][number]) => h('b', { style: `color:color-mix(in srgb, ${shade(f.team)} 50%, white)` }, f.p.nick);
    feed.replaceChildren(...m.kills.filter((k) => k.round === now).slice(-5).map((k) => h('div', {}, name(k.by), h('img', { src: gunIcon(k.gun, k.gun in GUNS ? '#ffffff' : undefined), alt: k.gun in GUNS ? GUNS[k.gun as keyof typeof GUNS].name : k.gun }), k.head && h('img', { src: gearIcon('head', '#ffffff'), alt: 'headshot', class: 'hs' }), name(k.who))));
    call.hidden = m.phase !== 'end'; if (m.winner !== null) { const got = (t: number) => Math.max(...m.f.filter((f) => f.team === t).map((f) => f.income)); call.replaceChildren(`${m.sides[m.winner].name}: ${m.message}`, h('small', {}, `Round income up to $${money(got(0))} for ${m.sides[0].tag}, $${money(got(1))} for ${m.sides[1].tag}`)); }
    buys.hidden = m.t > 6 || m.phase !== 'live'; if (!buys.hidden) buys.replaceChildren(loadout(0), loadout(1)); markPlan();
    celebrate(now);
    hist.replaceChildren(...m.log.map((x) => h('i', { style: `background:${SIDE_COLOR[x.side]}`, title: `${m.sides[x.winner].name}: ${x.how}` })));
  };
  const loop = (now: number) => {
    if (done || !canvas.isConnected) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!paused) { acc += dt * speed; while (acc >= 0.1) { acc -= 0.1; m.step(); } }
    paint(dt);
    if (m.over) { done = true; C.finishDay(c, m); save(); report(m); return; }
    requestAnimationFrame(loop);
  };
  app.replaceChildren(h('div', { class: 'match' }, board, h('div', { class: 'pitch' }, L, h('div', { class: 'stage' }, canvas, feed, call, cheer, buys), R), hist, tools));
  drawTools(); scrollTo(0, 0); requestAnimationFrame(loop);
}
const tally = (l: string[]) => [...new Set(l)].map((x) => { const n = l.filter((y) => y === x).length; return n > 1 ? `${n} x ${x}` : x; }).join(', ');
function report(m: Match) {
  const won = m.score[0] > m.score[1], best = m.f.reduce((a, b) => (m.rating(b) > m.rating(a) ? b : a));
  const box = (i: 0 | 1) => h('section', { class: 'card' }, h('h2', {}, m.sides[i].name), h('table', {}, h('tr', {}, h('th', {}, 'Player'), h('th', { class: 'n' }, 'Kills'), h('th', { class: 'n' }, 'Deaths'), h('th', { class: 'n' }, 'Damage per round'), h('th', { class: 'n' }, 'Rating'), h('th', {}, 'Highlights')), m.f.filter((f) => f.team === i).sort((a, b) => m.rating(b) - m.rating(a)).map((f) => h('tr', {}, h('td', {}, h('span', { class: 'tm' }, face(f.p, m.sides[i].color, 32), f.p.nick)), h('td', { class: 'n' }, f.k), h('td', { class: 'n' }, f.d), h('td', { class: 'n' }, Math.round(f.dmg / m.round)), h('td', { class: 'n' }, m.rating(f).toFixed(2)), h('td', {}, tally(m.highlights(f)))))));
  app.replaceChildren(h('main', { class: 'wide' }, head(`${won ? 'Won' : 'Lost'} ${m.score[0]}-${m.score[1]} on ${m.arena.name}`, `Best player: ${best.p.nick}, rated ${m.rating(best).toFixed(2)}.`, btn('Continue', () => show('Office'), { class: 'go' })), h('div', { class: 'two' }, box(0), box(1))));
}

// Right click does nothing in the game: no browser menu, and no accidental edits on the maps.
addEventListener('contextmenu', (e) => e.preventDefault(), true);
addEventListener('pointerdown', (e) => { if (e.button === 2) e.stopPropagation(); }, true);
gate();
if (import.meta.env.DEV) Object.assign(window, { C });
