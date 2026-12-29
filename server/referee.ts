// Plays one match between two managers, in a thread of its own: a slow match never holds up the game server, and broken tactics cannot break it.
import { gunzipSync } from 'node:zlib';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import * as C from '../src/engine/career.ts';
import type { Buying } from '../src/engine/match.ts';
import { ARENA, pool, type Pt } from '../src/engine/maps.ts';
import type { Shared } from '../src/engine/share.ts';
import { LATER, NADES, PRESETS, rngFrom, type Player, type Tactic } from '../src/engine/types.ts';
import { AUTO, versus, type Lineup, type PlanKey, type Replay } from '../src/engine/versus.ts';

export interface Entrant { name: string; tag: string; color: string; country: string | null; know: Record<string, number>; players: Player[]; /** Their saved career, packed. Only tactics are read from it. */ career: Uint8Array | null }
export interface Job { shared: Shared; teams: [Entrant, Entrant]; ban: string; seed: number }
export interface Outcome { map: string; score: [number, number]; players: { id: number; k: number; d: number }[]; replay: Replay }

const num = (v: unknown, a: number, b: number) => typeof v === 'number' && v >= a && v <= b, KINDS: [PlanKey, 'atk' | 'def', boolean][] = [['atk', 'atk', false], ['def', 'def', false], ['ecoAtk', 'atk', true], ['ecoDef', 'def', true]];
/** A tactic comes from someone's browser. Only what a match can use is kept, and anything odd leaves the whole tactic out. */
export function tidy(t: any): Tactic | null {
  const pt = (q: any): Pt | null => (num(q?.x, 0, 400) && num(q?.y, 0, 400) && (q.z === undefined || [0, 1, 2].includes(q.z)) ? { x: q.x, y: q.y, ...(q.z !== undefined && { z: q.z }) } : null);
  if (typeof t?.id !== 'string' || t.id.length > 60 || typeof t.map !== 'string' || !['atk', 'def'].includes(t.side) || !['A', 'B'].includes(t.site) || !['fast', 'normal', 'slow'].includes(t.tempo) || !Array.isArray(t.paths) || t.paths.length !== 5) return null;
  const paths = t.paths.map((l: any) => (Array.isArray(l) && l.length <= 12 ? l.map((q) => { const p = pt(q); return p && (q.w === undefined ? p : num(q.w, 0, 30) ? { ...p, w: q.w } : null); }) : [null]));
  const nades = (Array.isArray(t.nades) ? t.nades : []).slice(0, 30).map((n: any) => { const at = pt(n?.at); return at && [0, 1, 2, 3, 4].includes(n.slot) && NADES.includes(n.kind) && (n.when === 'go' || num(n.when, 0, 120) || (t.side === 'atk' && LATER.includes(n.when))) ? { slot: n.slot, kind: n.kind, at, when: n.when, ...(LATER.includes(n.when) && [0, 1, 2, 3, 4].includes(n.by) && { by: n.by }) } : null; });
  const after = t.side === 'atk' && t.after != null ? (Array.isArray(t.after) && t.after.length === 5 ? t.after.map((q: any) => (q === null ? null : pt(q) ?? undefined)) : [undefined]) : null;
  if (after?.includes(undefined) || paths.flat().includes(null) || nades.includes(null) || !paths.some((l: Pt[]) => l.length) || (t.side === 'def' && paths.some((l: Pt[]) => !l.length))) return null;
  return { id: t.id, name: String(t.name).slice(0, 30), map: t.map, side: t.side, site: t.site, tempo: t.tempo, paths, nades, own: true, ...(t.eco && { eco: true }), ...(after?.some(Boolean) && { after }), ...(t.side === 'atk' && Array.isArray(t.keep) && t.keep.length === 5 && { keep: t.keep.map((q: unknown) => q === true) }) };
}
/** The career someone saved, or an empty one when it cannot be read. */
function career(data: Uint8Array | null): C.Career {
  try {
    const q = JSON.parse(gunzipSync(data!, { maxOutputLength: 8e6 }).toString('utf8'));
    // Your own copy of an accepted map goes by the number everyone else knows it by.
    for (const m of Array.isArray(q.custom) ? q.custom : []) if (Number.isInteger(m?.pub)) { const to = `pub:${m.pub}`; for (const t of q.tactics ?? []) if (t?.map === m.id) t.map = to; for (const l of [q.plan, q.holds]) if (l?.[m.id]) l[to] = l[m.id]; if (Array.isArray(q.gone)) q.gone = q.gone.map((k: unknown) => (typeof k === 'string' && k.startsWith(`${m.id}:`) ? to + k.slice(m.id.length) : k)); for (const p of Object.values(q.plan?.[to] ?? {}) as string[]) if (typeof p === 'string' && p.startsWith(`${m.id}:`)) for (const k of Object.keys(q.plan[to])) if (q.plan[to][k] === p) q.plan[to][k] = to + p.slice(m.id.length); }
    q.custom = []; q.tactics = (Array.isArray(q.tactics) ? q.tactics : []).slice(0, 400).map(tidy).filter(Boolean); return C.parseSave(JSON.stringify(q));
  } catch { const c = C.newCareer('', '', '#000000', 1); C.syncMaps(c); return c; }
}
function lineup(q: Entrant, map: string): Lineup {
  const c = career(q.career), auto = C.isAuto, plans = Object.fromEntries(KINDS.map(([k, side, eco]) => { const all = C.tacticsFor(c, map, side, eco).filter(C.playable), one = C.tactic(c, map, side, eco); return [k, auto(c, map, side, eco) || !all.includes(one) && !all.some((t) => t.id === one.id) ? all : [one]]; })) as Record<PlanKey, Tactic[]>;
  return { name: q.name, tag: q.tag, color: q.color, country: q.country, players: q.players, know: q.know[map] ?? 35, buying: (['auto', 'save', 'force'].includes(c.buying) ? c.buying : 'auto') as Buying, plans, form: c.form };
}
/** You ban one map, your opponent's side bans the one that suits you best, and one of the rest is drawn. */
export function referee({ shared, teams, ban, seed }: Job): Outcome {
  C.setShared(shared); C.syncMaps(C.newCareer('', '', '#000000', 1)); const [us, them] = teams, ids = pool().map((a) => a.id), left = ids.length > 2 ? ids.filter((m) => m !== ban) : ids, luck = rngFrom({ s: seed ^ 0x3d4a91 }),
    edge = new Map(left.map((m) => [m, (us.know[m] ?? 35) - (them.know[m] ?? 35) + luck() * 0.01])), out = left.length > 1 ? left.reduce((a, b) => (edge.get(b)! > edge.get(a)! ? b : a)) : '';
  const rest = left.filter((m) => m !== out), map = rest[Math.floor(rngFrom({ s: seed ^ 0x2b7e15 })() * rest.length)]; if (!ARENA.has(map) || !PRESETS.some((t) => t.map === map)) throw new Error(`No map ${map}`);
  const { match, replay } = versus(map, [lineup(us, map), lineup(them, map)], seed); return { map, score: match.score, players: match.f.map((f) => ({ id: f.p.id, k: f.k, d: f.d })), replay };
}
if (!isMainThread && workerData?.shared) parentPort!.postMessage(referee(workerData as Job));
