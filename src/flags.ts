// Country flags, drawn as small vector pictures because Windows browsers do not show flag emoji.
import { tr } from './i18n.ts';
const bars = (dir: 'h' | 'v', ...c: string[]) => c.map((f, i) => (dir === 'h' ? `<path fill="${f}" d="M0 ${(24 / c.length) * i}h36v${24 / c.length}H0z"/>` : `<path fill="${f}" d="M${(36 / c.length) * i} 0h${36 / c.length}v24H${(36 / c.length) * i}z"/>`)).join('');
const cross = (bg: string, fg: string) => `<path fill="${bg}" d="M0 0h36v24H0z"/><path fill="${fg}" d="M10 0h5v24h-5zM0 9.5h36v5H0z"/>`;
const star = (x: number, y: number, r: number, turn = -90) => Array.from({ length: 10 }, (_, i) => { const a = ((turn + i * 36) * Math.PI) / 180, q = i % 2 ? r * 0.4 : r; return `${(x + Math.cos(a) * q).toFixed(2)},${(y + Math.sin(a) * q).toFixed(2)}`; }).join(' ');
const trigram = (x: number, y: number, turn: number, rows: string) => `<g transform="translate(${x} ${y}) rotate(${turn})" fill="#111">${[...rows].map((r, i) => (r === '1' ? `<path d="M-2.6 ${i * 1.4 - 1.9}h5.2v1h-5.2z"/>` : `<path d="M-2.6 ${i * 1.4 - 1.9}h2.3v1h-2.3zM.3 ${i * 1.4 - 1.9}h2.3v1H.3z"/>`)).join('')}</g>`;
const DRAW: Record<string, [name: string, art: string]> = {
  ARG: ['Argentina', bars('h', '#74acdf', '#fff', '#74acdf') + '<circle cx="18" cy="12" r="2.6" fill="#f6b40e"/>'],
  BRA: ['Brazil', '<path fill="#009b3a" d="M0 0h36v24H0z"/><path fill="#fedf00" d="M18 2.6 32.6 12 18 21.4 3.4 12z"/><circle cx="18" cy="12" r="5" fill="#002776"/><path d="M13.3 10.9q5-1 9.2 2.7" fill="none" stroke="#fff" stroke-width="1.1"/>'],
  CAN: ['Canada', '<path fill="#fff" d="M0 0h36v24H0z"/><path fill="#d80621" d="M0 0h9v24H0zM27 0h9v24h-9z"/><path fill="#d80621" d="M18 4l1.4 2.8 1.8-.9-.6 3.7 2-1.6.4 1.2 2.4-.3-.9 2.4 1 .7-3.9 3 .4 1.4-3.6-.5.1 4.1h-1l.1-4.1-3.6.5.4-1.4-3.9-3 1-.7-.9-2.4 2.4.3.4-1.2 2 1.6-.6-3.7 1.8.9z"/>'],
  DEU: ['Germany', bars('h', '#111', '#dd0000', '#ffce00')],
  DNK: ['Denmark', cross('#c8102e', '#fff')],
  ESP: ['Spain', '<path fill="#aa151b" d="M0 0h36v24H0z"/><path fill="#f1bf00" d="M0 6h36v12H0z"/><path fill="#aa151b" d="M8 9h5v4.5a2.5 2.5 0 0 1-5 0z"/>'],
  FIN: ['Finland', cross('#fff', '#003580')],
  FRA: ['France', bars('v', '#0055a4', '#fff', '#ef4135')],
  KOR: ['South Korea', `<path fill="#fff" d="M0 0h36v24H0z"/><g transform="rotate(33 18 12)"><circle cx="18" cy="12" r="5.6" fill="#0047a0"/><path fill="#cd2e3a" d="M12.4 12a5.6 5.6 0 0 1 11.2 0 2.8 2.8 0 0 1-5.6 0 2.8 2.8 0 0 0-5.6 0z"/></g>${trigram(7.4, 5.4, -56, '111')}${trigram(28.6, 18.6, -56, '000')}${trigram(28.6, 5.4, 56, '010')}${trigram(7.4, 18.6, 56, '101')}`],
  POL: ['Poland', bars('h', '#fff', '#dc143c')],
  PRT: ['Portugal', '<path fill="#da291c" d="M0 0h36v24H0z"/><path fill="#046a38" d="M0 0h14.4v24H0z"/><circle cx="14.4" cy="12" r="4.6" fill="#ffe900"/><path fill="#da291c" d="M11.8 9.2h5.2v3.6a2.6 2.6 0 0 1-5.2 0z"/><path fill="#fff" d="M13 10.3h2.8v2.5a1.4 1.4 0 0 1-2.8 0z"/>'],
  SWE: ['Sweden', cross('#006aa7', '#fecc00')],
  TUR: ['Turkey', `<path fill="#e30a17" d="M0 0h36v24H0z"/><circle cx="13" cy="12" r="6" fill="#fff"/><circle cx="14.6" cy="12" r="4.8" fill="#e30a17"/><polygon fill="#fff" points="${star(21.4, 12, 3, 180)}"/>`],
  UKR: ['Ukraine', bars('h', '#0057b7', '#ffd700')],
  USA: ['United States', `<path fill="#fff" d="M0 0h36v24H0z"/>${Array.from({ length: 7 }, (_, i) => `<path fill="#b22234" d="M0 ${((i * 48) / 13).toFixed(2)}h36v1.85H0z"/>`).join('')}<path fill="#3c3b6e" d="M0 0h15v12.9H0z"/>${Array.from({ length: 12 }, (_, i) => `<circle cx="${2.4 + (i % 4) * 3.4}" cy="${2.6 + Math.floor(i / 4) * 3.8}" r=".9" fill="#fff"/>`).join('')}`],
};
const WORLD: [string, string] = ['International', '<path fill="#3d5a80" d="M0 0h36v24H0z"/><g fill="none" stroke="#dfe8f5" stroke-width="1.3"><circle cx="18" cy="12" r="8"/><ellipse cx="18" cy="12" rx="3.6" ry="8"/><path d="M10 12h16M11.4 7.8h13.2M11.4 16.2h13.2"/></g>'];
export const countryName = (code: string | null) => tr((code && DRAW[code] ? DRAW[code] : WORLD)[0]);
const made = new Map<string, string>();
/** A picture address for a country code. Anything unknown, or null, is the international flag. */
export function flagImage(code: string | null): string {
  const k = code && DRAW[code] ? code : ''; let s = made.get(k);
  if (!s) made.set(k, (s = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 24">${(k ? DRAW[k] : WORLD)[1]}</svg>`)));
  return s;
}
