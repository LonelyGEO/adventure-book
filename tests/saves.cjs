'use strict';

// 不使用玩家的本机档。覆盖第三版战斗、旧镇口文件与新技能槽。
const assert = require('node:assert/strict');
const D = require('../js/data.js');
const E = require('../js/engine.js');
global.window = { AdventureEngine: E, AdventureData: D };
require('../js/transfer.js');
const transfer = window.AdventureTransfer;
E.setRng(() => 0.9);

function oldTown() {
  const s = E.newGame();
  s.version = 3;
  s.world.star = 2;
  s.player.gold = 530;
  E.addXp(s, E.xpNeedForLevel(s.player.level));
  for (let i = 0; i < 2; i++) assert.ok(E.allocateAttribute(s, 'str').ok);
  assert.ok(E.rankUp(s, 'str').ok);
  delete s.player.baseAttrs;
  delete s.player.skills;
  return s;
}

const old = oldTown();
const upgraded = transfer.decode(JSON.stringify({ format: 'adventure-book/town-1', state: old }));
assert.equal(upgraded.version, 4);
assert.deepEqual(upgraded.player.attrs, old.player.attrs);
assert.equal(upgraded.player.unspentSkill, old.player.unspentSkill);
assert.deepEqual(upgraded.player.skills.active, ['slash', null, null]);
assert.deepEqual(upgraded.player.skills.passive, [null, null]);
assert.deepEqual(upgraded, E.normalizeState(structuredClone(old)));
assert.ok(E.openTraining(upgraded).ok);
assert.equal(E.resetAttributes(upgraded).refunded, 2);
assert.equal(upgraded.player.unspentAttr, 3);
assert.deepEqual(upgraded.player.attrs.str, D.CLASSES.warrior.starting.attrs.str);
assert.equal(E.resetAttributes(upgraded).ok, false);

for (const phase of ['fighting', 'victory', 'defeat']) {
  const s = oldTown();
  s.screen = 'combat';
  if (phase === 'defeat') s.player.hp = 0;
  const rewards = phase === 'victory' ? { lines: ['已经发放的奖励'] } : null;
  s.combat = {
    enemyId: 's1_scout', enemyName: D.ENEMIES.s1_scout.name, enemyStage: 1,
    enemyHp: phase === 'victory' ? 0 : 23, enemyMaxHp: 36, phase, round: 2,
    lastRound: null, after: { kind: 'dev', returnScreen: 'town' }, rewards
  };
  const before = structuredClone(s);
  const updated = E.normalizeState(s);
  assert.equal(updated.combat.phase, phase);
  assert.equal(updated.combat.round, phase === 'fighting' ? 3 : 2);
  assert.equal(updated.combat.enemyHp, before.combat.enemyHp);
  assert.equal(updated.player.hp, before.player.hp);
  assert.deepEqual(updated.history, before.history);
  assert.deepEqual(updated.combat.rewards, rewards);
  const again = E.normalizeState(structuredClone(updated));
  assert.deepEqual(again, updated);
  assert.ok(!E.yieldTraining(updated).ok);
  if (phase === 'fighting') {
    assert.ok(E.canFleeCombat(updated));
    assert.ok(E.useActiveSkill(updated, 'slash').ok);
    const resumed = E.normalizeState(structuredClone(updated));
    assert.deepEqual(resumed, updated);
    assert.ok(!E.useActiveSkill(resumed, 'slash').ok);
    assert.ok(E.endTurn(resumed).ok);
  } else {
    assert.ok(E.continueCombat(updated).ok);
    assert.equal(updated.screen, phase === 'defeat' ? 'dead' : 'town');
    assert.equal(updated.player.gold, before.player.gold);
    assert.equal(updated.player.xp, before.player.xp);
  }
}

const rich = E.newGame();
rich.world.star = 3;
rich.player.unspentSkill = 10;
rich.player.gold = 500;
E.addItem(rich, 'leather_armor', 1);
assert.ok(E.equipItem(rich, 'leather_armor').ok);
const before = E.maxHp(rich.player);
assert.ok(E.openTraining(rich).ok);
for (const id of ['charge', 'slash', 'veteran', 'weapon_master', 'sword_saint']) {
  assert.ok(E.learnSkill(rich, id).ok);
}
rich.player.hp = E.maxHp(rich.player);
assert.ok(rich.player.hp > before);
assert.ok(E.leaveTownSubscreen(rich).ok);
const file = transfer.encode(rich);
assert.deepEqual(transfer.decode(file), rich);
for (const change of [
  p => { p.skills.levels.slash = 6; },
  p => { p.skills.levels.unknown = 1; },
  p => { p.skills.active[1] = 'slash'; },
  p => { p.skills.passive[0] = 'charge'; },
  p => { p.skills.active[2] = 'immovable'; },
  p => { p.skills.passive.pop(); },
  p => { p.baseAttrs.end.tier = 0; }
]) {
  const invalid = JSON.parse(file);
  change(invalid.state.player);
  assert.throws(() => transfer.decode(JSON.stringify(invalid)));
}
assert.ok(E.setSkillSlot(rich, 'passive', 1, null).ok);
assert.equal(rich.player.hp, before);
assert.deepEqual(transfer.decode(transfer.encode(rich)), rich);
console.log('PASS 旧档与战斗迁移、洗点、技能槽、装备加成与无效文件校验');
