import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { parseAst } from 'rolldown/parseAst';
import { TIERS } from '../src/engine/career.ts';
import { START, TIER_FROM, tierOf } from '../src/engine/club.ts';
import { GUNS, NADE_INFO } from '../src/engine/gear.ts';
import { BUILT } from '../src/engine/maps.ts';
import { FLOORS, PROP, WALLS } from '../src/engine/props.ts';
import { oneFloor, threeFloors, twoFloors } from '../src/engine/starters.ts';
import { PRESETS, ROLES, STAT_INFO } from '../src/engine/types.ts';
import { portuguese } from '../src/i18n.ts';
import { PT, SAID } from '../src/pt.ts';

type Any = any;
const files = readdirSync('src').filter((f) => f.endsWith('.ts') && f !== 'pt.ts' && f !== 'i18n.ts').map((f) => [f, parseAst(readFileSync(`src/${f}`, 'utf8'), { lang: 'ts' }).body as Any] as const);
const visit = (n: Any, fn: (n: Any) => void): void => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach((x) => visit(x, fn)); fn(n); for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') visit(n[k], fn); };
const words = (n: Any): string => (n.type === 'Literal' ? String(n.value) : n.quasis.map((q: Any, i: number) => q.value.cooked + (i < n.expressions.length ? `{${i}}` : '')).join(''));
const gaps = (s: string) => [...s.matchAll(/\{(\d)[!#]?\}/g)].map((m) => m[1]).sort().join();

test('every text has a translation, with the same gaps and the same spaces around it', () => {
  const missing: string[] = [], odd: string[] = []; let n = 0;
  for (const [, body] of files) visit(body, (x) => {
    const key = x.type === 'TaggedTemplateExpression' && x.tag.name === 'tr' ? words(x.quasi) : x.type === 'CallExpression' && x.callee.name === 'tr' && x.arguments[0].type === 'Literal' ? x.arguments[0].value : null; if (key === null) return; n++;
    const to = PT[key]; if (to === undefined) return void missing.push(key); if (gaps(key) !== gaps(to) || /^ /.test(key) !== /^ /.test(to) || / $/.test(key) !== / $/.test(to)) odd.push(key);
  });
  assert.ok(n > 800, `${n}`); assert.deepEqual([missing, odd], [[], []]); assert.deepEqual(Object.entries(SAID).filter(([a, b]) => gaps(a) !== gaps(b)), []);
});
test('no text is shown without going through the translation', () => {
  const plain: string[] = [], fine = /^(K|D|K \/ D|v|x|T|4K|Management Strike|[\s\d\W]*)$/, bare = (f: string, n: Any): void => {
    if (!n) return; if (n.type === 'Literal' && typeof n.value === 'string' && /[A-Za-z]{2}/.test(n.value) && !fine.test(n.value)) plain.push(`${f}: ${n.value}`);
    else if (n.type === 'TemplateLiteral') { if (/[A-Za-z]{2}/.test(n.quasis.map((q: Any) => q.value.cooked).join(' '))) plain.push(`${f}: ${words(n)}`); n.expressions.forEach((e: Any) => bare(f, e)); }
    else if (n.type === 'ConditionalExpression') { bare(f, n.consequent); bare(f, n.alternate); } else if (n.type === 'LogicalExpression') bare(f, n.right); else if (n.type === 'ArrayExpression') n.elements.forEach((e: Any) => bare(f, e));
  };
  for (const [f, body] of files) visit(body, (x) => {
    if (x.type === 'CallExpression') { const c = x.callee.name; if (c === 'h') x.arguments.slice(2).forEach((a: Any) => bare(f, a)); if (['btn', 'toast', 'confirm', 'head', 'pill'].includes(c)) bare(f, x.arguments[0]); if (c === 'head') x.arguments.slice(1, 2).forEach((a: Any) => bare(f, a)); }
    if (x.type === 'Property' && ['title', 'aria-label', 'placeholder', 'alt'].includes(x.key.name ?? x.key.value)) bare(f, x.value);
  });
  assert.deepEqual(plain, []); const css = readFileSync('src/style.css', 'utf8'); assert.equal([...css.matchAll(/content: ?'[A-Za-z ]+'/g)].length, 2 * [...css.matchAll(/:lang\(pt-BR\)[^{]*\{ content:/g)].length);
});
test('names and sentences from the rules of the game and the server are translated', () => {
  const read = (f: string) => readFileSync(f, 'utf8'), found = (f: string, re: RegExp) => [...read(f).matchAll(re)].map((m) => m[2].replace(/\\'/g, "'")), whole = /(\(|: |push\()'((?:[A-Z])(?:[^'\\]|\\.)*[.!])'/g;
  const names = [...ROLES, ...TIERS, ...Object.values(STAT_INFO).flat(), ...Object.values(NADE_INFO).map((n) => n.name), GUNS.knife.name, ...Object.values(PROP).flatMap((p) => [p.name, p.group]), ...Object.values(FLOORS), ...Object.values(WALLS), ...PRESETS.map((p) => p.name), ...BUILT.map((m) => m.about), oneFloor('a').about, twoFloors('a').about, threeFloors('a').about];
  const said = [...found('src/engine/match.ts', /(this\.end\([^,]*, |\? |: )'([A-Z][a-z]+(?:-[A-Z][a-z]+)? [a-z]+(?: [a-z]+)?)'/g), ...found('src/engine/maps.ts', /(push\()'([^']+)'/g), ...['accounts', 'api', 'clubs', 'maps'].flatMap((f) => found(`server/${f}.ts`, whole))];
  assert.ok(said.length > 70, `${said.length}`); assert.deepEqual([...new Set([...names, ...said].filter((s) => s && !(s in PT)))], []);
  // Sentences with gaps: news, and refusals that name something.
  for (const f of ['server/accounts.ts', 'server/api.ts', 'server/clubs.ts', 'server/maps.ts', 'src/engine/maps.ts', 'src/engine/career.ts']) for (const m of read(f).matchAll(/(?:Refused\(|out\.push\(|say\(c, |label: )`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\}|`[^`]*`)*\})*)`/g)) { let i = 0; const s = m[1].replace(/\$\{(?:[^{}`]|\{[^{}]*\}|`[^`]*`)*\}/g, () => `gap${i++}`); if (!/[a-z]{3} /.test(s.replace(/gap\d/g, ''))) continue; assert.notEqual(portuguese(s), s, `${f}: ${s}`); }
});
test('sentences keep the names in them as they are', () => {
  const to = (a: string, b: string) => assert.equal(portuguese(a), b);
  to('League round 3: beat Night Ferry 13-7 on Nuke.', 'Liga, rodada 3: vitória sobre Night Ferry por 13-7 na Nuke.'); to('Cup, first round: lost to Snow 5-13 on Train.', 'Copa, primeira fase: derrota para Snow por 5-13 na Train.');
  to('Snow against Night: ace, 1v3 clutch.', 'Snow contra Night: ace, Clutch 1v3.'); to('You finished 2 of 8 in the Neighborhood. Promoted to Tier 4!', 'Você terminou em 2 de 8 no Time de Bairro. Subiu para Tier 4!'); to('Season 2, day 14', 'Temporada 2, dia 14');
  to('Already taken: the nickname Snow, the full name Night Sky. Pick something else.', 'Já em uso: o apelido Snow, o nome completo Night Sky. Escolha outra coisa.'); to('The map is not ready: Site A needs more open floor.', 'O mapa não está pronto: O bomb A precisa de mais chão livre.'); to('Ask between 1,750 and 10,500 for Snow.', 'Peça entre 1.750 e 10.500 por Snow.'); to('Something nobody wrote', 'Something nobody wrote');
});
test('a new squad starts in the Neighborhood, and climbs one tier after another with its rating', () => {
  assert.equal(TIERS[tierOf(START.rating)], 'Neighborhood'); assert.equal(TIER_FROM.length, TIERS.length - 1); assert.deepEqual([...TIER_FROM].sort((a, b) => b - a), TIER_FROM);
  for (const [i, from] of TIER_FROM.entries()) assert.deepEqual([tierOf(from), tierOf(from - 1)], [i, i + 1]); assert.deepEqual([TIERS[tierOf(1100)], TIERS[tierOf(1600)], TIERS[tierOf(3000)], TIERS[tierOf(0)]], ['Tier 4', 'Tier S', 'Tier S', 'Neighborhood']);
});
