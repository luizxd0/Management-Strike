// The price list: every weapon, piece of equipment and round reward the match uses.
import { tr } from './i18n.ts';
import { BLAST, DEFUSE, FIRE, GUNS, HELMET, KEVLAR, KIT, NADE_INFO, PAY, nadeCost } from './engine/gear.ts';
import { NADES } from './engine/types.ts';
import { gearIcon, gunIcon } from './art.ts';
import { h, head, money, type Kid } from './ui.ts';

const SIDE = { atk: tr('TR'), def: tr('CT'), any: tr('Both') }, KIND = { pistol: tr('Pistols'), smg: tr('SMGs'), rifle: tr('Rifles'), sniper: tr('Snipers'), knife: tr('Knife') };
const cash = (n: number) => `$${money(n)}`;
export function armouryPage(): Kid {
  const n = (v: Kid) => h('td', { class: 'n' }, v), all = Object.values(GUNS);
  const rows = (Object.keys(KIND) as (keyof typeof KIND)[]).flatMap((k) => [h('tr', {}, h('th', { colspan: 9 }, KIND[k])), ...all.filter((g) => g.kind === k).sort((a, b) => a.cost - b.cost).map((g) => h('tr', {}, h('td', {}, h('img', { src: gunIcon(g.id, '#e9ecf5'), alt: '' }), tr(g.name)), h('td', {}, SIDE[g.side]),
    n(g.id === 'glock' || g.id === 'usp' || k === 'knife' ? tr('Free') : cash(g.cost)), n(cash(g.reward)), n(g.dmg), n(`${Math.round(g.pen * 100)}%`), n(k === 'knife' ? '' : g.mag), n(k === 'knife' ? '' : g.spare), n(k === 'knife' ? '' : `${g.reload.toFixed(1)} s`)))]);
  const item = (img: string, name: string, cost: string, what: string) => h('tr', {}, h('td', {}, h('img', { src: img, alt: '' }), name), n(cost), h('td', {}, what));
  const pay = (what: string, amount: string) => h('tr', {}, h('td', {}, what), n(amount));
  return [head(tr('Armoury'), tr('What everything costs in a match, and what each round pays. This is match money, separate from the club account.')),
    h('section', { class: 'card scroll guns' }, h('table', {}, h('tr', {}, [tr('Weapon'), tr('Side')].map((t) => h('th', {}, t)), [tr('Price'), tr('Kill reward'), tr('Damage'), tr('Through armour'), tr('Magazine'), tr('Spare magazines'), tr('Reload')].map((t) => h('th', { class: 'n' }, t))), rows)),
    h('div', { class: 'two', style: 'margin-top:18px' },
      h('section', { class: 'card guns' }, h('h2', {}, tr('Equipment')), h('table', {}, item(gearIcon('kevlar'), tr('Kevlar'), cash(KEVLAR), tr('Softens hits to the body')), item(gearIcon('helmet'), tr('Helmet'), cash(HELMET), tr('Softens headshots. Needs Kevlar')), item(gearIcon('kit', '#4fc3e8'), tr('Defuse kit'), cash(KIT), tr`CT only. Defuses in ${DEFUSE.kit} seconds instead of ${DEFUSE.bare}`),
        NADES.map((k) => item(gunIcon(k), k === 'molotov' ? tr('Molotov / incendiary') : tr(NADE_INFO[k].name), k === 'molotov' ? `${cash(nadeCost(k, 'atk'))} / ${cash(nadeCost(k, 'def'))}` : cash(nadeCost(k, 'atk')), `${NADE_INFO[k].max > 1 ? tr('Carry up to two') : tr('Carry one')}${k === 'molotov' ? tr`. Up to ${FIRE.most * 5} damage a second, through armour` : k === 'he' ? tr`. Up to ${BLAST.dmg} damage, or ${Math.round(BLAST.dmg * BLAST.armour)} with armour` : ''}`)))),
      h('section', { class: 'card' }, h('h2', {}, tr('Money')), h('table', {}, pay(tr('Start of each half'), cash(PAY.start)), pay(tr('Most a player can hold'), cash(PAY.max)), pay(tr('Win by elimination or time'), cash(PAY.win)), pay(tr('Win by explosion or defuse'), cash(PAY.objective)), pay(tr('Loss bonus, climbing with each loss'), tr`${cash(PAY.loss[0])} to ${cash(PAY.loss[4])}`), pay(tr('Planted but lost, on top'), cash(PAY.planted)), pay(tr('Planting or defusing the bomb'), cash(PAY.plant)), pay(tr('Every CT, for each TR killed'), cash(PAY.teamKill)), pay(tr('TR still alive when time runs out'), cash(0)), pay(tr('Start of each overtime half'), cash(PAY.overtime))))),
  ];
}
