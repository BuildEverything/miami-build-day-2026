// One-pass recording of the shareable demo (served locally from ./artifact on :4318).
import { chromium, devices } from 'playwright';
import { mkdirSync, renameSync } from 'node:fs';
const URL = process.env.DEMO_URL ?? 'http://127.0.0.1:4318/';
const OUT = 'recordings'; mkdirSync(OUT, { recursive: true });
const stamp = (process.env.BUILD ?? 'dev') + '-' + new Date().toISOString().slice(11, 19).replace(/:/g, '');
async function launch() { for (const o of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) { try { return await chromium.launch(o); } catch {} } throw new Error('no chromium'); }
async function run(browser, name, opts) {
  const ctx = await browser.newContext({ ...opts, recordVideo: { dir: OUT, size: opts.viewport } });
  const page = await ctx.newPage(); const t = ms => page.waitForTimeout(ms);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(URL, { waitUntil: 'networkidle' }); await t(2500);
  await page.screenshot({ path: `${OUT}/demo-${name}-${stamp}-1-top10.png` });
  const names = await page.evaluate(() => window.__G.graphs.map(g => g.venue.name));
  const rows = page.locator('#top .row'); let pick = rows.nth(3);
  for (let i = 0; i < await rows.count(); i++) { const tx = await rows.nth(i).innerText(); if (names.some(n => tx.includes(n))) { pick = rows.nth(i); break; } }
  await pick.click(); await t(1200);                                       // pin + Tavily searches running
  await page.screenshot({ path: `${OUT}/demo-${name}-${stamp}-2-tavily.png` });
  await t(2200);                                                           // sources, facts, ranked + routed stops
  await page.screenshot({ path: `${OUT}/demo-${name}-${stamp}-3-graph.png` });
  await page.locator('#pop details[data-sec=now] > summary').click().catch(() => {}); await t(1400);   // expand What's on
  await page.screenshot({ path: `${OUT}/demo-${name}-${stamp}-3a-card.png` });
  await page.locator('#pop details[data-sec=safe] > summary').click().catch(() => {}); await t(500);
  await page.locator('#pop [data-tip=police]').click().catch(() => {}); await t(1600);             // show police station on map
  await page.screenshot({ path: `${OUT}/demo-${name}-${stamp}-3b-police.png` });
  await page.locator('#pop [data-tip=police]').click().catch(() => {}); await page.locator('#recenter').click().catch(() => {}); await t(1200);
  await page.locator('#pop [data-act=park]').click().catch(() => {}); await t(2600);              // Find parking
  await page.screenshot({ path: `${OUT}/demo-${name}-${stamp}-4-parking.png` });
  await page.locator('#pop [data-act=dir]').click().catch(() => {}); await t(2200);               // Directions from you
  await page.locator('#pop [data-act=next]').click().catch(() => {}); await t(2600);              // Next stops (routes)
  await page.locator('#pop [data-mode=walk]').click().catch(() => {}); await t(1400);
  await page.screenshot({ path: `${OUT}/demo-${name}-${stamp}-4b-next.png` });
  await page.locator('#tsw').click().catch(() => {}); await t(1600); await page.locator('#tsw').click().catch(() => {}); await t(1400);   // Tavily off/on
  for (let i = 0; i < 3; i++) { await page.locator('#zoom [data-zoom="0.5"]').click(); await t(900); }   // zoom out pass
  await page.screenshot({ path: `${OUT}/demo-${name}-${stamp}-5-zoomout.png` });
  for (let i = 0; i < 3; i++) { await page.locator('#zoom [data-zoom="2"]').click(); await t(900); }     // zoom back in
  await page.locator('#lists [data-list]').nth(1).click().catch(() => {}); await t(2200);          // List skill -> pins
  await page.screenshot({ path: `${OUT}/demo-${name}-${stamp}-5b-list.png` });
  await page.locator('#lists [data-list]').nth(1).click().catch(() => {}); await t(600);
  await page.locator('#top .row', { hasText: 'Bayfront Park' }).first().click().catch(() => {}); await t(3400);
  await page.locator('#pop details[data-sec=plan] > summary').click().catch(() => {}); await t(400);
  await page.locator('#pop [data-plan]').click().catch(() => {}); await t(1800);                   // Research skill
  await page.locator('#pop .plan').hover().catch(() => {}); await page.mouse.wheel(0, 300); await t(1200);
  await page.screenshot({ path: `${OUT}/demo-${name}-${stamp}-5c-research.png` });
  await page.locator('#pop [data-act=park]').click().catch(() => {}); await t(2200);                    // route to parking
  await page.locator('#out [data-r]').first().click().catch(() => {}); await t(3600);   // follow a suggestion
  const box = await page.locator('#c').boundingBox();                    // tap a dot near the map centre
  await page.mouse.click(box.x + box.width * .4, box.y + box.height * .45); await t(3400);
  await page.screenshot({ path: `${OUT}/demo-${name}-${stamp}-6-dot.png` });
  const video = page.video(); await ctx.close();
  const file = `${OUT}/demo-${name}-${stamp}.webm`; renameSync(await video.path(), file);
  console.log('saved', file, errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no page errors');
}
const browser = await launch();
await run(browser, 'desktop', { viewport: { width: 1440, height: 900 } });
const { defaultBrowserType, ...phone } = devices['iPhone 13'];
await run(browser, 'phone', phone);
await browser.close();
