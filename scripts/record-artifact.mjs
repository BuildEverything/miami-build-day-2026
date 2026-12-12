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
  await page.locator('#top .row').nth(3).click(); await t(2600);           // a top-10 pin -> graph + ranked stops
  await page.screenshot({ path: `${OUT}/demo-${name}-${stamp}-2-graph.png` });
  await page.locator('#out [data-r]').first().click().catch(() => {}); await t(2400);   // follow a suggestion
  const box = await page.locator('#c').boundingBox();                    // tap a dot near the map centre
  await page.mouse.click(box.x + box.width * .4, box.y + box.height * .45); await t(2600);
  await page.screenshot({ path: `${OUT}/demo-${name}-${stamp}-3-dot.png` });
  const video = page.video(); await ctx.close();
  const file = `${OUT}/demo-${name}-${stamp}.webm`; renameSync(await video.path(), file);
  console.log('saved', file, errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no page errors');
}
const browser = await launch();
await run(browser, 'desktop', { viewport: { width: 1440, height: 900 } });
const { defaultBrowserType, ...phone } = devices['iPhone 13'];
await run(browser, 'phone', phone);
await browser.close();
