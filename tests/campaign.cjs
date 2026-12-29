'use strict';

// node tests/campaign.cjs                         只验证规则引擎
// node tests/campaign.cjs http://127.0.0.1:18431/ [chromium|webkit|firefox]
// 传入网址后，用相同的骰子在独立浏览器中从新局点到终局，每次交任务都比对进度。
const assert = require('node:assert/strict');
const engine = require('../js/engine.js');
const { SKILLS, TRAINING, MAX_SKILL_LEVEL } = require('../js/data.js');

// 使用战役中正常获得的金币、技能点和星级，在独立的存档副本上检查分支。
function checkPractice(state) {
  const copy = structuredClone(state);
  assert.ok(engine.startTrainingBattle(copy).ok);
  const early = structuredClone(copy);
  assert.ok(engine.endTurn(early).ok);
  assert.ok(engine.yieldTraining(early).ok);
  assert.equal(early.screen, 'training');
  assert.equal(early.combat, null);
  assert.deepEqual(early.player, { ...copy.player, hp: engine.maxHp(copy.player) });
  assert.ok(!engine.yieldTraining(early).ok);
  for (let i = 0; i < 40 && copy.combat.phase === 'fighting'; i++) assert.ok(engine.endTurn(copy).ok);
  assert.equal(copy.combat.phase, 'defeat');
  assert.ok(engine.continueCombat(copy).ok);
  assert.equal(copy.screen, 'training');
  assert.equal(copy.player.hp, engine.maxHp(copy.player));
  assert.equal(copy.player.gold, state.player.gold - TRAINING.practiceCost);
  assert.equal(copy.death, null);
  for (let i = 0; i < copy.player.skills.active.length; i++) {
    assert.ok(engine.setSkillSlot(copy, 'active', i, null).ok);
  }
  assert.ok(!engine.getSkillView(copy).canPractice);
  assert.ok(!engine.startTrainingBattle(copy).ok);
  assert.equal(copy.player.gold, state.player.gold - TRAINING.practiceCost);
}

function checkSkillTree(finalState) {
  const training = structuredClone(finalState);
  assert.ok(engine.openTraining(training).ok);
  assert.ok(engine.resetSkills(training).ok);
  const skills = engine.getSkillView(training).columns.flatMap(col => col.skills);
  assert.equal(skills.length, 15);
  for (const { id, type, level } of skills) {
    const copy = structuredClone(training);
    for (let i = level; i < MAX_SKILL_LEVEL; i++) assert.ok(engine.learnSkill(copy, id).ok, id);
    assert.equal(copy.player.skills.levels[id], MAX_SKILL_LEVEL);
    assert.ok(copy.player.skills[type].includes(id));
    assert.ok(!engine.learnSkill(copy, id).ok);
    assert.equal(copy.player.unspentSkill, training.player.unspentSkill - MAX_SKILL_LEVEL + level);
    assert.ok(engine.startTrainingBattle(copy).ok);
    assert.equal(engine.useActiveSkill(copy, id).ok, type === 'active', id);
    assert.equal(copy.combat.usedActive.player, type === 'active' ? 1 : 0);
  }
}

function planCampaign() {
  engine.setRng(() => 0.99);
  const state = engine.newGame();
  const { player, world } = state;
  const steps = [];
  const usedSkills = new Set();
  let checkedAgility = false;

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

  function learn(skills, reset = false) {
    act('openTraining');
    if (reset) {
      const gold = player.gold;
      checkPractice(state);
      act('resetSkills');
      act('resetAttributes');
      assert.equal(player.gold, gold - TRAINING.skillResetCost - TRAINING.attrResetCost);
      assert.deepEqual(player.skills.levels, { slash: 1 });
      assert.deepEqual(player.attrs.str, player.baseAttrs.str);
      assert.equal(player.unspentSkill, player.level - 1);
      assert.equal(player.unspentAttr, 3 * (player.level - 1));
    }
    for (const [id, target] of Object.entries(skills)) {
      for (let i = player.skills.levels[id] || 0; i < target; i++) act('learnSkill', id);
      assert.equal(player.skills.levels[id], target);
      assert.ok(player.skills[SKILLS[id].type].includes(id));
    }
    act('leaveTownSubscreen');
  }

  function fight(quest) {
    const c = state.combat;
    assert.notEqual(c.phase, 'defeat', quest.id + ' ' + c.enemyName);
    if (c.phase === 'victory') return act('continueCombat');
    // 优先用新学的连击和重击，在冷却或眩晕期间正常交回行动权。
    const ready = ['quick_slash', 'deadly_strike', 'slash', 'charge'].find(id =>
      player.skills.active.includes(id) && (c.cooldowns.player[id] || 0) <= c.round);
    if (c.stunned.player || c.usedActive.player || !ready) return act('endTurn');
    act('useActiveSkill', ready);
    assert.equal(c.usedActive.player, 1);
    assert.equal(c.lastAction.skillId, ready);
    if (!checkedAgility && world.star === 3 && c.tempAgi.player) {
      const hit = c.lastAction.strikes.find(strike => strike.hit);
      assert.equal(hit.hitAtk.passive, SKILLS.sword_saint.values[0]);
      assert.equal(hit.critAtk.extra, hit.hitAtk.extra + SKILLS.veteran.values[0]);
      steps.at(-1).tempAgi = c.tempAgi.player;
      checkedAgility = true;
    }
    usedSkills.add(ready);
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
    assert.equal(player.skills.active.length, stage + 1);
    assert.equal(player.skills.passive.length, stage);
    if (stage === 2) learn({ quick_slash: 5, veteran: 1 });
    if (stage === 3) learn({ deadly_strike: 5, sword_saint: 1 });
    for (const quest of engine.GUILD_QUESTS[stage]) {
      if (quest.id === 's1_hunt') learn({ charge: 1, slash: 4 });
      // 试炼前用正常获得的金币洗点，再按返还的点数重配。
      if (quest.id === 's1_trial') learn({ slash: 5, charge: 3, tough: 1 }, true);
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
          case 'combat': fight(quest); break;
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
  assert.deepEqual(usedSkills, new Set(['slash', 'charge', 'quick_slash', 'deadly_strike']));
  assert.ok(checkedAgility);
  assert.equal(state.screen, 'town');
  checkSkillTree(state);
  console.log('PASS 引擎，三座地下城、12 项委托、15 项技能，Lv.' + player.level + '，共 ' + steps.length + ' 步');
  return steps;
}

const controls = {
  openTraining: ['open-training'], learnSkill: ['learn-skill', 'skill'],
  resetSkills: ['train-reset-skills'], resetAttributes: ['train-reset-attrs'],
  openInn: ['open-inn'], restAtInn: ['inn-rest'], leaveTownSubscreen: ['leave-subscreen'],
  openGuild: ['open-guild'], acceptQuest: ['accept-quest', 'quest'], submitQuest: ['submit-quest', 'quest'],
  openShop: ['open-shop'], buyItem: ['buy', 'item'], equipItem: ['equip', 'item'], usePotion: ['use-potion', 'item'],
  allocateAttribute: ['alloc', 'attr'], rankUp: ['rankup', 'attr'], enterDungeon: ['enter-dungeon', 'stage'],
  startNextEvent: ['explore-next'], chooseOption: ['choose-option', 'option'], continueResult: ['continue-result'],
  useActiveSkill: ['use-skill', 'skill'], endTurn: ['end-turn'], continueCombat: ['continue-combat'],
  leaveCamp: ['leave-camp'], returnToTown: ['return-town']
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
    let dialog = '';
    for (const { method, arg, expected, tempAgi } of steps) {
      const manage = ['allocateAttribute', 'rankUp', 'equipItem', 'usePotion'].includes(method);
      const next = manage ? 'character' : method === 'learnSkill' ? 'skills' : '';
      if (dialog !== next) {
        if (dialog) await tap('close-modal', '#modal-root ');
        if (next) await tap('open-' + next, manage ? '.pocket-nav ' : '#story-panel ');
        dialog = next;
      }
      if (next === 'skills') {
        const { column, star } = SKILLS[arg];
        const group = page.locator('[data-skill-group="' + column + '"]');
        const tier = page.locator('[data-skill-star="' + star + '"]');
        if (await group.getAttribute('aria-pressed') !== 'true') await group.tap();
        if (await tier.getAttribute('aria-pressed') !== 'true') await tier.tap();
      }
      if (method === 'enterDungeon') await tap('open-dungeon');
      const [action, key] = controls[method];
      await tap(action, dialog ? '#modal-root ' : '', key ? '[data-' + key + '="' + arg + '"]' : '');
      if (method === 'resetSkills' || method === 'resetAttributes') await tap('confirm-reset', '#modal-root ');
      if (tempAgi) {
        const label = '临时敏捷 +' + tempAgi;
        assert.ok(await page.locator('.duel-card').getByText(label, { exact: true }).isVisible());
        await tap('open-character', '.pocket-nav ');
        assert.equal(await page.locator('#modal-root .temp-bonus').textContent(), label);
        await tap('close-modal', '#modal-root ');
      }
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
