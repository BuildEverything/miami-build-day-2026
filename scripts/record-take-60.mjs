// One continuous 1920x1080, 60 fps take of the Miami venue graph map (the shareable build in ./artifact, served on
// :4318) for the AWAKENING reel. Tavily results are the ones baked into artifact/graphs.json: no live Tavily call.
// Windows only: ffmpeg gdigrab of a Chrome --app window pinned on top. Writes <out>.log (seconds from capture start).
//   python -m http.server 4318 --bind 127.0.0.1 --directory artifact
//   node scripts/record-take-60.mjs <out.mp4>
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const OUT = process.argv[2], URL = process.env.DEMO_URL ?? 'http://127.0.0.1:4318/', FPS = 60;
const wait = ms => new Promise(r => setTimeout(r, ms));
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(process.env.TAKE_TMP || tmpdir(), 'miami-take-')), {
  channel: 'chrome', headless: false, viewport: null, geolocation: { latitude: 25.7743, longitude: -80.1880 }, permissions: ['geolocation'],
  args: [`--app=${URL}`, '--window-position=0,0', '--window-size=1600,1000', '--disable-notifications', '--no-first-run',
    '--no-default-browser-check', '--hide-crash-restore-bubble', '--force-device-scale-factor=1'] });
const page = ctx.pages()[0] || await ctx.waitForEvent('page');
await page.waitForLoadState('networkidle');
const cdp = await ctx.newCDPSession(page);
const { windowId } = await cdp.send('Browser.getWindowForTarget');
for (let i = 0; i < 5; i++) {
  const m = await page.evaluate(() => ({ iw: innerWidth, ih: innerHeight, ow: outerWidth, oh: outerHeight }));
  if (m.iw === 1920 && m.ih === 1080) break;
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { left: 0, top: 0, width: m.ow + 1920 - m.iw, height: m.oh + 1080 - m.ih, windowState: 'normal' } });
  await wait(400);
}
const rect = await page.evaluate(() => ({ x: screenX + (outerWidth - innerWidth) / 2, y: screenY + outerHeight - innerHeight - (outerWidth - innerWidth) / 2, w: innerWidth, h: innerHeight }));
if (rect.w !== 1920 || rect.h !== 1080) throw new Error(`client area ${rect.w}x${rect.h}`);
const title = await page.title();
await new Promise(r => spawn('powershell', ['-NoProfile', '-Command', `Add-Type 'using System;using System.Runtime.InteropServices;public static class W{[DllImport("user32.dll")]public static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int cx,int cy,uint f);}';
  Get-Process chrome | Where-Object { $_.MainWindowTitle -eq '${title.replace(/'/g, "''")}' } | ForEach-Object { [W]::SetWindowPos($_.MainWindowHandle, [IntPtr](-1), 0, 0, 0, 0, 3) | Out-Null }`], { stdio: 'inherit' }).on('exit', r));
await page.mouse.move(1910, 1070);
await wait(4000);

const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'gdigrab', '-framerate', String(FPS), '-draw_mouse', '0',
  '-offset_x', String(Math.round(rect.x)), '-offset_y', String(Math.round(rect.y)), '-video_size', '1920x1080', '-i', 'desktop',
  '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', OUT],
  { stdio: ['pipe', 'inherit', 'inherit'] });
const done = new Promise(r => ff.on('exit', r));
await wait(600);
const t0 = Date.now(), log = [];
const mark = s => { const l = `${((Date.now() - t0) / 1000).toFixed(2)} ${s}`; log.push(l); console.log(l); };
const click = async (sel, name) => { try { await page.locator(sel).first().click({ timeout: 3000 }); mark(name); } catch { mark('MISS ' + name); } };

mark('start (handle)'); await wait(1500);
mark('establish: you-are-here origin, top venues on the map'); await wait(3000);
await page.fill('#q', 'Bayfront Park'); mark('search Bayfront Park'); await wait(700);
await click('#res button, #res [data-i]', 'choose Bayfront Park: card, Tavily searches and sources, ranked next stops'); await wait(5000);
await click('#tsw', 'Tavily off: next stops without Tavily'); await wait(2600);
await click('#tsw', 'Tavily on: next stops re-ranked with Tavily'); await wait(3000);
await click('#pop [data-act=dir]', 'directions: route on Overture roads'); await wait(3200);
await click('#pop [data-mode=walk]', 'walk route'); await wait(2200);
await click('#pop [data-mode=drive]', 'drive route'); await wait(3000);
mark('hold'); await wait(1500);
mark('end (handle)'); await wait(800);
ff.stdin.write('q'); await done; await ctx.close();
writeFileSync(OUT + '.log', log.join('\n') + '\n');
