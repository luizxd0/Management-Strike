import { local, tr } from './i18n.ts';
// Asks the game server for something, and turns its refusals into words for the player.
export class Told extends Error { code: number; constructor(text: string, code = 0) { super(text); this.code = code; } }
export const net = { /** Called when the server no longer knows who you are. */ signedOut: () => {} };
/** Sends JSON, or a packed career. Without a body it only asks. Code 0 means that the server could not be reached. */
export async function ask<T = unknown>(path: string, body?: object | Blob): Promise<T> {
  let r: Response, out: any = null; const packed = body instanceof Blob;
  try { r = await fetch(`api/${path}`, { signal: AbortSignal.timeout(20000), ...(body && { method: 'POST', body: packed ? body : JSON.stringify(body), headers: { 'content-type': packed ? 'application/gzip' : 'application/json' } }) }); if (r.headers.get('content-type')?.startsWith('application/json')) out = await r.json(); } catch { throw new Told(tr('The game server does not answer. Try again in a moment.')); }
  if (r.ok && out) return out; if (r.status === 401) net.signedOut(); throw new Told(out?.error ? local(out.error) : tr('The game server does not answer. Try again in a moment.'), out ? r.status : 0);
}
