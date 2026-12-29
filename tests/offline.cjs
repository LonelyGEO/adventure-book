'use strict';
// Shut down the web origin after installation; works even on WebKit builds that
// block all navigation (including service workers) under setOffline(true).
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium, webkit } = require('playwright');
const folder = path.resolve(__dirname, '..', 'dist');
const mime = {
  html: 'text/html; charset=utf-8', js: 'application/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json'
};

async function play(engine) {
  const browser = await engine.launch();
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const file = path.join(folder, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!file.startsWith(folder + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      response.writeHead(404).end();
      return;
    }
    response.setHeader('Content-Type', mime[path.extname(file).slice(1)] || 'application/octet-stream');
    response.setHeader('Cache-Control','no-store');
    response.end(fs.readFileSync(file));
  });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    const local = pathToFileURL(path.join(folder,'offline.html')).href;
    const source = pathToFileURL(path.join(folder, '..', 'index.html')).href;
    for (const address of [url, local, source]) {
      const context = await browser.newContext({
        viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce'
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      if (address !== url) {
        page.on('request', req => {
          if (/^https?:/.test(req.url())) errors.push('External request ' + req.url());
        });
        page.on('requestfailed', req => errors.push('Local file failed ' + req.url()));
      }
      page.setDefaultTimeout(10000);
      const tap = action => page.locator('[data-action="' + action + '"]:visible').first().tap();
      await page.goto(address);
      await tap('new-game');
      await tap('open-dungeon');
      await tap('enter-dungeon');
      if (address === url) {
        await page.waitForFunction(() => !!navigator.serviceWorker.controller);
        const cached = await page.evaluate(async () => (await caches.match(location.href))?.ok);
        assert.ok(cached);
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
        // No active server or browser HTTP cache remains.
        await page.goto('about:blank');
        await page.goto(url);
      } else {
        await page.reload();
      }
      await tap('continue-auto');
      const screen = () => page.locator('#story-panel').getAttribute('data-screen');
      assert.equal(await screen(), 'explore');
      await tap('explore-next');
      assert.notEqual(await screen(), 'explore');
      assert.deepEqual(errors, []);
      const mode = address === url ? 'cached with origin shut down' :
        address === local ? 'standalone offline file' : 'local index.html';
      console.log(engine.name(), mode, 'OK');
      await context.close();
    }
  } finally {
    if (server.listening) server.close();
    await browser.close();
  }
}
(async () => { for (const engine of [chromium, webkit]) await play(engine); })().catch(error => {
  console.error(error); process.exitCode = 1;
});
