// Answers everything under /api/: accounts, careers, published maps, and what admins do.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { gzipSync } from 'node:zlib';
import { accountStore, type User } from './accounts.ts';
import { copyBefore, copyOfToday, openDb, Refused } from './db.ts';
import { mapStore } from './maps.ts';
import { clubStore } from './clubs.ts';
import { rev } from './rev.ts';

const REV = rev(), COOKIE = 'management_strike', MONTH = 30 * 86400, SMALL = 10e3, MAP = 400e3, CAREER = 2e6;
/** Slows down guessing and mass sign-ups. A try counts from the moment it starts, and is taken back if it was fine. */
function limiter(most: number, minutes: number) {
  const seen = new Map<string, number[]>(), recent = (k: string) => (seen.get(k) ?? []).filter((t) => Date.now() - t < minutes * 60e3);
  return { full: (k: string) => recent(k).length >= most, add(k: string) { if (seen.size > 5000) for (const o of seen.keys()) if (!recent(o).length) seen.delete(o); const t = Date.now(); seen.set(k, [...recent(k), t]); return () => { const l = seen.get(k) ?? [], i = l.indexOf(t); if (i >= 0) l.splice(i, 1); }; } };
}

export function gameApi(dir: string, { signUps = 10 } = {}) {
  const db = openDb(dir), people = accountStore(db), maps = mapStore(db), clubs = clubStore(db, maps.shared), copy = () => void copyOfToday(db, dir).catch((e) => console.error('No backup today:', e.message)), daily = setInterval(copy, 3600e3).unref(); copy();
  const wrongHere = limiter(10, 5), wrongName = limiter(30, 5), joined = limiter(signUps, 60);
  // Behind a web server on this computer, that one says who is really asking.
  const from = (req: IncomingMessage) => { const a = req.socket.remoteAddress ?? ''; return (/^(::1|(::ffff:)?127\.)/.test(a) && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim()) || a; };
  const cookie = (req: IncomingMessage, token: string) => `${COOKIE}=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${token ? MONTH : 0}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`;
  const raw = async (req: IncomingMessage, type: string, max: number) => {
    // Other websites cannot send these kinds of data here without asking first, and they never get a yes.
    if (req.headers['content-type']?.split(';')[0].trim() !== type) throw new Refused(`Send ${type}.`, 415);
    const parts: Buffer[] = []; let n = 0; for await (const c of req) { n += c.length; if (n > max) throw new Refused('That is too big.', 413); parts.push(c); } return Buffer.concat(parts);
  };
  const json = async (req: IncomingMessage, max = SMALL) => { const b = await raw(req, 'application/json', max); try { const v = JSON.parse(b.toString('utf8')); if (v && typeof v === 'object') return v; } catch { /* told below */ } throw new Refused('Send JSON.'); };

  async function answer(req: IncomingMessage, res: ServerResponse): Promise<unknown> {
    const url = new URL(req.url!, 'http://x'), what = `${req.method} ${url.pathname.slice(5)}`, token = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1] ?? '', me = people.who(token), ip = from(req);
    if (req.method !== 'GET' && req.headers.origin && URL.parse(req.headers.origin)?.host !== req.headers.host) throw new Refused('Not from another website.', 403);
    const enter = (r: { user: User; token: string }) => { res.setHeader('set-cookie', cookie(req, r.token)); return { user: r.user }; };
    const guess = async <T>(name: string, fn: () => Promise<T>, no: string) => { if (wrongHere.full(ip) || wrongName.full(name)) throw new Refused('Too many wrong passwords. Wait five minutes.', 429); const back = [wrongHere.add(ip), wrongName.add(name)], r = await fn(); if (!r) throw new Refused(no); for (const b of back) b(); return r; };
    switch (what) {
      case 'GET me': return { user: me, first: people.empty() };
      case 'POST account/register': { const q = await json(req); if (joined.full(ip)) throw new Refused('Too many new accounts from here. Try again in an hour.', 429); const back = joined.add(ip); try { return enter(await people.register(q.name, q.password, q.lang)); } catch (e) { back(); throw e; } }
      case 'POST account/login': { const q = await json(req); const r = await guess(String(q.name).trim().toLowerCase().slice(0, 40), () => people.login(q.name, q.password), 'The name or the password is wrong.'); if (q.lang) { people.speak(r.user.id, q.lang); r.user.lang = q.lang; } return enter(r); }
      case 'POST account/logout': people.logout(token); res.setHeader('set-cookie', cookie(req, '')); return;
    }
    if (!me) throw new Refused('Sign in first.', 401);
    switch (what) {
      case 'POST account/password': { const q = await json(req); await guess(me.id, () => people.change(me.id, q.old, q.password, token), 'Your old password is wrong.'); return; }
      case 'POST account/language': people.speak(me.id, (await json(req)).lang); return;
      case 'GET career': return people.career(me.id);
      case 'POST career': return people.keep(me.id, Number(url.searchParams.get('rev')), (url.searchParams.get('mark') ?? '').slice(0, 40), await raw(req, 'application/gzip', CAREER));
      case 'GET club': return { club: clubs.view(me.id) };
      case 'GET club/ideas': return clubs.ideas();
      case 'POST club': return clubs.create(me.id, await json(req));
      case 'POST club/orders': return clubs.orders(me.id, await json(req));
      case 'GET club/rivals': return clubs.rivals(me.id);
      case 'POST club/challenge': { const q = await json(req); if (q.rev !== REV && q.rev !== 'dev') throw new Refused('The game has been updated. Load the page again, then play.', 426); return clubs.challenge(me.id, q.id, q.ban); }
      case 'GET club/match': return clubs.match(me.id, url.searchParams.get('id'));
      case 'POST club/clear': return clubs.clear(me.id);
      case 'POST club/release': return clubs.release(me.id, (await json(req)).id);
      case 'POST club/rookie': return clubs.rookie(me.id, await json(req));
      case 'GET market': return clubs.market(me.id);
      case 'POST market/offer': { const q = await json(req); return clubs.offer(me.id, q.id, q.price ?? null); }
      case 'POST market/buy': { const q = await json(req); return clubs.buy(me.id, q.id, q.price); }
      case 'GET ranking': return clubs.ranking();
      case 'GET maps': return { ...maps.shared(), mine: maps.mine(me.id), ...(me.admin && { waiting: maps.waiting() }) };
      case 'POST maps/publish': return maps.publish(me.id, await json(req, MAP));
      case 'POST maps/withdraw': return maps.withdraw(me.id, (await json(req)).key);
    }
    if (!url.pathname.startsWith('/api/admin/')) throw new Refused('Not found', 404); if (!me.admin) throw new Refused('Only for admins.', 403);
    switch (what) {
      case 'GET admin/maps': return maps.all();
      case 'POST admin/decide': { const q = await json(req); maps.decide(q.id, q.accept, q.note, q.mark, q.official); return maps.all(); }
      case 'POST admin/official': { const q = await json(req); maps.official(q.id, q.on); return maps.all(); }
      case 'POST admin/turn': { const q = await json(req); maps.turn(q.id, q.on); return maps.all(); }
      case 'POST admin/change': { const q = await json(req, MAP); return maps.change(q.id, q.map, q.mark); }
      case 'POST admin/remove': maps.remove((await json(req)).id); return maps.all();
      case 'POST admin/restore': { const q = await json(req); maps.restore(q.id, q.original); return maps.all(); }
      case 'POST admin/erase': maps.erase((await json(req)).id); return maps.all();
      case 'POST admin/wipe': {
        const q = await json(req); await guess(me.id, () => people.owns(me.id, q.password), 'Your password is wrong.'); clubs.quiet(); await copyBefore(db, dir, 'wipe'); clubs.quiet();
        db.exec('BEGIN'); try { maps.wipe(me.id); people.wipe(me.id); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return;
      }
      case 'POST admin/order': maps.arrange((await json(req)).ids); return;
      case 'GET admin/players': return people.players(url.searchParams.get('find'), url.searchParams.get('from'));
      case 'POST admin/player': { const q = await json(req); people.set(me, q.id, q); return; }
      case 'POST admin/password': return people.renew((await json(req)).id, me);
    }
    throw new Refused('Not found', 404);
  }
  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    let code = 200, out: unknown; try { out = (await answer(req, res)) ?? {}; } catch (e) { code = e instanceof Refused ? e.code : 500; if (code === 500) console.error(e); out = { error: e instanceof Refused ? e.message : 'The game server had a problem.' }; }
    const text = JSON.stringify(out), zip = text.length > 1400 && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(zip && { 'content-encoding': 'gzip' }), ...(code === 413 && { connection: 'close' }) }).end(zip ? gzipSync(text) : text);
  };
  return Object.assign(handle, { close() { clearInterval(daily); db.close(); } });
}
