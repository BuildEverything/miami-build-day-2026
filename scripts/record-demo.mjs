// One-pass scripted recording of /map: pick venue -> instant pin -> Tavily graph -> chips.
// Usage: node scripts/record-demo.mjs [venue]   (dev server on :4317)
import { chromium, devices } from 'playwright';
import { mkdirSync, renameSync } from 'node:fs';

const URL = process.env.APP_URL ?? 'http://127.0.0.1:4317/map';
const VENUE = process.argv[2] ?? 'Ball & Chain';
const OUT = 'recordings';
mkdirSync(OUT, { recursive: true });
const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');

async function launch() {
  for (const o of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
    try { return await chromium.launch(o); } catch {}
  }
  throw new Error('no chromium available');
}

async function run(browser, name, ctxOpts) {
  const ctx = await browser.newContext({ ...ctxOpts, recordVideo: { dir: OUT, size: ctxOpts.viewport } });
  const page = await ctx.newPage();
  const t = ms => page.waitForTimeout(ms);
  await page.goto(URL, { waitUntil: 'networkidle' });
  await t(2500);
  const box = page.getByLabel('Search places');
  await box.click();
  await box.pressSequentially(VENUE, { delay: 90 });
  await page.locator('.vm-results button').first().waitFor();
  await t(700);
  await page.locator('.vm-results button', { hasText: VENUE }).first().click();
  // Phase 1: pin lands instantly. Phase 2: wait for the graph.
  await page.locator('.vm-step[data-state=done]').nth(1).waitFor({ timeout: 90_000 });
  await t(3000);
  const panel = page.locator('.vm-panel');
  await panel.evaluate(el => el.scrollTo({ top: el.scrollHeight / 2, behavior: 'smooth' }));
  await t(1800);
  const chip = page.locator('.vm-chip-pinned').first();
  if (await chip.count()) { await chip.scrollIntoViewIfNeeded(); await chip.click(); await t(2200); }
  const chip2 = page.locator('.vm-chip-pinned').nth(2);
  if (await chip2.count()) { await chip2.click(); await t(2200); }
  const src = page.locator('.vm-sources summary');
  if (await src.count()) { await src.click(); await panel.evaluate(el => el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })); await t(2500); }
  await page.screenshot({ path: `${OUT}/${name}-${stamp}.png` });
  const video = page.video();
  await ctx.close();
  const file = `${OUT}/${name}-${stamp}.webm`;
  renameSync(await video.path(), file);
  console.log('saved', file);
}

const browser = await launch();
await run(browser, 'desktop', { viewport: { width: 1440, height: 900 } });
const { defaultBrowserType, ...phone } = devices['iPhone 13'];
await run(browser, 'phone', { ...phone });
await browser.close();
