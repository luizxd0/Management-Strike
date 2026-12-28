// The transfer market: a list to browse on the left, and one player compared with yours at the side.
import * as C from './engine/career.ts';
import { ROLES, STATS, STAT_INFO, overall, type Player, type Stat } from './engine/types.ts';
import { countryName } from './flags.ts';
import { face, flag, gap, grade, skill, teamName } from './parts.ts';
import { btn, choose, fill, h, head, money, toast, type Ctx, type Kid } from './ui.ts';

let role = '', from = 'can', sort = 'overall', country = '', find = '', sel = -1, versus = -1;
/** How far down the list you are, and what it was showing, so choosing or signing someone does not lose your place. */
let top = 0, showing = '';
const SHOWN = 60, isStat = (k: string): k is Stat => (STATS as readonly string[]).includes(k);
export function marketPage(ctx: Ctx): Kid {
  const { c } = ctx, me = C.mine(c), team = C.squad(c, me), owner = new Map(c.teams.flatMap((t) => t.ids.map((i) => [i, t] as const)));
  const act = (fn: () => unknown, bad = 'That is not possible right now.') => { if (fn() === false) toast(bad); ctx.save(); ctx.show(); };
  /** Who a newcomer would compete with: your starter in that role, or else your weakest starter. */
  const rival = (p: Player) => { const five = team.slice(0, 5); return five.find((x) => x.role === p.role) ?? five.reduce((a, b) => (overall(b) < overall(a) ? b : a)); };
  const by: Record<string, (p: Player) => number> = { overall, potential: (p) => p.potential, age: (p) => -p.age, wage: (p) => -C.wage(p), fee: (p) => -C.asking(c, p.id), gain: (p) => overall(p) - overall(rival(p)) };
  const box = h('div', { class: 'scroll list', onscroll: () => { if (box.isConnected) top = box.scrollTop; } }), side = h('aside', { class: 'card detail', 'aria-label': 'Selected player' }), first = h('div'), second = h('div'), bar = h('div', { class: 'filters' }, first, second);

  const draw = () => {
    const key = isStat(sort) ? (p: Player) => p.stats[sort as Stat] : by[sort], q = find.trim().toLowerCase();
    const all = Object.values(c.players).filter((p) => !me.ids.includes(p.id) && (!role || p.role === role) && (!country || p.country === country) && (!q || `${p.nick} ${p.name} ${owner.get(p.id)?.name ?? ''}`.toLowerCase().includes(q)) && (from === 'all' || (from === 'free' ? !owner.has(p.id) : !C.blocked(c, p.id))))
      .map((p) => [p, key(p)] as const).sort((a, b) => b[1] - a[1] || overall(b[0]) - overall(a[0])).map(([p]) => p), list = all.slice(0, SHOWN);
    if (!list.some((p) => p.id === sel)) { sel = list[0]?.id ?? -1; versus = -1; }
    const seg = (opts: [string, string][], now: string, set: (v: string) => void) => h('div', { class: 'seg' }, opts.map(([v, t]) => btn(t, () => { set(v); draw(); }, { 'aria-pressed': v === now })));
    // The search box is kept as it is, so typing is never interrupted.
    while (search.nextSibling) search.nextSibling.remove();
    first.append(seg([['can', 'I can sign'], ['free', 'Free agents'], ['all', 'Everyone']], from, (v) => { from = v; }),
      choose([['', 'Any country'], ...C.COUNTRIES.map((k): [string, string] => [k, countryName(k)]).sort((a, b) => a[1].localeCompare(b[1]))], country, (v) => { country = v; draw(); }, 'Country'),
      (role || country || find || from !== 'can') && btn('Clear filters', clear, { class: 'clear' }) || '');
    fill(second, seg([['', 'Any role'], ...ROLES.map((r): [string, string] => [r, r])], role, (v) => { role = v; }), h('span', { class: 'count', role: 'status' }, `${all.length} ${all.length === 1 ? 'player' : 'players'}`),
      choose([['overall', 'Best overall'], ['gain', 'Biggest improvement'], ['potential', 'Most potential'], ['fee', 'Lowest fee'], ['wage', 'Lowest wage'], ['age', 'Youngest'], ...STATS.map((s): [string, string] => [s, `Best ${STAT_INFO[s][0].toLowerCase()}`])], sort, (v) => { sort = v; draw(); }, 'Sort by'));
    const th = (k: string, label: string, only = '', hint = 'Sort by this') => h('th', { class: `n ${only}`, 'aria-sort': sort === k ? 'descending' : undefined }, h('button', { type: 'button', class: 'sort', title: hint, onclick: () => { sort = k; draw(); } }, label));
    fill(box, list.length ? h('table', { class: 'pick' }, h('thead', {}, h('tr', {}, h('th', {}, 'Player'), h('th', { class: 'c-role' }, 'Role'), th('overall', 'Overall'), th('potential', 'Can reach', 'c-max'), isStat(sort) && th(sort, STAT_INFO[sort][0]), th('gain', 'Against yours', '', 'Compared with your starter in the same role'), h('th', { class: 'c-team' }, 'Team'), th('wage', 'Wage', 'c-wage'), th('fee', 'Fee'))),
      h('tbody', {}, list.map((p) => { const t = owner.get(p.id), no = from !== 'can' && C.blocked(c, p.id); return h('tr', { class: [p.id === sel && 'picked', no && 'no'].filter(Boolean).join(' '), title: no || undefined, onclick: () => { sel = p.id; versus = -1; draw(); } },
        h('td', {}, h('span', { class: 'tm' }, face(p, t?.color ?? '#6b7280', 34), h('span', {}, h('button', { type: 'button', class: 'nick', 'aria-pressed': p.id === sel }, flag(p.country), p.nick), h('small', {}, `Age ${p.age}`, h('span', { class: 'alt' }, `, ${p.role}`))))),
        h('td', { class: 'c-role' }, p.role), h('td', { class: 'n' }, grade(overall(p))), h('td', { class: 'n c-max' }, p.potential), isStat(sort) && h('td', { class: 'n' }, grade(p.stats[sort])), h('td', { class: 'n' }, gap(Math.round(overall(p)) - Math.round(overall(rival(p))))), h('td', { class: 'c-team' }, t ? teamName(c, t) : h('span', { class: 'soft' }, 'Free agent')), h('td', { class: 'n c-wage' }, money(C.wage(p))), h('td', { class: `n ${C.asking(c, p.id) > me.money ? 'short' : ''}` }, money(C.asking(c, p.id)))); })))
      : h('p', {}, 'Nobody matches these filters.'), all.length > SHOWN && h('p', { class: 'soft hint' }, `Showing ${SHOWN} of ${all.length}. Narrow it down with the filters.`));
    const now = [role, from, sort, country, q].join('|'); if (now !== showing) { showing = now; top = 0; }
    box.scrollTop = top; detail();
  };
  const detail = () => {
    const p = c.players[sel]; side.hidden = !p; if (!p) return;
    const t = owner.get(sel), mineP = c.players[versus] && me.ids.includes(versus) ? c.players[versus] : rival(p), no = C.blocked(c, sel), fee = C.asking(c, sel), starts = me.ids.indexOf(mineP.id) < 5;
    const fact = (k: string, v: Kid) => h('div', {}, h('dt', {}, k), h('dd', {}, v)), sign = (start: boolean) => act(() => { if (!C.sign(c, p.id)) return false; if (start) C.swap(c, p.id, mineP.id); toast(start ? `${p.nick} signed and starts. ${mineP.nick} moves to the bench.` : `${p.nick} signed and is on your bench.`); });
    fill(side,
      h('div', { class: 'id' }, face(p, t?.color ?? '#6b7280', 84), h('div', {}, h('h2', {}, p.nick), h('div', {}, p.name), h('small', { class: 'tm' }, flag(p.country), countryName(p.country))), h('div', { class: 'big' }, Math.round(overall(p)), h('small', {}, `can reach ${p.potential}`))),
      h('div', { class: 'tags' }, h('span', {}, p.role), h('span', {}, `Age ${p.age}`), h('span', {}, t ? teamName(c, t) : 'Free agent')),
      h('label', { class: 'vsrow' }, h('span', {}, 'Compare with'), choose(team.map((x, i): [string, string] => [String(x.id), `${x.nick}, ${x.role}, ${Math.round(overall(x))}${i > 4 ? ' (bench)' : ''}`]), String(mineP.id), (v) => { versus = +v; detail(); }, 'Compare with')),
      h('div', { class: 'skills vs' }, STATS.map((s) => skill(s, p.stats[s], mineP.stats[s]))), h('small', {}, `The white mark is ${mineP.nick}.`),
      h('dl', { class: 'price' }, fact('Fee', money(fee)), fact('Wage a match day', money(C.wage(p))), fact('Left in the bank', h('span', { class: me.money < fee ? 'minus' : '' }, money(me.money - fee)))),
      h('div', { class: 'actions' }, no ? h('p', { class: 'warn' }, no === 'Wants a higher tier' ? `${p.nick} wants to play in a higher tier. Get promoted first.` : no === 'Too expensive' ? `You are ${money(fee - me.money)} short.` : 'Your squad is full. Sell or release someone first.') : [btn(`Sign for ${money(fee)}`, () => sign(false), { class: 'go wideb' }), starts && btn(`Sign and start instead of ${mineP.nick}`, () => sign(true), { class: 'wideb' })],
      no && me.ids.length >= C.SQUAD_MAX && btn('Open your squad', () => ctx.show('Squad'), { class: 'wideb' })));
  };
  const search = h('input', { class: 'search', type: 'search', placeholder: 'Search player or team', 'aria-label': 'Search player or team', value: find, oninput: (e: any) => { find = e.target.value; draw(); } }); first.append(search);
  const clear = () => { role = country = find = search.value = ''; from = 'can'; draw(); }, fig = (k: string, v: string) => h('div', {}, h('dt', {}, k), h('dd', {}, v)); draw();
  // The list can only be scrolled once it is on the page.
  queueMicrotask(() => { box.scrollTop = top; });
  return h('div', { class: 'market' }, head('Market', 'Find players for your squad, and see how they compare with yours.', h('dl', { class: 'figs' }, fig('In the bank', money(me.money)), fig('Squad places', `${me.ids.length} of ${C.SQUAD_MAX}`), fig('Wages a match day', money(C.wages(c, me))))),
    c.offers.length > 0 && h('section', { class: 'card offers' }, h('h2', {}, 'Offers for your players'), c.offers.map((o) => { const p = c.players[o.player], v = C.value(p), d = Math.round((100 * (o.fee - v)) / v); return h('div', { class: 'offer' }, face(p, me.color, 38), h('div', {}, h('b', {}, `${money(o.fee)} for ${p.nick}`), h('small', {}, 'From ', c.teams[o.team].name, `. ${d === 0 ? 'Exactly' : `${Math.abs(d)}% ${d > 0 ? 'above' : 'below'}`} their value of ${money(v)}.`)), btn('Accept', () => act(() => C.acceptOffer(c, o), 'You need at least five players left.'), { class: 'go', disabled: me.ids.length <= C.SQUAD_MIN, title: me.ids.length <= C.SQUAD_MIN ? 'You need at least five players left' : undefined }), btn('Decline', () => act(() => { c.offers = c.offers.filter((x) => x !== o); }))); })),
    h('div', { class: 'people' }, h('div', { class: 'card browse' }, bar, box), side));
}
