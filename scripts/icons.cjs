// Raster sizes for iOS home screens and Android installs, using the same crest as the game.
const { chromium } = require('playwright');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
(async function () {
  const browser = await chromium.launch();
  try {
    for (const [size, name] of [[180, 'touch'], [192, 'icon-192'], [512, 'icon-512']]) {
      const page = await browser.newPage({ viewport: { width: size, height: size } });
      await page.goto(pathToFileURL(path.resolve('assets/crest.svg')).href);
      await page.screenshot({ path: 'assets/' + name + '.png' });
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(function (e) { console.error(e); process.exitCode = 1; });
