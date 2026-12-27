// Browser check: node shot.mjs <url> <output folder>. Plays through the main screens and saves pictures.
import { chromium } from 'playwright-core';
const [url, out] = process.argv.slice(2), b = await chromium.launch({ channel: 'msedge' });
const p = await b.newPage({ viewport: { width: 1600, height: 960 } }), errors = [];
p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); p.on('dialog', (d) => d.accept());
const shot = (n) => p.screenshot({ path: `${out}/${n}.png` }), click = (name) => p.getByRole('button', { name, exact: true }).first().click();
const spot = async (fx, fy, tx, ty) => { const r = await p.locator('.stage canvas').boundingBox(); await p.mouse.move(r.x + r.width * fx, r.y + r.height * fy); await p.mouse.down(); if (tx) await p.mouse.move(r.x + r.width * tx, r.y + r.height * ty, { steps: 6 }); await p.mouse.up(); };
await p.goto(url); await p.fill('#n', 'Harbour Five'); await p.fill('#t', 'HBR'); await shot('n0-start'); await click('Start a new career'); await shot('n1-office');
for (const n of ['Squad', 'Market', 'Armoury', 'Season', 'Club']) { await click(n); await shot('n2-' + n.toLowerCase()); }
await click('Tactics'); await click('New'); for (const q of [[0.86, 0.75], [0.6, 0.85], [0.35, 0.87]]) await spot(...q); await click('Smoke'); await spot(0.17, 0.75); await click('Molotov'); await spot(0.12, 0.8); await shot('n3-tactic');
await click('Undo'); await click('Redo'); await click('Test run'); await p.waitForTimeout(3500); await shot('n4-testrun'); await click('Stop test'); await click('Use this plan');
await click('Eco rounds'); await click('Defence'); await shot('n4b-eco'); await click('Maps'); await shot('n5-maps'); await click('New map'); await click('Cover'); await spot(0.66, 0.47, 0.7, 0.52); await shot('n6-mapedit'); await click('Save map'); await click('Check if it is fair'); await p.locator('.verdict', { hasText: 'Attackers won' }).waitFor({ timeout: 40000 }); console.log(await p.locator('.verdict').innerText()); await click('Back to maps');
await click('Office'); await click('Go to the match'); await shot('n7-ban'); await p.locator('.maps button').nth(3).click(); for (const l of ['Attack', 'Defence', 'Eco attack', 'Eco defence']) await p.getByLabel(l, { exact: true }).selectOption('auto'); await shot('n7b-ready'); await click('Start match'); await p.waitForTimeout(1500); await shot('n8a-buy'); await click('2x'); await p.waitForTimeout(2500);
for (let i = 0; i < 5; i++) { await click('Skip round'); await p.waitForTimeout(250); } await p.waitForTimeout(9000); await shot('n8-match'); await p.waitForTimeout(3000); await shot('n9-match'); await p.waitForTimeout(3000); await shot('n10-match');
console.log('frames per second:', await p.evaluate(() => new Promise((ok) => { let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t < 2000 ? requestAnimationFrame(f) : ok(Math.round(n / 2)); }; f(); })));
await click('Finish match'); await p.getByRole('button', { name: 'Continue' }).waitFor({ timeout: 20000 }); await shot('n11-report'); await click('Continue');
await p.setViewportSize({ width: 390, height: 800 }); for (const n of ['Office', 'Squad', 'Tactics', 'Maps', 'Market', 'Armoury']) { await click(n); await p.waitForTimeout(150); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 0) console.log(`phone overflow on ${n}: ${o}px`); } await click('Tactics'); await shot('n12-phone');
console.log('errors:', errors.length ? errors : 'none'); await b.close();
