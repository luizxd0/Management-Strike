// Small DOM helpers. Text always goes in as text nodes, so names from a save can never become HTML.
import { LOCALE } from './i18n.ts';
export type Kid = Node | string | number | null | undefined | false | Kid[];
export function h(tag: string, at: Record<string, any> = {}, ...kids: Kid[]): any {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(at)) {
    const aria = k.startsWith('aria-');
    if (v === undefined || v === null || (v === false && !aria)) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'style') el.style.cssText = v; else el.setAttribute(k, v === true && !aria ? '' : String(v));
  }
  const put = (k: Kid): void => { if (Array.isArray(k)) k.forEach(put); else if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : String(k)); };
  kids.forEach(put);
  return el;
}
/** Replaces what an element holds, skipping empty entries the way h() does. */
export const fill = (el: HTMLElement, ...kids: Kid[]) => el.replaceChildren(...h('div', {}, kids).childNodes);
export const btn = (label: Kid, onclick: () => void, at = {}) => h('button', { type: 'button', onclick, ...at }, label);
export const choose = (opts: [string, string][], now: string, fn: (v: string) => void, label: string) => { const s = h('select', { 'aria-label': label, onchange: () => fn(s.value) }, opts.map(([v, t]) => h('option', { value: v, selected: v === now }, t))); return s; };
/** Line drawings for buttons, in the colour of the text around them. */
const ICONS = {
  route: '<circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="5.5" r="2.5"/><path d="M8 18.5h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7"/>', pin: '<path d="M12 21.5s7-6.3 7-11.5a7 7 0 0 0-14 0c0 5.2 7 11.5 7 11.5z"/><circle cx="12" cy="10" r="2.5"/>',
  undo: '<path d="M8.5 4.5 4 9l4.5 4.5M4 9h10a5.5 5.5 0 0 1 0 11h-3"/>', redo: '<path d="M15.5 4.5 20 9l-4.5 4.5M20 9H10a5.5 5.5 0 0 0 0 11h3"/>', copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 8.5v-3a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/>',
  bin: '<path d="M4 6.5h16M9.5 6.5v-3h5v3M6.5 6.5l1 14h9l1-14M10.5 10.5v6M13.5 10.5v6"/>', play: '<path d="M7 4.5v15l12-7.5z"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
};
export const icon = (name: keyof typeof ICONS) => h('i', { class: 'icon', 'aria-hidden': 'true', style: `--i:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`)}")` });
export const money = (n: number) => Math.round(n).toLocaleString(LOCALE);
export const toast = (t: string) => { document.querySelector('.toast')?.remove(); const el = h('div', { class: 'toast', role: 'status' }, t); document.body.append(el); setTimeout(() => el.remove(), 3400); };
export const head = (title: string, sub: Kid, ...right: Kid[]) => h('div', { class: 'head' }, h('div', {}, h('h1', {}, title), h('p', { class: 'soft' }, sub)), h('div', { class: 'row' }, right));

/** Undo history over JSON snapshots. */
export class History {
  private back: string[] = []; private ahead: string[] = [];
  mark(now: unknown) { this.back.push(JSON.stringify(now)); if (this.back.length > 60) this.back.shift(); this.ahead = []; }
  undo<X>(now: X): X | null { const s = this.back.pop(); if (!s) return null; this.ahead.push(JSON.stringify(now)); return JSON.parse(s); }
  redo<X>(now: X): X | null { const s = this.ahead.pop(); if (!s) return null; this.back.push(JSON.stringify(now)); return JSON.parse(s); }
  get canUndo() { return this.back.length > 0; } get canRedo() { return this.ahead.length > 0; }
}
/** Pointer position in map cells, on a canvas that shows a whole map. */
export const cellAt = (c: HTMLCanvasElement, e: { clientX: number; clientY: number }, { w = 64, h = 40 }: { w?: number; h?: number } = {}) => { const r = c.getBoundingClientRect(); return { x: Math.max(0, Math.min(w - 0.01, ((e.clientX - r.left) / r.width) * w)), y: Math.max(0, Math.min(h - 0.01, ((e.clientY - r.top) / r.height) * h)) }; };
/** Tells the page the shape of a map, so its picture keeps the right proportions. */
export const shape = ({ w = 64, h = 40 }: { w?: number; h?: number }) => `--ar:${w / h}`;
export interface Ctx { c: import('./engine/career.ts').Career; save(): void; show(page?: string): void }
