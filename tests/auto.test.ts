import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/engine/career.ts';
import { AUTO, autoPick, expected, lean, learn, rating, type Form, type Notes } from '../src/engine/auto.ts';
import { PRESETS, rngFrom } from '../src/engine/types.ts';
import type { Match, Round } from '../src/engine/match.ts';

const MAP = 'saltmarket', career = () => C.newCareer('Test Five', 'TST', '#1f5fa8', 4);
const blank = () => C.buildMatch(career(), MAP);
const plans = (side: 'atk' | 'def') => PRESETS.filter((t) => t.map === MAP && t.side === side && !t.eco);
const picks = (side: 'atk' | 'def', form: Record<string, Form>, m: Match = blank(), notes?: Notes) => { const r = rngFrom({ s: 7 }), n: Record<string, number> = {}; for (let i = 0; i < 2000; i++) { const { plan } = autoPick(r, plans(side), form, m, notes); n[plan.name] = (n[plan.name] ?? 0) + 1 / 2000; } return n; };
const round = (won: boolean, plan: string, mine: number, theirs: number): Round => ({ winner: won ? 0 : 1, how: '', side: won ? 'atk' : 'def', plan: [plan, ''], value: [mine, theirs], planted: false, first: null, kills: [0, 0, 0, 0, 0], falls: [] });

test('Auto rotates while it knows nothing, then favours what wins and drops what loses', () => {
  const start = picks('atk', {}); assert.equal(Object.keys(start).length, 6); assert.ok(Math.max(...Object.values(start)) < 0.35);
  const form = Object.fromEntries(plans('atk').map((t) => [t.id, { n: 60, w: 30, e: 45, s: t.name === 'Rush B' ? 9 : t.name === 'Split A' ? -9 : 0 }]));
  const later = picks('atk', form); assert.ok(later['Rush B'] > 0.6, JSON.stringify(later)); assert.ok((later['Split A'] ?? 0) < 0.03); assert.ok(Object.keys(later).length > 3);
});
test('a plan gets no credit for wins that better equipment explains', () => {
  const m = blank(), form: Record<string, Form> = {}; m.log = Array.from({ length: 40 }, (_, i) => i % 2 ? round(i % 10 !== 1, 'rich', 26000, 4000) : round(i % 4 === 0, 'even', 22000, 22000));
  assert.ok(expected(m, m.log[1]) > 0.8); learn(form, m);
  assert.equal(form.rich.w, 16); assert.ok(rating(form.rich) < 0.01 && rating(form.even) > rating(form.rich) - 0.02, JSON.stringify(form));
});
test('Auto reads the opponent: it defends the site they like and attacks the one they leave', () => {
  assert.ok(lean(plans('def').find((t) => t.name === 'Lean A')!) > 0.12 && lean(plans('def').find((t) => t.name === 'Lean B')!) < -0.12);
  const a = picks('def', {}, blank(), [28, 2, 0, 0]), b = picks('def', {}, blank(), [2, 28, 0, 0]); assert.ok(a['Lean A'] > b['Lean A'] + 0.2, JSON.stringify([a, b]));
  const n = picks('atk', {}, blank(), [0, 0, 30, 12]); assert.ok(n['Rush B'] > n['Rush A'] * 1.5, JSON.stringify(n));
});
test('Auto works through a match, learns from it, skips empty drafts, and is saved', () => {
  const c = career(), kinds: ['atk' | 'def', boolean][] = [['atk', false], ['def', false], ['atk', true], ['def', true]]; for (const [s, e] of kinds) C.setPlan(c, MAP, s, AUTO, e);
  c.tactics.push({ ...structuredClone(plans('atk')[0]), id: 'own:9', name: 'Draft', own: true, paths: [[], [], [], [], []] });
  const first = C.buildMatch(c, MAP); assert.ok(first.sides[0].why![first.sides[0][first.tr === 0 ? 'atk' : 'def'].id], 'Auto also picks the first round');
  const m = C.buildMatch(c, MAP); m.skip(true); const used = m.log.map((q) => q.plan[0]);
  assert.ok(new Set(used).size >= 4, used.join()); assert.ok(!used.includes('own:9'));
  C.finishDay(c, m); assert.equal(Object.values(c.form).reduce((n, f) => n + f.n, 0), m.log.length); assert.equal(Object.values(c.notes)[0].slice(0, 3).reduce((x, y) => x + y, 0), m.log.length);
  const kept = C.parseSave(JSON.stringify(c)); assert.deepEqual(kept.form, c.form); assert.ok(C.isAuto(kept, MAP, 'def', true));
  const old = JSON.parse(JSON.stringify(c)); delete old.form; delete old.notes; assert.deepEqual(C.parseSave(JSON.stringify(old)).form, {});
});
