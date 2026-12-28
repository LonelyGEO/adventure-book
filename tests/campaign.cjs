'use strict';

// node tests/campaign.cjs                         只验证规则引擎
// node tests/campaign.cjs http://127.0.0.1:18431/ [chromium|webkit|firefox]
// 传入网址后，用相同的骰子在独立浏览器中从新局点到终局，每次交任务都比对进度。
const assert = require('node:assert/strict');
const engine = require('../js/engine.js');

function planCampaign() {
  engine.setRng(() => 0.99);
  const state = engine.newGame();
  const { player, world } = state;
  const steps = [];

  function act(method, arg) {
    const result = engine[method](state, arg);
    assert.ok(result.ok, [method, arg, result.message].join(' '));
    const step = { method, arg };
    if (method === 'submitQuest') step.expected = structuredClone({ player, world });
    steps.push(step);
  }

  function train() {
    for (let tier = 2; tier <= 9; tier++) {
      for (const key of ['str', 'agi', 'end']) {
        const attr = player.attrs[key];
        if (attr.tier >= tier || (key === 'agi' && tier > 6)) continue;
        while (attr.points < 5 && player.unspentAttr > 0) act('allocateAttribute', key);
        if (attr.points >= 5) act('rankUp', key);
      }
    }
  }

  function rest() {
    act('openInn');
    act('restAtInn', 1);
    act('leaveTownSubscreen');
  }

  function prepareLuck() {
    // 赤牙兽寨采集要超过 25。10 点幸运和最高骰合计 20，装备还需提供 6 点。
    act('openShop');
    const id = engine.getShopStock(state).find(item => engine.ITEMS[item].bonuses?.luck);
    assert.ok(id, '商店应备有幸运装备');
    const count = Math.ceil(6 / engine.ITEMS[id].bonuses.luck);
    for (let i = 0; i < count; i++) act('buyItem', id);
    act('leaveTownSubscreen');
    for (let i = 0; i < count; i++) act('equipItem', id);
  }

  for (const stage of [1, 2, 3]) {
    assert.equal(world.star, stage);
    for (const quest of engine.GUILD_QUESTS[stage]) {
      if (stage === 3 && quest.type === 'gather') prepareLuck();
      train();
      if (quest.type === 'trial') rest();
      act('openGuild');
      act('acceptQuest', quest.id);
      act('leaveTownSubscreen');

      const current = world.guild.active[quest.id];
      const start = steps.length;
      while (!current.done || state.screen !== 'town') {
        assert.ok(steps.length - start < 500, '任务无法推进 ' + quest.id);
        switch (state.screen) {
          case 'town':
            if (player.hp < engine.maxHp(player) * 0.9) rest();
            act('enterDungeon', stage);
            break;
          case 'explore':
            // 固定骰子下前两处都是战斗，讨伐任务可往返累计。
            if (current.done || (quest.type === 'hunt' && world.floorStep >= 2)) {
              act('returnToTown');
              break;
            }
            if (player.hp < engine.maxHp(player) * 0.8 && engine.itemCount(state, 'healing_potion') > 4) {
              act('usePotion', 'healing_potion');
            }
            act('startNextEvent');
            break;
          case 'event': act('chooseOption', engine.EVENTS[state.activeEvent.id].options[0].id); break;
          case 'result': act('continueResult'); break;
          case 'camp': act('leaveCamp'); break;
          case 'combat':
            assert.notEqual(state.combat.phase, 'defeat', quest.id);
            act(state.combat.phase === 'fighting' ? 'attack' : 'continueCombat');
            break;
          default: assert.fail(quest.id + ' 出现意外场景 ' + state.screen);
        }
      }
      act('openGuild');
      act('submitQuest', quest.id);
      assert.ok(world.guild.completed[quest.id]);
      act('leaveTownSubscreen');
    }
    assert.ok(world.guild.bossOpen[stage]);
  }
  assert.equal(Object.keys(world.guild.completed).length, 12);
  assert.equal(state.screen, 'town');
  console.log('PASS 引擎，三座地下城、12 项委托，Lv.' + player.level + '，共 ' + steps.length + ' 步');
  return steps;
}

const controls = {
  openInn: ['open-inn'], restAtInn: ['inn-rest'], leaveTownSubscreen: ['leave-subscreen'],
  openGuild: ['open-guild'], acceptQuest: ['accept-quest', 'quest'], submitQuest: ['submit-quest', 'quest'],
  openShop: ['open-shop'], buyItem: ['buy', 'item'], equipItem: ['equip', 'item'], usePotion: ['use-potion', 'item'],
  allocateAttribute: ['alloc', 'attr'], rankUp: ['rankup', 'attr'], enterDungeon: ['enter-dungeon', 'stage'],
  startNextEvent: ['explore-next'], chooseOption: ['choose-option', 'option'], continueResult: ['continue-result'],
  attack: ['attack'], continueCombat: ['continue-combat'], leaveCamp: ['leave-camp'], returnToTown: ['return-town']
};

async function replay(steps, url, browserName = 'chromium') {
  assert.ok(['chromium', 'webkit', 'firefox'].includes(browserName));
  const browser = await require('playwright')[browserName].launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: browserName !== 'firefox',
      locale: 'zh-CN', reducedMotion: 'reduce'
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(12000);
    const tap = (action, prefix = '', filter = '') =>
      page.locator(prefix + '[data-action="' + action + '"]' + filter + ':visible').first().tap();
    await page.goto(url);
    await page.evaluate(() => window.AdventureEngine.setRng(() => 0.99));
    await tap('new-game');
    let inCharacter = false;
    for (const { method, arg, expected } of steps) {
      const manage = ['allocateAttribute', 'rankUp', 'equipItem', 'usePotion'].includes(method);
      if (manage && !inCharacter) await tap('open-character', '.pocket-nav ');
      if (!manage && inCharacter) await tap('close-modal', '#modal-root ');
      inCharacter = manage;
      if (method === 'enterDungeon') await tap('open-dungeon');
      const [action, key] = controls[method];
      await tap(action, manage ? '#modal-root ' : '', key ? '[data-' + key + '="' + arg + '"]' : '');
      if (expected) {
        const actual = await page.evaluate(() => {
          const { player, world } = JSON.parse(localStorage.getItem('adventure-book.v02.auto')).state;
          return { player, world };
        });
        assert.deepEqual(actual, expected);
        console.log('PASS', browserName, arg);
      }
    }
    assert.equal(await page.locator('#story-panel').getAttribute('data-screen'), 'town');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

const steps = planCampaign();
if (process.argv[2]) {
  replay(steps, process.argv[2], process.argv[3]).catch(error => { console.error(error); process.exitCode = 1; });
}
