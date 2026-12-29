// Your side of the game: tactics and maps, and the practice league against computer teams. Squads, money and matches between managers are kept by the game server.
import { ARENA, ARENAS, arrange, isArenaDef, pool, problems, snap, type ArenaDef, type Lane, type Pt } from './maps.ts';
import { bare, mark, same, type Shared, type SharedMap } from './share.ts';
import { PRESETS, ROLES, STATS, overall, posts, rngFrom, useMaps, type Player, type Rng, type Spots, type Stat, type Tactic } from './types.ts';
import { AUTO, autoPick, lean, learn, rating, scout, type Form, type Notes } from './auto.ts';
import { changed, empty, tally, valid, type PlanStats } from './stats.ts';
import { Match, type Buying, type Side } from './match.ts';
import { chance, swing, type Club } from './club.ts';

export { SQUAD_MAX, SQUAD_MIN } from './club.ts';

export interface Team { id: number; name: string; tag: string; color: string; div: number; ids: number[]; maps: Record<string, number>; won: number; lost: number; diff: number; cups: number; titles: number }
export interface Fixture { a: number; b: number; score?: [number, number]; map?: string }
export interface Day { kind: 'league' | 'cup'; label: string; games: Fixture[]; done: boolean }
export interface News { day: string; text: string }
/** A map of your own. Once published, `key` proves it is yours, and `pub` is its number on the game server. */
export type OwnMap = ArenaDef & { key?: string; pub?: number; /** The mark of the published version it was last the same as. */ twin?: string };
/** What you decide about a player when you create your squad. */
export interface Rookie { nick: string; name: string; country: string }
export interface Drill { gain: Partial<Record<Stat, number>>; kills: number; deaths: number; matches: number }
export interface Career {
  /** Goes up when everyone starts afresh. Older careers cannot be opened any more. */
  v: 2; rng: { s: number }; season: number; day: number; days: Day[]; teams: Team[]; players: Record<number, Player>; me: number;
  tactics: Tactic[]; plan: Record<string, { atk: string; def: string; ecoAtk?: string; ecoDef?: string }>; news: News[]; practice: string; buying: Buying; nextId: number;
  /** The maps you made. They are for training, until an admin accepts them. */
  custom: OwnMap[];
  /** Spots you picked for holding A, the middle and B on each map. */
  holds: Record<string, Spots>;
  /** Ready-made plans you deleted, by plan id. */
  gone?: string[];
  /** How each plan has done, by plan id. */
  form: Record<string, Form>;
  /** What happened in the rounds each plan was used: in matches, and in the latest practice run. */
  stats: Record<string, PlanStats>; trials: Record<string, PlanStats>;
  /** What you have seen of each opponent, by team and map. */
  notes: Record<string, Notes>;
  /** Your rating against computer teams. */
  rating?: number;
  /** What your players learned and did in the practice league, on top of what they really can. It never counts outside of it. */
  drill?: { players: Record<number, Drill>; maps: Record<string, number> };
  /** Set once the computer teams have home countries. */
  homes?: boolean;
}
/** Index 0 is the top. New managers start at the bottom, among the beginners of the Neighborhood. */
export const TIERS = ['Tier S', 'Tier 1', 'Tier 2', 'Tier 3', 'Tier 4', 'Neighborhood'];
const LAST = TIERS.length - 1;
/** A tier's name inside a sentence. */
const inTier = (i: number) => (i === LAST ? `the ${TIERS[i]}` : TIERS[i]);
/** How strong teams in each tier are. */
const LEVEL = [78, 69, 60, 52, 44, 36];
/** How good the players of a new squad are. Everyone starts at the same level. */
export const ROOKIE_LEVEL = LEVEL[LAST] - 1;

// --- The fictional world -------------------------------------------------------
const TEAMS = ['Northlight', 'Iron Herons', 'Night Ferry', 'Quartz Union', 'Low Orbit', 'Kilnworks', 'Tramline', 'Cobalt Yard', 'Halfmoon Club', 'Rookery', 'Parallel Nine', 'Monsoon Dept', 'Static Bloom', 'Undertow', 'Polar Shift', 'Dust Choir', 'Lucky Sparrow', 'Cinder Row', 'Tin Rocket', 'Violet Hour', 'Concrete Swans', 'Hexline', 'Bad Weather', 'Second Wind', 'Paper Lanterns', 'Granite Post', 'Slow Thunder', 'Copper Kites', 'Blue Hour Five', 'Loose Gravel', 'Winter Garden', 'Plain Sight', 'Harbour Nine', 'Glass Anchor', 'Third Rail Club', 'Orchard Lane', 'Silver Moth', 'Long Weekend', 'Border Collies', 'Night Market'];
/** The Neighborhood: friends who just started. In a new career yours is the eighth. */
const BEGINNERS = ['Corner Shop Five', 'Backyard Kings', 'Bus Stop Crew', 'Rooftop Mates', 'Garage Door', 'Sunday Socks', 'Basement Lights', 'Bicycle Bell'];
const COLORS = ['#c2412d', '#1f5fa8', '#2d7a4b', '#8a4fa3', '#c77d0a', '#0f7f86', '#a83262', '#5a6b1f', '#4753b8', '#8a5a34'];
const HEAD = ['vel', 'tor', 'kri', 'nax', 'ozu', 'bre', 'fen', 'quil', 'dra', 'mox', 'hal', 'jin', 'rus', 'sko', 'wex', 'yor', 'zem', 'lud', 'pav', 'gri', 'cal', 'nim', 'ash', 'ter', 'vok', 'lin', 'sab', 'dew', 'orr', 'pel'];
const TAIL = ['k', 'dor', 'mi', 'tzo', 'vyn', 'lo', 'rek', 'sha', 'bit', 'nne', 'ox', 'ary', 'us', 'elle'];
const PEOPLE: Record<string, [string[], string[]]> = {
  BRA: [['Caio', 'Davi', 'Renan', 'Igor', 'Tales', 'Breno', 'Otavio', 'Murilo', 'Heitor', 'Ivan'], ['Moura', 'Prado', 'Teles', 'Bastos', 'Queiroz', 'Nogueira', 'Peixoto', 'Siqueira', 'Barreto', 'Furtado']],
  PRT: [['Rui', 'Duarte', 'Nuno', 'Vasco', 'Tiago', 'Goncalo', 'Afonso', 'Martim', 'Filipe', 'Xavier'], ['Leitao', 'Faria', 'Seabra', 'Pinhal', 'Moreira', 'Valente', 'Carvalho', 'Brito', 'Lopes', 'Matos']],
  DNK: [['Mads', 'Emil', 'Aksel', 'Jeppe', 'Rasmus', 'Soren', 'Villads', 'Magnus', 'Kasper', 'Oskar'], ['Holt', 'Brandt', 'Friis', 'Skov', 'Lund', 'Krogh', 'Dahl', 'Bech', 'Juhl', 'Vester']],
  POL: [['Marek', 'Olek', 'Tomek', 'Witold', 'Kacper', 'Borys', 'Szymon', 'Jacek', 'Patryk', 'Igor'], ['Zawada', 'Lis', 'Gorski', 'Wrona', 'Sikora', 'Bielski', 'Kania', 'Dudek', 'Malec', 'Sowa']],
  FRA: [['Theo', 'Remy', 'Bastien', 'Loic', 'Hugo', 'Mathis', 'Quentin', 'Adrien', 'Lucien', 'Yann'], ['Garnier', 'Vasseur', 'Colin', 'Maret', 'Fabre', 'Lemoine', 'Perrin', 'Roche', 'Tissot', 'Blanc']],
  TUR: [['Emre', 'Kaan', 'Deniz', 'Baris', 'Mert', 'Onur', 'Tolga', 'Cem', 'Arda', 'Volkan'], ['Aydin', 'Koc', 'Tekin', 'Uslu', 'Demir', 'Sahin', 'Polat', 'Erdem', 'Kurt', 'Yalcin']],
  FIN: [['Eero', 'Niko', 'Onni', 'Veeti', 'Aleksi', 'Joona', 'Lauri', 'Mikko', 'Sampo', 'Tuomas'], ['Salo', 'Laine', 'Harju', 'Koivu', 'Niemi', 'Ranta', 'Lehto', 'Heino', 'Virta', 'Aalto']],
  KOR: [['Minho', 'Jisung', 'Taeyang', 'Dohyun', 'Seojun', 'Hajun', 'Woojin', 'Junseo', 'Siwoo', 'Kyungmin'], ['Baek', 'Seo', 'Noh', 'Ryu', 'Kwon', 'Jang', 'Hwang', 'Shin', 'Moon', 'Han']],
  ARG: [['Bruno', 'Lautaro', 'Ciro', 'Joaquin', 'Facundo', 'Thiago', 'Nahuel', 'Ramiro', 'Gaston', 'Ezequiel'], ['Sosa', 'Ledesma', 'Vera', 'Quiroga', 'Acosta', 'Godoy', 'Medina', 'Ferreyra', 'Roldan', 'Bustos']],
  CAN: [['Owen', 'Miles', 'Jude', 'Reid', 'Liam', 'Nolan', 'Everett', 'Carter', 'Logan', 'Spencer'], ['Tremblay', 'Walsh', 'Kerr', 'Doyle', 'Fraser', 'Beaulieu', 'Sinclair', 'Murray', 'Gagnon', 'Hayes']],
  SWE: [['Axel', 'Nils', 'Viggo', 'Sixten', 'Elias', 'Albin', 'Ludvig', 'Hampus', 'Melker', 'Arvid'], ['Ekberg', 'Norrby', 'Sand', 'Hallin', 'Lindqvist', 'Berglund', 'Sjostrom', 'Wallin', 'Nyberg', 'Holm']],
  DEU: [['Jonas', 'Felix', 'Till', 'Moritz', 'Lukas', 'Fabian', 'Niklas', 'Henrik', 'Tobias', 'Emil'], ['Kessler', 'Vogt', 'Reimann', 'Brandner', 'Lorenz', 'Seidel', 'Kraft', 'Winkler', 'Haas', 'Arnold']],
  ESP: [['Iker', 'Pablo', 'Unai', 'Alvaro', 'Hector', 'Marcos', 'Adrian', 'Gonzalo', 'Raul', 'Izan'], ['Rivas', 'Lozano', 'Cano', 'Soler', 'Navarro', 'Pascual', 'Ibanez', 'Crespo', 'Vidal', 'Mora']],
  USA: [['Mason', 'Cole', 'Wyatt', 'Tyler', 'Austin', 'Dylan', 'Hunter', 'Jared', 'Travis', 'Blake'], ['Harlan', 'Brooks', 'Whitlow', 'Pruitt', 'Coleman', 'Bennett', 'Sutton', 'Hale', 'Mercer', 'Lawson']],
  UKR: [['Taras', 'Bohdan', 'Danylo', 'Orest', 'Maksym', 'Ostap', 'Nazar', 'Andriy', 'Yarema', 'Pavlo'], ['Koval', 'Melnyk', 'Bondar', 'Hrytsenko', 'Shevchuk', 'Tkachuk', 'Lysenko', 'Savchuk', 'Moroz', 'Kravets']],
};
export const COUNTRIES = Object.keys(PEOPLE);
/** How many of a starting five must share a country for the team to count as from there. */
export const NATIONAL = 3;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const pick = <X>(r: Rng, xs: readonly X[]) => xs[Math.floor(r() * xs.length)];
const bell = (r: Rng) => (r() + r() + r() - 1.5) / 1.5;
export const clock = (c: Career) => `Season ${c.season}, day ${Math.min(c.day + 1, c.days.length)}`;
const say = (c: Career, text: string) => { c.news.unshift({ day: clock(c), text }); c.news.length = Math.min(c.news.length, 60); };

const someNick = (r: Rng, long = false) => pick(r, HEAD) + (long ? pick(r, HEAD) : '') + pick(r, TAIL);
const someName = (r: Rng, country: string, long = false) => { const [first, last] = PEOPLE[country] ?? PEOPLE.USA; return `${pick(r, first)} ${pick(r, last)}${long ? ` ${pick(r, last)}` : ''}`; };
/** Draws until something is free. When that takes long, it draws longer names. */
const free = (draw: (long: boolean) => string, taken: (v: string) => boolean) => { for (let i = 0; ; i++) { const v = draw(i > 60); if (!taken(v) || i > 5000) return v; } };
/** Five players to start from, for someone who does not want to make up every name. `taken` tells which names belong to somebody else. */
export function rookies(seed: number, taken: (what: 'nick' | 'name', v: string) => boolean = () => false, n = 5): Rookie[] {
  const r = rngFrom({ s: seed | 0 }), five: Rookie[] = [];
  while (five.length < n) { const country = pick(r, COUNTRIES); five.push({ nick: free((l) => someNick(r, l), (v) => five.some((q) => q.nick === v) || taken('nick', v)), name: free((l) => someName(r, country, l), (v) => five.some((q) => q.name === v) || taken('name', v)), country }); }
  return five;
}
/** Everyone has a nickname and a full name of their own. Your squad keeps its names, and computer players get another one. */
function tell(c: Career, r: Rng) {
  const nicks = new Set<string>(), names = new Set<string>(), us = squad(c, mine(c)); for (const p of us) { nicks.add(same(p.nick)); names.add(same(p.name)); }
  for (const p of Object.values(c.players)) {
    if (us.includes(p)) continue;
    if (nicks.has(same(p.nick))) p.nick = free((l) => someNick(r, l), (v) => nicks.has(v) || Object.values(c.players).some((q) => q.nick === v)); nicks.add(same(p.nick));
    if (names.has(same(p.name))) p.name = free((l) => someName(r, p.country, l), (v) => names.has(same(v)) || Object.values(c.players).some((q) => q.name === v)); names.add(same(p.name));
  }
}
/** A player's skills, around a level and shaped by their role. Players a manager made up have a lot to learn. Of the others, some have and most do not. */
export function draw(r: Rng, level: number, role: Player['role'], who: Rookie, own: boolean): Omit<Player, 'id'> {
  const lean: Partial<Record<Stat, number>> = { Entry: { reflex: 6, strategy: -5 }, AWP: { aim: 6, teamplay: -4 }, Support: { utility: 9, teamplay: 5, aim: -5 }, Lurker: { nerve: 8, teamplay: -5 }, Captain: { strategy: 10, aim: -6 } }[role];
  const stats = Object.fromEntries(STATS.map((s) => [s, clamp(Math.round(level + (lean[s] ?? 0) + bell(r) * 9), 15, 97)])) as Record<Stat, number>, p = { ...who, role, stats, potential: 0, focus: 'aim' as Stat, kills: 0, deaths: 0, matches: 0 };
  p.potential = clamp(Math.round(overall(p) + (own ? 12 : Math.max(0, 10 - Math.floor(r() * 15))) * (0.8 + r() * 2.2) + 2), 30, 97); return p;
}
function makePlayer(c: Career, r: Rng, level: number, role: Player['role'], from = '', own?: Rookie): Player {
  const others = Object.values(c.players), nick = free((l) => someNick(r, l), (v) => others.some((p) => p.nick.toLowerCase() === v)), country = from || pick(r, COUNTRIES), name = free((l) => someName(r, country, l), (v) => others.some((p) => p.name === v));
  return (c.players[c.nextId] = { id: c.nextId++, ...draw(r, level, role, own ?? { nick, name, country }, !!own) });
}
/** Puts the squad the game server keeps for you into your career. */
export function join(c: Career, k: Club) {
  const me = mine(c); for (const i of me.ids) delete c.players[i]; for (const p of k.players) c.players[p.id] = p;
  for (const i of Object.keys(c.drill?.players ?? {})) if (!k.players.some((p) => p.id === +i)) delete c.drill!.players[+i];
  Object.assign(me, { name: k.name, tag: k.tag, color: k.color, ids: k.players.map((p) => p.id), maps: { ...me.maps, ...k.know } }); if (pool().some((a) => a.id === k.practice)) c.practice = k.practice; tell(c, rngFrom({ s: c.rng.s ^ 0x1b873593 }));
}

/** Most teams grow around one country. The rest are mixed. */
const homeOf = (r: Rng) => (r() < 0.75 ? pick(r, COUNTRIES) : '');
/** Careers from before teams had countries: gives the computer teams a home, once. Your own players, and any name you edited, stay as they are. */
function settle(c: Career) {
  const r = rngFrom({ s: c.rng.s ^ 0x5f3759df });
  for (const t of c.teams) {
    const home = t.id === c.me ? '' : homeOf(r); if (!home) continue;
    for (const p of squad(c, t)) { const names = PEOPLE[p.country], [a, b, more] = p.name.split(' '); if (r() < 0.75 && p.country !== home && !more && names?.[0].includes(a) && names[1].includes(b)) { p.country = home; p.name = `${pick(r, PEOPLE[home][0])} ${pick(r, PEOPLE[home][1])}`; } }
  }
  c.homes = true;
}
/** Your squad starts with the five players you made up, or with drawn ones. */
export function newCareer(name: string, tag: string, color: string, seed: number, five = rookies(seed)): Career {
  useMaps([]);
  const c: Career = { v: 2, homes: true, custom: [], holds: {}, stats: {}, trials: {}, form: {}, notes: {}, rng: { s: seed | 0 }, season: 1, day: 0, days: [], teams: [], players: {}, me: TEAMS.length + BEGINNERS.length - 1, tactics: [], plan: {}, news: [], practice: ARENAS[0].id, buying: 'auto', nextId: 1 };
  const r = rngFrom(c.rng); [...TEAMS, ...BEGINNERS.slice(0, -1)].forEach((n, i) => found(c, r, n, Math.floor(i / 8))); found(c, r, name, LAST, { tag, color, five }); tell(c, r);
  for (const a of ARENAS) c.plan[a.id] = { atk: `${a.id}:Split A`, def: `${a.id}:Two, one, two` };
  schedule(c, r);
  say(c, `${name} starts out in ${inTier(LAST)} of the practice league. Finish in the top two to climb.`);
  return c;
}
/** Founds a team and its five players. `own` is the tag, the colour and the players of your team. Every new squad starts at the same level. */
function found(c: Career, r: Rng, n: string, div: number, own?: { tag: string; color: string; five: Rookie[] }) {
  const i = c.teams.length, base = own ? ROOKIE_LEVEL : LEVEL[div] + bell(r) * 4;
  const home = own ? '' : homeOf(r), ids = ROLES.map((role, k) => (own ? makePlayer(c, r, base, role, '', own.five[k]) : makePlayer(c, r, base + bell(r) * 4, role, r() < 0.75 ? home : '')).id);
  c.teams.push({ id: i, name: n, tag: own ? own.tag : n.split(' ').map((w) => w[0]).join('').padEnd(3, n.slice(1).toUpperCase()).slice(0, 3).toUpperCase(), color: own ? own.color : COLORS[i % COLORS.length], div, ids, maps: Object.fromEntries(ARENAS.map((a) => [a.id, Math.round(35 + r() * 45)])), won: 0, lost: 0, diff: 0, cups: 0, titles: 0 });
}
/** Careers from before the Neighborhood: eight new teams join below Tier 4, with their season so far already played. Your team stays where it is. */
function grow(c: Career) {
  const r = rngFrom({ s: c.rng.s ^ 0x2545f491 }); for (const n of BEGINNERS) found(c, r, n, LAST);
  const days = c.days.filter((d) => d.kind === 'league'); rounds(c, r, LAST, days);
  for (const d of days) if (d.done) for (const x of d.games.slice(-4)) result(c, x, quick(c, r, c.teams[x.a], c.teams[x.b]));
}

// --- Seasons --------------------------------------------------------------------
const shuffle = <X>(r: Rng, xs: X[]) => { for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; } return xs; };
const CUP = ['Cup, first round', 'Cup, round of 32', 'Cup, round of 16', 'Cup quarter-final', 'Cup semi-final', 'Cup final'];
function schedule(c: Career, r: Rng) {
  const league: Day[] = Array.from({ length: 14 }, (_, i) => ({ kind: 'league', label: `League round ${i + 1}`, games: [], done: false }));
  for (let d = 0; d <= LAST; d++) rounds(c, r, d, league);
  const cup = CUP.map((label): Day => ({ kind: 'cup', label, games: [], done: false }));
  // The lower four tiers play a first round, against teams of about their own level. The winners join the top two.
  for (const low of [LAST - 3, LAST - 1]) { const early = shuffle(r, c.teams.filter((t) => t.div === low || t.div === low + 1).map((t) => t.id)); for (let i = 0; i < early.length; i += 2) cup[0].games.push({ a: early[i], b: early[i + 1] }); }
  c.days = [];
  league.forEach((d, i) => { c.days.push(d); const k = [1, 3, 5, 8, 10, 12].indexOf(i); if (k >= 0) c.days.push(cup[k]); });
  c.day = 0;
  for (const t of c.teams) t.won = t.lost = t.diff = 0;
}
/** Everyone in a tier plays everyone else at home and away. */
function rounds(c: Career, r: Rng, div: number, league: Day[]) {
  const t = shuffle(r, c.teams.filter((x) => x.div === div).map((x) => x.id));
  for (let i = 0; i < 7; i++) {
    for (let k = 0; k < 4; k++) { const a = t[k], b = t[7 - k]; league[i].games.push({ a, b }); league[i + 7].games.push({ a: b, b: a }); }
    t.splice(1, 0, t.pop()!); // circle method: the first team stays, the rest rotate
  }
}
export const table = (c: Career, div: number) => c.teams.filter((t) => t.div === div).sort((a, b) => b.won - a.won || b.diff - a.diff || a.id - b.id);
export const mine = (c: Career) => c.teams[c.me];
export const squad = (c: Career, t: Team) => t.ids.map((i) => c.players[i]);
export const strength = (c: Career, t: Team) => squad(c, t).slice(0, 5).reduce((n, p) => n + overall(p), 0) / 5;
/** Players as they are in the practice league: yours with what they learned there. */
export const drilled = (c: Career, t: Team): Player[] => squad(c, t).map((p) => { if (t.id !== c.me) return p; const { gain = {}, kills = 0, deaths = 0, matches = 0 } = c.drill?.players[p.id] ?? {}; return { ...p, kills, deaths, matches, stats: Object.fromEntries(STATS.map((s) => [s, Math.min(97, p.stats[s] + (gain[s] ?? 0))])) as Record<Stat, number> }; });
/** How strong a team is in the practice league. */
export const fit = (c: Career, t: Team) => drilled(c, t).slice(0, 5).reduce((n, p) => n + overall(p), 0) / 5;
/** How well a team knows a map in the practice league. */
export const knows = (c: Career, t: Team, map: string) => Math.min(100, (t.maps[map] ?? 35) + (t.id === c.me ? c.drill?.maps[map] ?? 0 : 0));
/** The country a team counts as from: the one at least three of its starting five share, or null for an international team. */
export function nation(c: Career, t: Team): string | null {
  const n: Record<string, number> = {}; for (const p of squad(c, t).slice(0, 5)) n[p.country] = (n[p.country] ?? 0) + 1;
  return Object.keys(n).find((k) => n[k] >= NATIONAL) ?? null;
}
/** Two players of your squad trade places. The first five places play. */
export function swap(c: Career, a: number, b: number): boolean {
  const { ids } = mine(c), i = ids.indexOf(a), j = ids.indexOf(b); if (i < 0 || j < 0 || i === j) return false;
  [ids[i], ids[j]] = [ids[j], ids[i]]; return true;
}
/** Fields your five strongest. Anyone already playing keeps their number. */
export function bestFive(c: Career): boolean {
  const { ids } = mine(c), best = [...ids].sort((a, b) => overall(c.players[b]) - overall(c.players[a])).slice(0, 5), fresh = best.filter((x) => ids.indexOf(x) > 4); if (!fresh.length) return false;
  for (const out of ids.slice(0, 5).filter((x) => !best.includes(x))) swap(c, out, fresh.shift()!);
  return true;
}
export const today = (c: Career): Day | undefined => c.days[c.day];
export const myGame = (c: Career, d = today(c)) => d?.games.find((g) => g.a === c.me || g.b === c.me);
export const foe = (c: Career, g: Fixture) => c.teams[g.a === c.me ? g.b : g.a];

// --- Matches ---------------------------------------------------------------------
/** Whether a team can play a plan: attackers need a route, and every defender needs a spot. */
export const playable = (t: Tactic) => (t.side === 'atk' ? t.paths.some((l) => l.length) : t.paths.every((l) => l.length));
/** Tactics are kept in two lists: normal rounds, and eco rounds when the team is saving. Deleted ready-made plans are left out, unless nothing else can be played. */
export const tacticsFor = (c: Career, map: string, side: 'atk' | 'def', eco = false) => { const all = [...c.tactics, ...PRESETS].filter((t) => t.map === map && t.side === side && !!t.eco === eco), left = c.gone?.length ? all.filter((t) => t.own || !c.gone!.includes(t.id)) : all; return (left.some(playable) ? left : all).map((t) => ours(c, t)); };
/** The ready-made plans you deleted from one list. */
export const goneFrom = (c: Career, map: string, side: 'atk' | 'def', eco = false) => PRESETS.filter((t) => t.map === map && t.side === side && !!t.eco === eco && c.gone?.includes(t.id));
/** Deletes a plan. A ready-made one keeps its statistics and can be restored. Returns false for the last plan a list can be played with. */
export function deletePlan(c: Career, id: string): boolean {
  const t = [...c.tactics, ...PRESETS].find((q) => q.id === id); if (!t) return false;
  const eco = !!t.eco; if (!tacticsFor(c, t.map, t.side, eco).some((q) => q.id !== id && playable(q))) return false;
  const used = !isAuto(c, t.map, t.side, eco) && tactic(c, t.map, t.side, eco).id === id;
  if (t.own) { c.tactics = c.tactics.filter((q) => q !== t); forget(c, id); } else c.gone = [...(c.gone ?? []), id];
  if (used) setPlan(c, t.map, t.side, tactic(c, t.map, t.side, eco).id, eco);
  return true;
}
export function restorePlans(c: Career, map: string, side: 'atk' | 'def', eco = false) { const back = goneFrom(c, map, side, eco).map((t) => t.id); c.gone = c.gone?.filter((id) => !back.includes(id)); }
/** Ready-made plans use the spots you picked. Opponents never do. */
const ours = (c: Career, t: Tactic): Tactic => { const own = c.holds[t.map]; return own && t.hold && !t.own ? { ...t, paths: posts(ARENA.get(t.map)!, t.hold, own) } : t; };
const planKey = (side: 'atk' | 'def', eco: boolean) => eco ? (side === 'atk' ? 'ecoAtk' : 'ecoDef') : side;
export const isAuto = (c: Career, map: string, side: 'atk' | 'def', eco = false) => c.plan[map]?.[planKey(side, eco)] === AUTO;
/** The plan set for a kind of round. On Auto, that is the one doing best so far. */
export const tactic = (c: Career, map: string, side: 'atk' | 'def', eco = false) => { const all = tacticsFor(c, map, side, eco), usual = all.find((t) => !t.own) ?? all.find(playable)!; if (isAuto(c, map, side, eco)) return all.reduce((a, b) => (rating(c.form[b.id]) > rating(c.form[a.id]) ? b : a), usual); return all.find((t) => t.id === c.plan[map]?.[planKey(side, eco)]) ?? usual; };
export const setPlan = (c: Career, map: string, side: 'atk' | 'def', id: string, eco = false) => { (c.plan[map] ??= { atk: '', def: '' })[planKey(side, eco)] = id; };
export function aiTactic(r: Rng, map: string, side: 'atk' | 'def', eco = false) { return pick(r, PRESETS.filter((t) => t.map === map && t.side === side && !!t.eco === eco)); }

/** Every opponent has habits on each map: a favourite site to attack, and one to defend harder. */
export function habit(team: number, map: string, side: 'atk' | 'def') {
  let s = team * 7919 + (side === 'atk' ? 17 : 91); for (const k of map) s = (s * 31 + k.charCodeAt(0)) | 0;
  const r = rngFrom({ s }); r(); return { site: r() < 0.5 ? 'A' : 'B', pull: 0.6 + r() * 0.3 };
}
function theirPlan(r: Rng, team: number, map: string, side: 'atk' | 'def', eco = false) {
  const all = PRESETS.filter((t) => t.map === map && t.side === side && !!t.eco === eco), { site, pull } = habit(team, map, side);
  const liked = all.filter((t) => (site === 'A' ? lean(t) : -lean(t)) > 0.12), rest = all.filter((t) => !liked.includes(t));
  return pick(r, liked.length && rest.length ? (r() < pull ? liked : rest) : all);
}
export const notesOn = (c: Career, team: number, map: string) => c.notes[`${team}:${map}`];
const findPlan = (id: string) => PRESETS.find((t) => t.id === id);

/** You ban one map, the opponent bans your best of the rest, and one remaining map is drawn. */
export function draftMap(c: Career, ban: string): { map: string; theirBan: string } {
  const g = myGame(c)!, them = foe(c, g), r = rngFrom(c.rng), left = pool().map((a) => a.id).filter((m) => m !== ban);
  const theirBan = left.reduce((m, x) => (knows(c, mine(c), x) - them.maps[x] > knows(c, mine(c), m) - them.maps[m] ? x : m));
  return { map: pick(r, left.filter((m) => m !== theirBan)), theirBan };
}
/** Your team is always side 0. */
export function buildMatch(c: Career, map: string): Match {
  const r = rngFrom(c.rng), me = mine(c), them = foe(c, myGame(c)!);
  const side = (t: Team, own: boolean): Side => ({ name: t.name, tag: t.tag, color: t.color, players: drilled(c, t).slice(0, 5), know: knows(c, t, map), buying: own ? c.buying : 'auto',
    atk: own ? tactic(c, map, 'atk') : aiTactic(r, map, 'atk'), def: own ? tactic(c, map, 'def') : aiTactic(r, map, 'def') });
  const sides: [Side, Side] = [side(me, true), side(them, false)];
  let last: Tactic | null = null;
  const plan = (m: Pick<Match, 'log' | 'sides' | 'attackers'>) => {
    const [us, ai] = m.sides, before = m.log.at(-1);
    // What the opponent saw you attack with last round, including an eco plan.
    last = m.attackers === 0 && before && (before.side === 'atk') === (before.winner === 0) ? us.atk : null;
    const leans = last && r() < 0.4 ? PRESETS.find((t) => t.id === `${map}:Lean ${last!.site}`) : undefined;
    // Your picks apply from the next round. The opponent varies, and starts leaning toward a site you keep hitting.
    const seen = scout(notesOn(c, them.id, map), m, findPlan);
    us.why = {}; us.buying = c.buying;
    const choose = (s: 'atk' | 'def', eco: boolean) => { if (!isAuto(c, map, s, eco)) return tactic(c, map, s, eco); const { plan, why } = autoPick(r, tacticsFor(c, map, s, eco), c.form, m, seen); us.why![plan.id] = why; return plan; };
    us.atk = choose('atk', false); us.def = choose('def', false); us.eco = { atk: choose('atk', true), def: choose('def', true) };
    ai.atk = theirPlan(r, them.id, map, 'atk'); ai.def = leans ?? theirPlan(r, them.id, map, 'def');
    ai.eco = { atk: theirPlan(r, them.id, map, 'atk', r() < 0.7), def: theirPlan(r, them.id, map, 'def', r() < 0.7) };
  };
  // Players buy and set off as the match is created, so the first plans have to be in place before it.
  plan({ log: [], sides, attackers: 0 });
  const m = new Match(map, sides, r); m.onRound = () => plan(m);
  return m;
}
/** Writes down a score, and counts it in the table. Gives back the winner and the loser. */
function result(c: Career, x: Fixture, score: [number, number], league = true): [Team, Team] {
  x.score = score; const [a, b] = score, w = c.teams[a > b ? x.a : x.b], l = c.teams[a > b ? x.b : x.a], diff = Math.abs(a - b);
  if (league) { w.won++; w.diff += diff; l.lost++; l.diff -= diff; }
  return [w, l];
}
function quick(c: Career, r: Rng, a: Team, b: Team): [number, number] {
  const p = 1 / (1 + Math.exp((strength(c, b) - strength(c, a)) / 13)), s: [number, number] = [0, 0];
  let goal = 13;
  while (Math.max(...s) < goal) { s[r() < p ? 0 : 1]++; if (s[0] === s[1] && s[0] === goal - 1) goal += 3; }
  return s;
}

/** Your five against themselves on one plan, for the tactics editor. */
export function practice(c: Career, t: Tactic): Match {
  const five = () => structuredClone(squad(c, mine(c)).slice(0, 5)), r = rngFrom({ s: Math.floor(Math.random() * 1e9) });
  const side = (name: string, color: string): Side => ({ name, tag: '', color, players: five(), know: 60, buying: 'force', atk: t.side === 'atk' ? t : aiTactic(r, t.map, 'atk'), def: t.side === 'def' ? t : aiTactic(r, t.map, 'def') });
  const m = new Match(t.map, [side(mine(c).name, mine(c).color), side('Practice', '#6b7280')], r, t.side === 'atk' ? 0 : 1);
  // An eco plan is tried out with eco money, against a team with everything.
  for (const f of m.f) f.money = t.eco && f.team === 0 ? 1000 : 9000;
  m.restock();
  return m;
}
/** Plays a plan against a team just like yours, with a different answer every round. Yields after each round. */
export function* rehearse(c: Career, t: Tactic, rounds: number): Generator<PlanStats, PlanStats> {
  const all: Record<string, PlanStats> = {};
  for (let i = 0; i < rounds; i++) { const m = practice(c, t); m.skip(false); tally(all, m); yield all[t.id]; }
  const { before } = c.trials[t.id] ?? {}; return (c.trials[t.id] = { ...all[t.id], ...(before && { before }) });
}
/** After a change, the last practice result becomes the one to beat. `from` is the plan that was changed, `to` the new version. */
export function retry(c: Career, from: string, to: string) { const s = c.trials[from]; if (s?.n) c.trials[to] = { ...empty(), before: [s.n, s.w] }; }
/** Starts a new count for a plan that changed. Auto trusts its old record half as much. */
export function restart(c: Career, id: string) { const s = c.stats[id], f = c.form[id]; retry(c, id, id); if (s && s.before?.[0] !== s.n) { changed(s); if (f) { f.e /= 2; f.s /= 2; } } }
/** Sets where one player holds after the plant, or lets them decide again. */
export function setAfter(t: Tactic, slot: number, at: Pt | null) { const l = [0, 1, 2, 3, 4].map((i) => (i === slot ? at : t.after?.[i] ?? null)); if (l.some(Boolean)) t.after = l; else delete t.after; }
/** Whether the team saves leftover grenades for whoever defuses. */
export function setKeep(t: Tactic, on: boolean) { if (on) t.keep = Array(5).fill(true); else delete t.keep; }
/** Changes the spots for holding A, the middle or B. Plans that use them start a new count. */
export function setHold(c: Career, map: string, lane: Lane, spots: Pt[]) {
  const own = { ...c.holds[map] }; if (spots.length) own[lane] = spots; else delete own[lane];
  if (Object.keys(own).length) c.holds[map] = own; else delete c.holds[map];
  for (const t of PRESETS) if (t.map === map && t.hold?.includes(lane)) restart(c, t.id);
}
/** Forgets a plan's record. */
export function forget(c: Career, id: string) { delete c.form[id]; delete c.stats[id]; delete c.trials[id]; }
/** Forgets how every plan did, in matches and in practice, on all maps. The plans themselves stay. */
export function forgetAll(c: Career) { c.form = {}; c.stats = {}; c.trials = {}; }
/** Plays equal teams on a map, one match per step, so the page stays responsive. */
export function* balance(map: string, matches: number): Generator<{ atk: number; rounds: number }> {
  let atk = 0, rounds = 0;
  for (let i = 0; i < matches; i++) {
    const r = rngFrom({ s: i * 7919 + 11 }), players = () => ROLES.map((role, id): Player => ({ id, nick: '', name: '', country: '', role, potential: 60, focus: 'aim', kills: 0, deaths: 0, matches: 0, stats: Object.fromEntries(STATS.map((s) => [s, 60])) as Record<Stat, number> }));
    const side = (): Side => ({ name: '', tag: '', color: '', players: players(), know: 50, buying: 'auto', atk: aiTactic(r, map, 'atk'), def: aiTactic(r, map, 'def') });
    const m = new Match(map, [side(), side()], r);
    m.onRound = () => { for (const s of m.sides) { s.atk = aiTactic(r, map, 'atk'); s.def = aiTactic(r, map, 'def'); } };
    while (!m.over) { const k = m.attackers, n = m.round; m.skip(false); if (m.round === n) break; rounds++; if (m.log.at(-1)!.winner === k) atk++; }
    yield { atk: atk / rounds, rounds };
  }
}

// --- Player-made maps ----------------------------------------------------------------
let shared: Shared = { off: [], maps: [] };
/** The official maps in play, by id. For the maker that can be the id of their own copy, which then no longer counts as theirs. */
export const official = new Set<string>();
/** Takes over what the game server says: the maps every player gets, and the built-in and official ones that are switched off. */
export const setShared = (s: Shared) => { shared = s; };
/** Puts all maps into play and repairs anything that pointed at an old version. Matches use the built-in and the accepted maps. Your own maps are for training, except for one that was accepted just as it is. */
export function syncMaps(c: Career) {
  // When an admin changes an official map, the copy of whoever made it follows along with its tactics, unless they changed it themselves.
  c.custom.forEach((m, i) => { const s = m.pub && shared.maps.find((q) => q.id === `pub:${m.pub}`); if (!s) return; const k = mark(m); if (k === s.mark) m.twin = k; else if (s.official && m.twin === k && isArenaDef(s) && !problems(s).length) c.custom[i] = { ...bare(s), id: m.id, custom: true, key: m.key, pub: m.pub, twin: s.mark }; });
  const own = c.custom.filter((m) => !problems(m).length), theirs = shared.maps.filter((s) => isArenaDef(s) && !problems(s).length), same = (s: SharedMap) => own.find((m) => `pub:${m.pub}` === s.id && mark(m) === s.mark), live = new Set(theirs.filter((s) => !shared.off.includes(s.id)).map((s) => same(s)?.id));
  official.clear(); for (const s of theirs) if (s.official) official.add(same(s)?.id ?? s.id);
  useMaps([...theirs.filter((s) => !same(s)), ...own], [...shared.off, ...own.filter((m) => !live.has(m.id)).map((m) => m.id)], (shared.built ?? []).filter((s) => isArenaDef(s) && !problems(s).length), shared.gone);
  arrange((shared.order ?? []).map((id) => { const s = theirs.find((q) => q.id === id); return (s && same(s)?.id) ?? id; }));
  const r = rngFrom({ s: c.season * 31 + c.custom.length });
  for (const t of c.teams) for (const a of ARENAS) t.maps[a.id] ??= Math.round(20 + r() * 30);
  if (!pool().some((a) => a.id === c.practice)) c.practice = pool()[0].id;
  for (const t of c.tactics) { const a = ARENA.get(t.map); if (a) { t.paths = t.paths.map((l) => l.map((q) => ({ ...snap(a, q), ...(q.w ? { w: q.w } : {}) }))); t.nades = t.nades.map((n) => ({ ...n, at: snap(a, n.at) })); if (t.after) t.after = t.after.map((q) => q && snap(a, q)); } }
  for (const [id, own] of Object.entries(c.holds)) { const a = ARENA.get(id); if (a) for (const l of Object.keys(own) as Lane[]) own[l] = own[l]!.map((q) => snap(a, q)); }
}
export function saveMap(c: Career, d: OwnMap) {
  const i = c.custom.findIndex((m) => m.id === d.id), next = { ...d, custom: true };
  if (i < 0) c.custom.push(next); else c.custom[i] = next;
  syncMaps(c);
}
/** Your own maps, with their plans and spots, come along into a new career. */
export function bringMaps(c: Career, from: Career) {
  const own = new Set(from.custom.map((m) => m.id)); c.custom = from.custom; c.tactics.push(...from.tactics.filter((t) => own.has(t.map))); for (const id of own) if (from.holds[id]) c.holds[id] = from.holds[id];
  c.nextId = Math.max(c.nextId, from.nextId); syncMaps(c);
}
export function deleteMap(c: Career, id: string) {
  c.custom = c.custom.filter((m) => m.id !== id); c.tactics = c.tactics.filter((t) => t.map !== id); c.gone = c.gone?.filter((k) => !k.startsWith(`${id}:`));
  delete c.plan[id]; delete c.holds[id]; for (const l of [c.form, c.stats, c.trials]) for (const k of Object.keys(l)) if (k.startsWith(`${id}:`)) delete l[k]; for (const k of Object.keys(c.notes)) if (k.endsWith(`:${id}`)) delete c.notes[k]; for (const t of c.teams) delete t.maps[id];
  syncMaps(c);
}

/** A computer team's rating, from how strong it is. */
export const level = (c: Career, t: Team) => Math.round(1000 + (strength(c, t) - LEVEL[LAST]) * 15);
/** Your chance to win a practice match. */
export const odds = (c: Career, t: Team) => chance(c.rating ?? 1000, level(c, t));
/** Your players learn from a practice match just like from a real one, but only for the practice league. */
function train(c: Career, r: Rng, m: Match) {
  const d = (c.drill ??= { players: {}, maps: {} }), me = mine(c), map = m.arena.id;
  for (const p of drilled(c, me)) {
    const own = c.players[p.id], f = m.f.find((x) => x.team === 0 && x.p.id === p.id); if (f) p.stats.nerve = Math.min(97, p.stats.nerve + 0.15); learnFrom(r, p);
    d.players[p.id] = { gain: Object.fromEntries(STATS.map((s) => [s, Math.max(0, p.stats[s] - own.stats[s])]).filter(([, n]) => n)), kills: p.kills + (f?.k ?? 0), deaths: p.deaths + (f?.d ?? 0), matches: p.matches + +!!f };
  }
  d.maps[map] = (d.maps[map] ?? 0) + 2; d.maps[c.practice] = (d.maps[c.practice] ?? 0) + 1.5;
}
/** Starts the practice league from scratch: a new season with new computer teams, and no records of any kind. Your squad, your maps and your tactics stay. */
export function startOver(c: Career, seed: number) {
  const was = mine(c), five = squad(c, was), f = newCareer(was.name, was.tag, was.color, seed), me = mine(f); for (const i of me.ids) delete f.players[i]; for (const p of five) f.players[p.id] = p; Object.assign(me, { ids: was.ids, maps: was.maps });
  Object.assign(c, { rng: f.rng, season: 1, day: 0, days: f.days, teams: f.teams, players: f.players, me: f.me, news: f.news, notes: {}, homes: true, nextId: Math.max(c.nextId, f.nextId) }); delete c.rating; delete c.drill; forgetAll(c); tell(c, rngFrom({ s: c.rng.s ^ 0x1b873593 })); syncMaps(c);
}
export function finishDay(c: Career, m: Match | null) {
  const r = rngFrom(c.rng), d = today(c)!, g = myGame(c);
  if (g && !m) throw new Error('Today has a match to play first.');
  for (const x of d.games) {
    if (x === g) x.map = m!.arena.id;
    result(c, x, x === g ? (g.a === c.me ? [...m!.score] : [m!.score[1], m!.score[0]]) : quick(c, r, c.teams[x.a], c.teams[x.b]), d.kind === 'league');
  }
  if (g && m) {
    learn(c.form, m); tally(c.stats, m);
    for (const f of m.f) { const best = m.highlights(f).filter((x) => x !== '4K'); if (f.team === 0 && best.length) say(c, `${f.p.nick} against ${foe(c, g).name}: ${best.join(', ').replace(/^A/, 'a')}.`); }
    const k = `${foe(c, g).id}:${m.arena.id}`; c.notes[k] = scout(c.notes[k], m, findPlan);
    const won = m.score[0] > m.score[1];
    say(c, `${d.label}: ${won ? 'beat' : 'lost to'} ${foe(c, g).name} ${m.score[0]}-${m.score[1]} on ${m.arena.name}.`);
    train(c, r, m);
    for (const f of m.f) if (f.team) { f.p.kills += f.k; f.p.deaths += f.d; f.p.matches++; }
    const us = c.rating ?? 1000, ai = level(c, foe(c, g)); c.rating = us + (won ? swing(us, ai) : -swing(ai, us));
  }
  if (d.kind === 'cup') cupNext(c, d, r);
  d.done = true; c.day++;
  if (c.day >= c.days.length) endSeason(c, r);
}
function cupNext(c: Career, d: Day, r: Rng) {
  let winners = d.games.map((x) => (x.score![0] > x.score![1] ? x.a : x.b)), next = c.days.slice(c.day + 1).find((x) => x.kind === 'cup');
  if (next && d.label === CUP[0]) { const in1 = new Set(d.games.flatMap((x) => [x.a, x.b])); winners = shuffle(r, [...winners, ...c.teams.filter((t) => !in1.has(t.id)).sort((a, b) => a.div - b.div).slice(0, 32 - winners.length).map((t) => t.id)]); }
  if (next) { for (let i = 0; i < winners.length; i += 2) next.games.push({ a: winners[i], b: winners[i + 1] }); return; }
  const w = c.teams[winners[0]];
  w.cups++;
  say(c, w.id === c.me ? 'You won the Cup!' : `${w.name} won the Cup.`);
}

// --- Money and training -------------------------------------------------------------
export const value = (p: Pick<Player, 'stats' | 'potential'>) => Math.round((900 * 1.07 ** (overall(p) - 20) * (1 + Math.max(0, p.potential - overall(p)) * 0.02)) / 100) * 100;
export const wage = (p: Pick<Player, 'stats' | 'potential'>) => Math.max(60, Math.round((value(p) * 0.011) / 10) * 10);
export const wages = (c: Career, t: Team) => squad(c, t).reduce((n, p) => n + wage(p), 0);
/** What a player learns after a match between managers. */
export function learnFrom(r: Rng, p: Pick<Player, 'stats' | 'potential' | 'focus'>) {
  const room = Math.max(0, p.potential - overall(p)), gain = 1.3 * (0.12 + Math.min(20, room) * 0.03) * (0.7 + r() * 0.6); p.stats[p.focus] = Math.min(97, p.stats[p.focus] + (room > 0 ? gain : gain * 0.15));
}

function endSeason(c: Career, r: Rng) {
  const tables = TIERS.map((_, d) => table(c, d)), place = tables[mine(c).div].findIndex((t) => t.id === c.me) + 1;
  tables.forEach((ts) => { ts[0].titles++; });
  const from = mine(c).div;
  for (let d = 0; d < LAST; d++) { for (const t of tables[d].slice(-2)) t.div = d + 1; for (const t of tables[d + 1].slice(0, 2)) t.div = d; }
  const now = mine(c).div;
  c.season++;
  schedule(c, r);
  say(c, `You finished ${place} of 8 in ${inTier(from)}. ${now < from ? `Promoted to ${inTier(now)}!` : now > from ? `Relegated to ${inTier(now)}.` : `Another season in ${inTier(now)}.`}`);
}

// --- Saves --------------------------------------------------------------------------
export function parseSave(text: string): Career {
  const c = JSON.parse(text) as Career;
  const ok = c?.v === 2 && Array.isArray(c.teams) && [40, TIERS.length * 8].includes(c.teams.length) && Array.isArray(c.days) && c.players && c.teams.every((t) => /^#[0-9a-f]{6}$/i.test(t.color) && t.ids.every((i) => c.players[i]));
  if (!ok) throw new Error('That file is not a Management Strike save.');
  // Saves from before grenades and custom maps.
  c.custom = (Array.isArray(c.custom) ? c.custom : []).filter(isArenaDef);
  c.tactics = c.tactics.filter((t) => Array.isArray(t.paths) && t.paths.length === 5).map((t) => ({ ...t, nades: Array.isArray(t.nades) ? t.nades : [] }));
  for (const t of c.tactics) if (t.after && !(Array.isArray(t.after) && t.after.length === 5 && t.after.every((q) => !q || (Number.isFinite(q.x) && Number.isFinite(q.y))))) delete t.after;
  if (c.gone) c.gone = (Array.isArray(c.gone) ? c.gone : []).filter((k) => typeof k === 'string').slice(0, 2000);
  // Saving grenades used to be up to each player. Now it goes for the whole team.
  for (const t of c.tactics) if (t.keep) setKeep(t, Array.isArray(t.keep) && t.keep.length === 5 && t.keep.some(Boolean));
  // Spots used to be placed in the map editor. They moved to Tactics.
  const spots = (o: any): Spots => Object.fromEntries((['A', 'M', 'B'] as const).map((l) => [l, (Array.isArray(o?.[l]) ? o[l] : []).filter((q: any) => Number.isFinite(q?.x) && Number.isFinite(q?.y)).slice(0, 4)]).filter(([, l]) => l.length));
  c.holds = Object.fromEntries((c.holds ? Object.entries(c.holds) : c.custom.map((m) => [m.id, m.holds] as const)).map(([id, o]) => [id, spots(o)]));
  // Saves from before the full economy.
  if (!['auto', 'save', 'force'].includes(c.buying)) c.buying = 'auto';
  // Saves from before Auto tactics start with a clean record.
  c.form = Object.fromEntries(Object.entries(c.form ?? {}).filter(([, f]) => f && [f.n, f.w, f.e, f.s].every(Number.isFinite)));
  c.notes = Object.fromEntries(Object.entries(c.notes ?? {}).filter(([, n]) => Array.isArray(n) && n.length === 4 && n.every(Number.isFinite)));
  // Saves from before plan statistics start counting now.
  const good = (l: unknown) => Object.fromEntries(Object.entries(l ?? {}).filter(([, s]) => valid(s))); c.stats = good(c.stats); c.trials = good(c.trials);
  if (c.drill && !(typeof c.drill.players === 'object' && c.drill.players && typeof c.drill.maps === 'object' && c.drill.maps)) delete c.drill;
  if (!c.homes) settle(c);
  if (c.teams.length < TIERS.length * 8) grow(c);
  // There used to be free agents, and players had an age and could share a name.
  const old = c as { free?: number[]; listed?: unknown; offers?: unknown }; for (const i of old.free ?? []) delete c.players[i]; delete old.free; delete old.listed; delete old.offers;
  for (const p of Object.values(c.players)) delete (p as { age?: number }).age; tell(c, rngFrom({ s: c.rng.s ^ 0x1b873593 }));
  syncMaps(c);
  return c;
}
