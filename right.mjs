// Right-clicks around the game and reports whether the browser menu was blocked: node right.mjs <url>
import { chromium } from 'playwright-core';
if (new URL(process.argv[2]).port === '4320') { console.error('This creates a test account. Use a server with a data folder of its own: node serve.mjs dist 4330 data-dev'); process.exit(1); }
const b = await chromium.launch({ channel: 'msedge' }), p = await b.newPage({ viewport: { width: 1500, height: 900 } }), out = [];
await p.addInitScript(() => { window.menus = []; addEventListener('contextmenu', (e) => setTimeout(() => window.menus.push(e.defaultPrevented)), true); });
const click = (n) => p.getByRole('button', { name: n, exact: true }).first().click();
const right = async (where, sel) => { await p.evaluate(() => { window.menus = []; }); await p.locator(sel).first().click({ button: 'right' }); await p.waitForTimeout(60); out.push(`${where}: ${JSON.stringify(await p.evaluate(() => window.menus))}`); };
await p.goto(process.argv[2]); await click('Create account'); await p.fill('#who', `test-${Date.now().toString(36)}`); await p.fill('#word', 'a password for tests'); await click('Create my account'); await p.locator('#n').waitFor(); await right('start screen', '#n'); await p.fill('#n', 'Test'); await p.fill('#t', 'TST'); await click('Fill in the rest for me'); await p.waitForFunction(() => [...document.querySelectorAll('.rookie input')].every((i) => i.value)); await click('Start playing'); await right('office', 'main');
await click('Tactics'); await click('New'); await right('tactics map', '.stage canvas'); out.push('tactics unchanged by right click: ' + (await p.getByRole('button', { name: 'Clear route' }).count() === 0));
await click('Practice'); await click('Go to the match'); await p.locator('.maps button').first().click(); await click('Start match'); await right('match', '.stage canvas'); await right('player panel', '.guy');
console.log(out.join('\n')); await b.close();
