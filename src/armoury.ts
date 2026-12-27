// The price list: every weapon, piece of equipment and round reward the match uses.
import { BLAST, DEFUSE, FIRE, GUNS, HELMET, KEVLAR, KIT, NADE_INFO, PAY, nadeCost } from './engine/gear.ts';
import { NADES } from './engine/types.ts';
import { gearIcon, gunIcon } from './art.ts';
import { h, head, money, type Kid } from './ui.ts';

const SIDE = { atk: 'TR', def: 'CT', any: 'Both' }, KIND = { pistol: 'Pistols', smg: 'SMGs', rifle: 'Rifles', sniper: 'Snipers', knife: 'Knife' };
const cash = (n: number) => `$${money(n)}`;
export function armouryPage(): Kid {
  const n = (v: Kid) => h('td', { class: 'n' }, v), all = Object.values(GUNS);
  const rows = (Object.keys(KIND) as (keyof typeof KIND)[]).flatMap((k) => [h('tr', {}, h('th', { colspan: 9 }, KIND[k])), ...all.filter((g) => g.kind === k).sort((a, b) => a.cost - b.cost).map((g) => h('tr', {}, h('td', {}, h('img', { src: gunIcon(g.id, '#e9ecf5'), alt: '' }), g.name), h('td', {}, SIDE[g.side]),
    n(g.id === 'glock' || g.id === 'usp' || k === 'knife' ? 'Free' : cash(g.cost)), n(cash(g.reward)), n(g.dmg), n(`${Math.round(g.pen * 100)}%`), n(k === 'knife' ? '' : g.mag), n(k === 'knife' ? '' : g.spare), n(k === 'knife' ? '' : `${g.reload.toFixed(1)} s`)))]);
  const item = (img: string, name: string, cost: string, what: string) => h('tr', {}, h('td', {}, h('img', { src: img, alt: '' }), name), n(cost), h('td', {}, what));
  const pay = (what: string, amount: string) => h('tr', {}, h('td', {}, what), n(amount));
  return [head('Armoury', 'What everything costs in a match, and what each round pays. This is match money, separate from the club account.'),
    h('section', { class: 'card scroll guns' }, h('table', {}, h('tr', {}, ['Weapon', 'Side'].map((t) => h('th', {}, t)), ['Price', 'Kill reward', 'Damage', 'Through armour', 'Magazine', 'Spare magazines', 'Reload'].map((t) => h('th', { class: 'n' }, t))), rows)),
    h('div', { class: 'two', style: 'margin-top:18px' },
      h('section', { class: 'card guns' }, h('h2', {}, 'Equipment'), h('table', {}, item(gearIcon('kevlar'), 'Kevlar', cash(KEVLAR), 'Softens hits to the body'), item(gearIcon('helmet'), 'Helmet', cash(HELMET), 'Softens headshots. Needs Kevlar'), item(gearIcon('kit', '#4fc3e8'), 'Defuse kit', cash(KIT), `CT only. Defuses in ${DEFUSE.kit} seconds instead of ${DEFUSE.bare}`),
        NADES.map((k) => item(gunIcon(k), k === 'molotov' ? 'Molotov / incendiary' : NADE_INFO[k].name, k === 'molotov' ? `${cash(nadeCost(k, 'atk'))} / ${cash(nadeCost(k, 'def'))}` : cash(nadeCost(k, 'atk')), `${NADE_INFO[k].max > 1 ? 'Carry up to two' : 'Carry one'}${k === 'molotov' ? `. Up to ${FIRE.most * 5} damage a second, through armour` : k === 'he' ? `. Up to ${BLAST.dmg} damage, or ${Math.round(BLAST.dmg * BLAST.armour)} with armour` : ''}`)))),
      h('section', { class: 'card' }, h('h2', {}, 'Money'), h('table', {}, pay('Start of each half', cash(PAY.start)), pay('Most a player can hold', cash(PAY.max)), pay('Win by elimination or time', cash(PAY.win)), pay('Win by explosion or defuse', cash(PAY.objective)), pay('Loss bonus, climbing with each loss', `${cash(PAY.loss[0])} to ${cash(PAY.loss[4])}`), pay('Planted but lost, on top', cash(PAY.planted)), pay('Planting or defusing the bomb', cash(PAY.plant)), pay('Every CT, for each TR killed', cash(PAY.teamKill)), pay('TR still alive when time runs out', cash(0)), pay('Start of each overtime half', cash(PAY.overtime))))),
  ];
}
