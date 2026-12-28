'use strict';

// node tests/gameplay.cjs [URL] [chromium|webkit|firefox]
// 每个尺寸使用新的浏览器上下文。只固定游戏的随机数，不写入存档或调用引擎操作。
const assert = require('node:assert/strict');
const playwright = require('playwright');
const [, , url = 'http://127.0.0.1:18431/', browserName = 'chromium'] = process.argv;
const viewports = [[390, 844], [320, 568], [844, 390]];

async function play(browser, [width, height]) {
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true,
    isMobile: browserName !== 'firefox', reducedMotion: 'reduce', locale: 'zh-CN'
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(8000);

  const modal = page.locator('#modal-root');
  const button = (action, filter = '', root = page) =>
    root.locator('[data-action="' + action + '"]' + filter + ':visible').first();
  const tap = (...args) => button(...args).tap();
  const close = () => tap('close-modal', '', modal);
  const read = (key = 'auto') => page.evaluate(k =>
    JSON.parse(localStorage.getItem('adventure-book.v02.' + k))?.state, key);
  const screen = async expected => {
    const state = await read();
    assert.equal(state?.screen, expected);
    return state;
  };
  const load = async () => {
    await page.goto(url);
    await page.evaluate(() => window.AdventureEngine.setRng(() => 0.99));
  };
  const resume = async () => {
    const before = await read();
    // 触发真正的页面隐藏，再从新的文档恢复，涵盖移动浏览器回收标签页的场景。
    await page.evaluate(() => {
      addEventListener('pagehide', () => sessionStorage.setItem('qa-hidden', '1'), { once: true });
    });
    await page.goto('about:blank');
    await load();
    assert.equal(await page.evaluate(() => sessionStorage.getItem('qa-hidden')), '1');
    await tap('continue-auto');
    assert.deepEqual(await read(), before);
  };
  const enter = async () => {
    await tap('open-dungeon');
    assert.equal(await modal.locator('.dungeon-card').count(), 3);
    assert.equal(await modal.locator('.dungeon-card.is-locked').count(), 2);
    await tap('enter-dungeon', '[data-stage="1"]');
    assert.equal((await screen('explore')).world.run.nodes.length, 9);
  };
  const adverseBattle = async () => {
    await page.evaluate(() => window.AdventureEngine.setRng(() => 0.99));
    await enter();
    await tap('explore-next');
    await page.evaluate(() => {
      // 令战士失手、弓手命中，第二回合后可以选择逃跑或继续战斗。
      const rolls = [0.01, 0.99, 0.99, 0.01, 0.99, 0.01, 0.99, 0.01];
      let i = 0;
      window.AdventureEngine.setRng(() => rolls[i++ % rolls.length]);
    });
    await tap('attack');
    assert.ok(await button('flee-combat').isDisabled());
    await tap('attack');
    assert.equal((await screen('combat')).combat.round, 2);
  };

  try {
    await load();
    await tap('new-game');
    const initial = await screen('town');
    await tap('open-help');
    await close();
    await tap('open-character', '', page.locator('.pocket-nav'));
    await tap('open-rename', '', modal);
    const name = '灰灯镇的旅人甲乙丙丁戊己';
    await page.locator('#rename-input').fill(name);
    await tap('rename-confirm');
    assert.equal((await read()).player.name, name);
    await close();
    await tap('open-save');
    assert.equal(await modal.locator('.slot-row').count(), 5);
    await tap('save-slot', '[data-slot="1"]');
    await tap('save-slot', '[data-slot="5"]');
    const checkpoint = await read('slot.5');
    assert.deepEqual(checkpoint, await read());
    await close();

    // 重复打开的旧标签页离开时，不能把新进度覆盖回第一天。
    const stale = width === 390 ? await context.newPage() : null;
    if (stale) {
      await stale.goto(url);
      await button('continue-auto', '', stale).tap();
      await page.bringToFront();
    }
    await tap('open-inn');
    await tap('inn-rest');
    const rested = await screen('inn');
    assert.equal(rested.world.day, initial.world.day + 1);
    assert.equal(rested.player.gold, initial.player.gold - 5);
    if (stale) {
      await stale.goto('about:blank');
      await stale.close();
      assert.deepEqual(await read(), rested);
    }
    await tap('leave-subscreen');
    await tap('open-guild');
    await tap('accept-quest', '[data-quest="s1_gather"]');
    assert.equal((await screen('guild')).world.guild.active.s1_gather.progress, 0);
    await tap('leave-subscreen');

    // 第二天的固定商店货架上有智力 +1 头盔，买两件锻造后可装备。
    await tap('open-shop');
    await tap('buy', '[data-item="healing_potion"]');
    assert.equal((await screen('shop')).player.inventory[0].qty, 2);
    await page.getByRole('button', { name: '出售行囊', exact: true }).tap();
    await tap('sell', '[data-item="healing_potion"]');
    assert.equal((await read()).player.inventory[0].qty, 1);
    await page.getByRole('button', { name: '购买商品', exact: true }).tap();
    const helmet = '[data-item="gear_helmet_int_1_1"]';
    await tap('buy', helmet);
    await tap('buy', helmet);
    await tap('leave-subscreen');
    await tap('open-smith');
    await tap('forge-toggle', helmet);
    assert.ok(await button('forge-confirm').isDisabled());
    await tap('forge-toggle', helmet);
    await tap('forge-confirm');
    const forged = 'gear_helmet_int_2_0';
    assert.ok((await screen('smith')).player.inventory.some(i => i.id === forged && i.qty === 1));
    await tap('leave-subscreen');
    await tap('open-character');
    await tap('equip', '[data-item="' + forged + '"]');
    assert.equal((await read()).player.equipment.shield, forged);
    await tap('unequip', '[data-slot="shield"]', modal);
    assert.equal((await read()).player.equipment.shield, null);
    await tap('equip', '[data-item="' + forged + '"]');
    await close();

    await enter();
    for (let node = 0; node < 9; node++) {
      assert.equal((await screen('explore')).world.floorStep, node);
      await tap('explore-next');
      if (node < 2) {
        await screen('combat');
        await tap('attack');
        assert.equal((await read()).combat.round, 1);
        if (node === 0) {
          await tap('open-save');
          assert.equal(await modal.locator('[data-action="save-slot"], [data-action="load-slot"]').count(), 0);
          await close();
          await resume();
        }
        await tap('attack');
        assert.equal((await read()).combat.phase, 'victory');
        await tap('continue-combat');
      } else if (node === 4) {
        await screen('camp');
        await tap('camp-rest-up');
        assert.ok((await read()).world.campRestUsed);
        assert.ok(await button('camp-rest-down').isDisabled());
        await tap('leave-camp');
      } else {
        await screen('event');
        await tap('choose-option', ':enabled');
        await screen('result');
        await tap('continue-result');
      }
    }
    assert.equal((await screen('explore')).world.floor, 2);
    await tap('return-town');
    const returned = await screen('town');
    assert.ok(returned.world.guild.active.s1_gather.done);
    await tap('open-guild');
    await tap('submit-quest', '[data-quest="s1_gather"]');
    const reward = await read();
    assert.ok(reward.world.guild.completed.s1_gather);
    assert.equal(reward.player.gold, returned.player.gold + 30);
    await tap('leave-subscreen');
    await tap('open-character');
    await tap('alloc', '[data-attr="str"]');
    await tap('alloc', '[data-attr="str"]');
    await tap('rankup', '[data-attr="str"]');
    assert.equal((await read()).player.attrs.str.tier, 2);
    await close();

    await tap('open-save');
    await tap('save-slot', '[data-slot="5"]');
    await close();
    assert.deepEqual(await read('slot.5'), checkpoint);
    assert.notDeepEqual(await read('slot.1'), await read());
    await tap('save-slot', '[data-slot="1"]');
    await tap('confirm-overwrite');
    assert.deepEqual(await read('slot.1'), await read());
    await tap('go-title', '', modal);
    await tap('open-title-load');
    await tap('load-slot', '[data-slot="5"]');
    assert.deepEqual(await screen('town'), checkpoint);

    await adverseBattle();
    const fighting = await read();
    await tap('flee-combat');
    await close();
    assert.deepEqual(await read(), fighting);
    await tap('flee-combat');
    await tap('confirm-flee');
    const escaped = await screen('town');
    assert.equal(escaped.player.gold, Math.floor(checkpoint.player.gold / 2));
    assert.equal(escaped.player.inventory.length, 0);
    await tap('open-save');
    await tap('load-slot', '[data-slot="5"]');
    await adverseBattle();
    for (let i = 0; i < 3; i++) await tap('attack');
    assert.equal((await read()).combat.phase, 'defeat');
    await tap('continue-combat');
    await screen('dead');
    await tap('open-save');
    await tap('load-slot', '[data-slot="5"]');
    assert.deepEqual(await screen('town'), checkpoint);
    assert.deepEqual(errors, []);
    console.log('PASS', browserName, width + '×' + height);
  } finally {
    await context.close();
  }
}

(async () => {
  assert.ok(['chromium', 'webkit', 'firefox'].includes(browserName), '请选择 chromium、webkit 或 firefox');
  const browser = await playwright[browserName].launch();
  try {
    for (const size of viewports) await play(browser, size);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
