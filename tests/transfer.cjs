'use strict';
// Export in one context and import into a fresh browser. Never use the player's own profile.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium, webkit } = require('playwright');
const url = process.argv[2] || 'http://127.0.0.1:18431/dist/';
const actions = page => action => page.locator('[data-action="' + action + '"]:visible').first().tap();
const read = (page, key = 'auto') => page.evaluate(k => JSON.parse(localStorage.getItem('adventure-book.v02.' + k))?.state, key);
const newPlayer = async (browser, width, height) => {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true,
    locale: 'zh-CN', reducedMotion: 'reduce', acceptDownloads: true });
  page.setDefaultTimeout(12000);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await actions(page)('new-game');
  return page;
};

async function transfer(sender, receiver) {
  const old = await newPlayer(sender, 390, 844);
  const tap = actions(old);
  await tap('open-character');
  await tap('open-rename');
  await old.locator('#rename-input').fill('灰灯镇<旅人>甲');
  await tap('rename-confirm');
  await tap('close-modal');
  await tap('open-inn');
  await tap('inn-rest');
  await tap('leave-subscreen');
  await tap('open-guild');
  await tap('accept-quest');
  await tap('leave-subscreen');
  await tap('open-shop');
  await tap('buy');
  await tap('leave-subscreen');
  await tap('open-dungeon');
  await tap('enter-dungeon');
  await tap('return-town');
  const state = await read(old);
  await tap('open-save');
  const ready = old.waitForEvent('download');
  await tap('export-game');
  const download = await ready;
  const bytes = await fs.readFile(await download.path());
  const valid = JSON.parse(bytes.toString());
  assert.deepEqual(valid.state, state);
  assert.match(download.suggestedFilename(), /\.json$/);
  await old.context().close();

  const next = await newPlayer(receiver, 320, 568);
  const act = actions(next);
  const initial = await read(next);
  await act('open-save');
  await act('save-slot');
  const select = async buffer => {
    const wait = next.waitForEvent('filechooser');
    await act('import-game');
    await (await wait).setFiles({ name: 'transfer.json', mimeType: 'application/json', buffer });
  };
  const bad = structuredClone(valid);
  bad.state.player.attrs.str.points = '<img src=x>';
  for (const data of [Buffer.from('{}'), Buffer.from(JSON.stringify(bad)), Buffer.alloc(513 * 1024)]) {
    await next.evaluate(() => document.getElementById('toast-root').replaceChildren());
    await select(data);
    await next.locator('.toast-bad').waitFor();
    assert.deepEqual(await read(next), initial);
  }
  await select(bytes);
  await next.locator('[data-action="confirm-import"]').waitFor();
  assert.ok((await next.locator('.modal-lead').innerText()).includes(state.player.name));
  assert.equal(await next.locator('.modal-lead img').count(), 0);
  await act('close-modal');
  assert.deepEqual(await read(next), initial);
  await select(bytes);
  await act('confirm-import');
  assert.deepEqual(await read(next), state);
  assert.deepEqual(await read(next, 'slot.1'), initial);
  await next.reload();
  await act('continue-auto');
  assert.deepEqual(await read(next), state);
  await act('open-dungeon');
  await act('enter-dungeon');
  await act('open-save');
  assert.equal(await next.locator('#save-file').count(), 0);
  await next.context().close();
  console.log('PASS', sender.browserType().name(), 'to', receiver.browserType().name(), 'import, cancel, invalid data and manual save');
}
(async () => {
  const a = await chromium.launch(), b = await webkit.launch();
  try { await transfer(a, b); await transfer(b, a); }
  finally { await Promise.all([a.close(), b.close()]); }
})().catch(error => { console.error(error); process.exitCode = 1; });
