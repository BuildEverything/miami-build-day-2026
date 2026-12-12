import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { once } from 'node:events';
import next from 'next';

process.env.NEXT_TELEMETRY_DISABLED = '1';
process.env.ASSISTANT_PROVIDER = 'mock';
process.env.ASSISTANT_ALLOW_NETWORK = '0';

test('desktop and phone load the shell, send a message and show a streamed reply with a tool result', { timeout: 90_000 }, async () => {
  const app = next({ dev: true, hostname: '127.0.0.1' });
  const server = createServer(app.getRequestHandler());
  let browser;
  try {
    await app.prepare();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
    for (const viewport of [{ width: 1280, height: 800 }, { width: 320, height: 640 }]) {
      const page = await browser.newPage({ viewport });
      try {
        await page.route('**/*', route => new URL(route.request().url()).origin === url ? route.continue() : route.abort());
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(url);
        await page.getByRole('heading', { name: 'Assistant', exact: true }).waitFor();
        await page.getByText('Local mock', { exact: true }).waitFor();
        const sidebar = page.getByRole('complementary', { name: 'Workspace' });
        if (viewport.width === 320) {
          assert.equal(await sidebar.isVisible(), false);
          await page.getByRole('button', { name: 'Toggle workspace' }).click();
          await sidebar.waitFor();
          await page.getByRole('button', { name: 'Toggle workspace' }).click();
        } else {
          await sidebar.waitFor();
        }
        await page.getByRole('textbox', { name: 'Message' }).fill('red green blue');
        const stream = page.waitForResponse(response => response.url() === url + '/api/chat');
        await page.getByRole('button', { name: 'Send message' }).click();
        const response = await stream;
        assert.equal(response.status(), 200);
        assert.match(response.headers()['content-type'], /^application\/x-ndjson/);
        assert.deepEqual((await response.text()).trim().split('\n').map(line => JSON.parse(line).type),
          ['delta', 'tool', 'delta', 'done']);
        const assistant = page.locator('[data-role="assistant"]:not([data-streaming])');
        await assistant.getByText('I counted the words in your message. The result is shown below.').waitFor();
        await assistant.getByText('Word count 3').waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await app.close();
  }
});
