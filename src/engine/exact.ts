// Browsers may round Math.sin and the like differently in the last digit, and over a match that decides who wins a duel.
// These use only plus, minus, times, divide and square root, which come out the same everywhere, so a match can be played again anywhere.
const HALF = Math.PI / 2, REST = 6.123233995736766e-17;
/** Sine and cosine of a small angle, up to an eighth of a turn. */
const s0 = (r: number) => { const z = r * r; return r * (1 + z * (-1 / 6 + z * (1 / 120 + z * (-1 / 5040 + z * (1 / 362880 + z * (-1 / 39916800 + z * (1 / 6227020800 - z / 1307674368000))))))); };
const c0 = (r: number) => { const z = r * r; return 1 + z * (-1 / 2 + z * (1 / 24 + z * (-1 / 720 + z * (1 / 40320 + z * (-1 / 3628800 + z * (1 / 479001600 - z / 87178291200)))))); };
const turned = (x: number, by: number) => { const k = Math.round(x / HALF), r = x - k * HALF - k * REST, q = (((k + by) % 4) + 4) % 4; return q === 0 ? s0(r) : q === 1 ? c0(r) : q === 2 ? -s0(r) : -c0(r); };
export const sin = (x: number) => turned(x, 0);
export const cos = (x: number) => turned(x, 1);
export const hypot = (x: number, y: number) => Math.sqrt(x * x + y * y);
/** For 0 to 1. Halving the angle twice leaves a number small enough for a short series. */
function atan(x: number): number {
  let v = x; for (let i = 0; i < 2; i++) v = v / (1 + Math.sqrt(1 + v * v));
  const z = v * v; let n = 0; for (let k = 21; k >= 1; k -= 2) n = 1 / k - z * n; return 4 * v * n;
}
export function atan2(y: number, x: number): number {
  const X = Math.abs(x), Y = Math.abs(y); if (!X && !Y) return 0;
  const t = Y > X ? HALF - atan(X / Y) : atan(Y / X), a = x < 0 ? Math.PI - t : t; return y < 0 ? -a : a;
}
export function exp(x: number): number { const v = x / 256; let n = 1; for (let k = 10; k >= 1; k--) n = 1 + (v * n) / k; for (let i = 0; i < 8; i++) n *= n; return n; }
