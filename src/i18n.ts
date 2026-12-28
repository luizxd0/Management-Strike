// The language of the game. English is written in the code itself, and every text goes through `tr`, which looks up the Portuguese one.
import { PT, SAID } from './pt.ts';

export type Lang = 'en' | 'pt';
/** What each language calls itself, and the country whose flag stands for it. */
export const LANGS: [Lang, string, string][] = [['en', 'English', 'USA'], ['pt', 'Português (Brasil)', 'BRA']];
const KEPT = 'management-strike-lang', kept = () => { try { return localStorage.getItem(KEPT); } catch { return null; } };
export const lang: Lang = kept() === 'pt' ? 'pt' : 'en';
/** For dates and numbers. */
export const LOCALE = lang === 'pt' ? 'pt-BR' : 'en';
if (typeof document !== 'undefined') document.documentElement.lang = LOCALE;
/** Changes the language of this browser. Texts are looked up once, so the page has to load again: true if it does. */
export function speak(to: Lang): boolean { if (to === lang) return false; try { localStorage.setItem(KEPT, to); } catch { return false; } if (kept() !== to) return false; location.reload(); return true; }

const put = (text: string, v: unknown[]) => text.replace(/\{(\d)(!?)\}/g, (_, i, deep) => (deep ? portuguese(String(v[i])) : String(v[i])));
/** A text in the language of the player: tr('Text'), or tr`Text with ${something} in it`. */
export function tr(text: string | TemplateStringsArray, ...v: unknown[]): string {
  const key = typeof text === 'string' ? text : text.reduce((s, x, i) => `${s}{${i - 1}}${x}`); return put(lang === 'pt' ? PT[key] ?? key : key, v);
}
let said: [RegExp, string][] | null = null;
/** Finds a complete sentence, with its gaps already filled in. The ones with the most fixed words are tried first. */
export function portuguese(text: string): string {
  if (PT[text]) return PT[text]; const fixed = (k: string) => k.replace(/\{\d#?\}/g, '').length;
  said ??= Object.keys(SAID).sort((a, b) => fixed(b) - fixed(a)).map((k) => [new RegExp(`^${k.split(/(\{\d#?\})/).map((s, i) => (i % 2 ? (s.endsWith('#}') ? '(\\d+)' : '([^]+?)') : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')}$`), SAID[k]]);
  // A list, such as two names that are taken. News has commas too, but always a colon with them.
  const parts = text.includes(': ') ? [] : text.split(', '), each = parts.length > 1 ? parts.map(portuguese) : []; if (each.length && each.every((x, i) => x !== parts[i] || PT[x])) return each.join(', ');
  for (const [re, to] of said) { const m = re.exec(text); if (m) return put(to, m.slice(1).map((v) => (/^\d{1,3}(,\d{3})+$/.test(v) ? v.replaceAll(',', '.') : v))); } return text;
}
/** The same for texts that come from the rules of the game or from the server. */
export const local = (text: string) => (lang === 'pt' && text ? portuguese(text) : text);
