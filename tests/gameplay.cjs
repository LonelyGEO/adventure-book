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
  const skill = id => button('use-skill', '[data-skill="' + id + '"]');
  const potion = () => button('use-combat-item', '[data-item="healing_potion"]');
  const selectGroup = group => modal.locator('[data-skill-group="' + group + '"]').tap();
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
      // 战士主动跳过回合，弓手掷高点、战士掷低点。第三回合可以选择逃跑。
      const rolls = [0.99, 0.01];
      let i = 0;
      window.AdventureEngine.setRng(() => rolls[i++ % rolls.length]);
    });
    await tap('end-turn');
    assert.ok(await button('flee-combat').isDisabled());
    await tap('end-turn');
    assert.equal((await screen('combat')).combat.round, 3);
    assert.ok(await button('flee-combat').isEnabled());
  };
  const practice = async () => {
    await tap('open-training');
    const before = await screen('training');
    await tap('open-skills', '', page.locator('#story-panel'));
    await tap('learn-skill', '[data-skill="slash"]', modal);
    await tap('learn-skill', '[data-skill="charge"]', modal);
    await selectGroup('slots');
    await tap('skill-unequip', '[data-type="active"][data-index="1"]', modal);
    assert.deepEqual((await read()).player.skills.active, ['slash', null]);
    await selectGroup('attack');
    await tap('skill-equip', '[data-skill="charge"]', modal);
    await selectGroup('passive');
    await tap('learn-skill', '[data-skill="tough"]', modal);
    const trained = await screen('training');
    assert.deepEqual(trained.player.skills.levels, { slash: 2, charge: 1, tough: 1 });
    assert.deepEqual(trained.player.skills.active, ['slash', 'charge']);
    assert.deepEqual(trained.player.skills.passive, ['tough']);
    assert.equal(trained.player.unspentSkill, before.player.unspentSkill - 3);
    await close();
    await tap('train-practice');
    const start = await screen('combat');
    assert.equal(start.player.gold, trained.player.gold - 50);
    assert.ok(start.combat.training);
    assert.deepEqual(start.combat.enemyActor.skills, trained.player.skills);
    await skill('slash').tap();
    assert.ok(await skill('charge').isDisabled());
    await tap('end-turn');
    assert.ok((await read()).combat.stunned.player);
    assert.ok(await skill('charge').isDisabled());
    assert.ok(await potion().isDisabled());
    await tap('end-turn');
    const hurt = await screen('combat');
    assert.equal(hurt.combat.round, 3);
    assert.ok(!hurt.combat.stunned.player);
    await potion().tap();
    await skill('slash').tap();
    const healed = await read();
    assert.ok(healed.player.hp > hurt.player.hp);
    assert.equal(healed.combat.usedItems.player, 1);
    assert.equal(healed.combat.usedActive.player, 1);
    assert.ok(await potion().isDisabled());
    assert.ok(await skill('charge').isDisabled());
    await resume();
    await tap('end-turn');
    await skill('charge').tap();
    assert.equal((await read()).combat.stunTurns.enemy, 1);
    const health = (await read()).player.hp;
    await tap('end-turn');
    assert.equal((await read()).player.hp, health);
    for (let i = 0; i < 12 && (await read()).combat.phase === 'fighting'; i++) {
      if (await skill('slash').isEnabled()) await skill('slash').tap();
      else if (await skill('charge').isEnabled()) await skill('charge').tap();
      else await tap('end-turn');
    }
    assert.equal((await read()).combat.phase, 'victory');
    await tap('continue-combat');
    const result = await screen('training');
    assert.equal(result.player.hp, start.combat.enemyMaxHp);
    assert.equal(result.player.gold, start.player.gold);
    assert.equal(result.player.xp, start.player.xp + 5);
    assert.equal(result.combat, null);
    await tap('leave-subscreen');
  };

  try {
    await load();
    await tap('new-game');
    const initial = await screen('town');
    assert.equal(initial.version, 4);
    assert.deepEqual(initial.player.skills.active, ['slash', null]);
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
        assert.ok(await potion().isDisabled());
        await skill('slash').tap();
        const first = (await read()).combat;
        assert.equal(first.round, 1);
        assert.equal(first.cooldowns.player.slash, 3);
        assert.ok(await skill('slash').isDisabled());
        if (node === 0) {
          await tap('open-skills', '', page.locator('.pocket-nav'));
          assert.equal(await modal.locator('[data-action="skill-unequip"], [data-action="learn-skill"]').count(), 0);
          await close();
          await tap('open-save');
          assert.equal(await modal.locator('[data-action="save-slot"], [data-action="load-slot"]').count(), 0);
          await close();
          await resume();
        }
        for (let next = 3; next <= 9; next += 2) {
          await tap('end-turn');
          assert.ok(await skill('slash').isDisabled());
          await tap('end-turn');
          assert.equal((await read()).combat.round, next);
          await skill('slash').tap();
        }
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
    await practice();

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
    for (let i = 0; i < 3; i++) await tap('end-turn');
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
