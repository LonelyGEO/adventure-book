/*
 * 冒险之书 · 第四版规则引擎
 * 纯逻辑，不依赖 DOM / 存储。浏览器和 Node 测试共用。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./data.js'));
  } else {
    root.AdventureEngine = factory(root.AdventureData);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (DATA) {
  'use strict';

  const {
    ATTRIBUTES, MOOD_BANDS, ZONES, EQUIP_SLOTS, GEAR_SLOT_LABELS, STAR_LABELS, CLASSES, ITEMS,
    GEAR_CATALOG, GEAR_BY_BONUS, ENEMIES, EVENTS, DUNGEONS, GUILD_QUESTS,
    POTION_TIERS, XP_TABLE, CHECK_CHARMS, CONSTANTS,
    SKILLS, SKILL_COLUMNS, MAX_SKILL_LEVEL, TRAINING
  } = DATA;

  const ATTR_BY_KEY = {};
  ATTRIBUTES.forEach(function (a) { ATTR_BY_KEY[a.key] = a; });

  const VERSION = 4;
  const MAX_ACTIVE_PER_TURN = 1;
  const SCREENS = ['town', 'guild', 'smith', 'inn', 'shop', 'training', 'explore', 'camp', 'event', 'result', 'combat', 'dead', 'victory'];
  const MANAGE_SCREENS = ['town', 'explore', 'camp'];
  const SKILL_EDIT_SCREENS = ['town', 'guild', 'smith', 'inn', 'shop', 'training', 'camp'];
  const BAND_DEFS = [
    { key: 'catastrophic', label: '大失败' },
    { key: 'failure', label: '失败' },
    { key: 'success', label: '成功' },
    { key: 'great', label: '大成功' }
  ];

  let rng = Math.random;
  function setRng(fn) { rng = typeof fn === 'function' ? fn : Math.random; }
  function rand01() {
    let v;
    try { v = Number(rng()); } catch (err) { v = 0.5; }
    if (!Number.isFinite(v)) v = 0.5;
    if (v < 0) v = 0;
    if (v >= 1) v = 0.999999999;
    return v;
  }
  function rollD10() { return Math.min(10, Math.max(1, Math.floor(rand01() * 10) + 1)); }
  function rollRange(min, max) { return min + Math.floor(rand01() * (max - min + 1)); }
  function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
  function floorNum(value) { return Math.floor(value + 1e-9); }
  function signed(value) { return value > 0 ? '+' + value : String(value); }
  function sum(values) { return values.reduce(function (a, b) { return a + b; }, 0); }

  function getMoodBand(value) {
    const v = clamp(Math.round(Number(value) || 0), 0, 100);
    for (let i = 0; i < MOOD_BANDS.length; i++) {
      if (v >= MOOD_BANDS[i].min && v <= MOOD_BANDS[i].max) return MOOD_BANDS[i];
    }
    return MOOD_BANDS[2];
  }
  function moodLabel(value) { return getMoodBand(value).label; }

  function getCorrections(actor) {
    if (actor && actor.corrections) return actor.corrections;
    if (actor && actor.classId && CLASSES[actor.classId]) return CLASSES[actor.classId].corrections;
    return {};
  }
  function correctionFor(actor, attrKey) {
    if (arguments.length > 2 && arguments[2] && arguments[2][attrKey]) return 1;
    const corrections = getCorrections(actor);
    const c = corrections[attrKey];
    return Number.isFinite(c) ? c : 1;
  }
  function hpFactorFor(actor) {
    if (actor && Number.isFinite(actor.hpFactor)) return actor.hpFactor;
    if (actor && actor.classId && CLASSES[actor.classId]) return CLASSES[actor.classId].hpFactor;
    return 1;
  }

  function normalizeStar(star) {
    const n = Math.trunc(Number(star) || 1);
    return Math.min(3, Math.max(1, n));
  }
  function activeSlotCapacity(star) { return 1 + normalizeStar(star); }
  function passiveSlotCapacity(star) { return normalizeStar(star); }
  function padSkillSlots(list, cap) {
    const arr = Array.isArray(list) ? list.slice(0, cap) : [];
    while (arr.length < cap) arr.push(null);
    return arr;
  }
  function cloneAttrs(attrs) {
    const copy = {};
    Object.keys(attrs || {}).forEach(function (key) {
      copy[key] = { tier: Number(attrs[key].tier) || 0, points: Number(attrs[key].points) || 0 };
    });
    return copy;
  }
  function defaultSkills(star) {
    return {
      levels: { slash: 1 },
      active: padSkillSlots(['slash'], activeSlotCapacity(star)),
      passive: padSkillSlots([], passiveSlotCapacity(star))
    };
  }
  function ensureBaseAttrs(player) {
    if (!player) return;
    const keys = ['str', 'int', 'agi', 'end', 'cha', 'luck'];
    const valid = player.baseAttrs && keys.every(function (k) {
      return player.baseAttrs[k] &&
        Number.isFinite(Number(player.baseAttrs[k].tier)) &&
        Number.isFinite(Number(player.baseAttrs[k].points));
    });
    if (!valid) {
      // 老存档没有洗点基准。四项能升级的属性来自职业，保留本局的魅力和幸运。
      player.baseAttrs = Object.assign(cloneAttrs(player.attrs), cloneAttrs(CLASSES.warrior.starting.attrs));
    }
  }
  function cleanSkillSlots(player, slots, type, cap) {
    const seen = {};
    return padSkillSlots(slots, cap).map(function (id) {
      if (!id) return null;
      const def = SKILLS[id];
      if (!def || def.type !== type || seen[id]) return null;
      const lvl = Math.max(0, Math.trunc(Number(player.skills.levels[id]) || 0));
      if (lvl < 1) return null;
      seen[id] = true;
      return id;
    });
  }
  function ensureSkills(player, star) {
    if (!player) return;
    if (!player.skills || typeof player.skills !== 'object') player.skills = defaultSkills(star);
    if (!player.skills.levels || typeof player.skills.levels !== 'object') player.skills.levels = {};
    if (!(Number(player.skills.levels.slash) >= 1)) player.skills.levels.slash = 1;
    Object.keys(player.skills.levels).forEach(function (id) {
      const lvl = Math.trunc(Number(player.skills.levels[id]));
      if (!SKILLS[id] || lvl < 1) delete player.skills.levels[id];
      else player.skills.levels[id] = Math.min(MAX_SKILL_LEVEL, lvl);
    });
    player.skills.active = cleanSkillSlots(player, player.skills.active, 'active', activeSlotCapacity(star));
    player.skills.passive = cleanSkillSlots(player, player.skills.passive, 'passive', passiveSlotCapacity(star));
    return player.skills;
  }
  function skillLevel(actor, skillId) {
    if (!actor || !actor.skills || !actor.skills.levels) return 0;
    const lvl = Math.trunc(Number(actor.skills.levels[skillId]) || 0);
    return lvl > 0 ? lvl : 0;
  }
  function slotHasSkill(actor, type, skillId) {
    if (!actor || !actor.skills || !Array.isArray(actor.skills[type])) return false;
    return actor.skills[type].indexOf(skillId) >= 0;
  }
  function passiveValue(actor, skillId) {
    if (!slotHasSkill(actor, 'passive', skillId)) return 0;
    const def = SKILLS[skillId];
    const lvl = skillLevel(actor, skillId);
    if (!def || !def.values || lvl < 1) return 0;
    return def.values[Math.min(lvl, def.values.length) - 1] || 0;
  }
  function passiveAttrBonus(actor, attrKey) {
    if (attrKey === 'agi') return passiveValue(actor, 'sword_saint');
    return 0;
  }
  function critMultiplierFor(actor) {
    return slotHasSkill(actor, 'passive', 'sword_saint') ? (SKILLS.sword_saint.critMultiplier || 3) : 2;
  }

  function equipmentBonus(actor, attrKey) {
    if (!actor || !actor.equipment) return 0;
    let bonus = 0;
    const masterValue = passiveValue(actor, 'weapon_master');
    Object.keys(actor.equipment).forEach(function (slot) {
      const id = actor.equipment[slot];
      const item = id ? ITEMS[id] : null;
      if (item && item.bonuses && Number.isFinite(item.bonuses[attrKey]) && item.bonuses[attrKey] > 0) {
        bonus += item.bonuses[attrKey] + masterValue;
      }
    });
    return bonus;
  }

  function maxHp(player) {
    const end = player.attrs.end;
    const base = (end.tier * 10 + end.points + equipmentBonus(player, 'end')) * 3;
    return floorNum(base * hpFactorFor(player));
  }

  function getAttrInfo(player, key) {
    const spec = player.attrs[key];
    const gear = equipmentBonus(player, key);
    const passive = passiveAttrBonus(player, key);
    return {
      key: key,
      name: ATTR_BY_KEY[key] ? ATTR_BY_KEY[key].name : key,
      glyph: ATTR_BY_KEY[key] ? ATTR_BY_KEY[key].glyph : '?',
      hint: ATTR_BY_KEY[key] ? ATTR_BY_KEY[key].hint : '',
      tier: spec.tier,
      points: spec.points,
      gear: gear,
      passive: passive,
      effectivePoints: spec.points + gear + passive,
      dice: spec.tier + 'd10'
    };
  }
  function getAttributesView(player) {
    return ATTRIBUTES.map(function (a) { return getAttrInfo(player, a.key); });
  }
  function xpNeedForLevel(level) {
    if (level >= XP_TABLE.length) return null;
    const before = level > 1 ? XP_TABLE[level - 1] : 0;
    return XP_TABLE[level] - before;
  }
  function getXpInfo(state) {
    const p = state.player;
    const next = xpNeedForLevel(p.level);
    return { level: p.level, xp: p.xp, next: next, maxed: next === null, cap: CONSTANTS.MAX_LEVEL };
  }

  function rollAttribute(actor, attrKey, options) {
    const opts = options || {};
    const spec = actor.attrs[attrKey];
    const tier = spec.tier;
    const dice = [];
    for (let i = 0; i < tier; i++) dice.push(rollD10());
    const diceSum = sum(dice);
    const points = spec.points;
    const equip = equipmentBonus(actor, attrKey);
    const passive = passiveAttrBonus(actor, attrKey);
    const extra = Number(opts.extraPoints) || 0;
    const base = diceSum + points + equip + passive + extra;
    const correction = opts.combat ? correctionFor(actor, attrKey, opts.disabledCorrections) : 1;
    return {
      attrKey: attrKey,
      attrName: ATTR_BY_KEY[attrKey] ? ATTR_BY_KEY[attrKey].name : attrKey,
      tier: tier,
      dice: dice,
      diceSum: diceSum,
      points: points,
      equip: equip,
      passive: passive,
      extra: extra,
      base: base,
      correction: correction,
      total: floorNum(base * correction),
      combat: !!opts.combat
    };
  }

  function bandFromTotal(total, thresholds) {
    const t = thresholds || [0, 0, 0];
    if (total <= t[0]) return 'catastrophic';
    if (total <= t[1]) return 'failure';
    if (total <= t[2]) return 'success';
    return 'great';
  }
  function bandLabel(key) {
    const found = BAND_DEFS.filter(function (b) { return b.key === key; })[0];
    return found ? found.label : '—';
  }
  function describeBands(thresholds) {
    const t = thresholds;
    return [
      { key: 'catastrophic', label: '大失败', range: '≤' + t[0] },
      { key: 'failure', label: '失败', range: (t[0] + 1) + '–' + t[1] },
      { key: 'success', label: '成功', range: (t[1] + 1) + '–' + t[2] },
      { key: 'great', label: '大成功', range: '≥' + (t[2] + 1) }
    ];
  }

  function addHistory(state, text, tone) {
    if (!state.history) state.history = [];
    state.history.unshift({ text: text, tone: tone || 'neutral', at: state.turn || 0 });
    if (state.history.length > 50) state.history.length = 50;
  }

  function itemCount(state, itemId) {
    let count = 0;
    (state.player.inventory || []).forEach(function (e) {
      if (e.id === itemId) count += e.qty || 0;
    });
    return count;
  }
  function addItem(state, itemId, qty) {
    const amount = qty || 1;
    const inv = state.player.inventory;
    for (let i = 0; i < inv.length; i++) {
      if (inv[i].id === itemId) { inv[i].qty += amount; return; }
    }
    inv.push({ id: itemId, qty: amount });
  }
  function removeItem(state, itemId, qty) {
    const amount = qty || 1;
    const inv = state.player.inventory;
    for (let i = 0; i < inv.length; i++) {
      if (inv[i].id === itemId) {
        if ((inv[i].qty || 0) < amount) return false;
        inv[i].qty -= amount;
        if (inv[i].qty <= 0) inv.splice(i, 1);
        return true;
      }
    }
    return false;
  }
  function hasItem(state, itemId) {
    return state.player.inventory.some(function (e) { return e.id === itemId && e.qty > 0; });
  }
  function ownsItem(player, itemId) {
    if (!player) return false;
    if (player.equipment) {
      const slots = Object.keys(player.equipment);
      for (let i = 0; i < slots.length; i++) {
        if (player.equipment[slots[i]] === itemId) return true;
      }
    }
    return (player.inventory || []).some(function (e) { return e.id === itemId && e.qty > 0; });
  }

  function changeMood(state, delta) {
    const old = state.player.mood;
    state.player.mood = clamp(old + delta, 0, 100);
    return state.player.mood - old;
  }
  function changeCharm(state, delta) {
    const stat = state.player.attrs.cha;
    const old = stat.points;
    stat.points = clamp(old + delta, 1, 10);
    return stat.points - old;
  }
  function changeLuck(state, delta) {
    const stat = state.player.attrs.luck;
    const old = stat.points;
    stat.points = clamp(old + delta, 1, 10);
    return stat.points - old;
  }
  function changeZone(state, newZone) {
    const oldZone = state.world.zone;
    if (oldZone === newZone) return null;
    const die = rollD10();
    const rawDelta = die <= 3 ? -1 : (die <= 7 ? 0 : 1);
    const oldLuck = state.player.attrs.luck.points;
    const appliedDelta = changeLuck(state, rawDelta);
    state.world.zone = newZone;
    const panel = {
      kind: 'zone',
      title: '进入' + (ZONES[newZone] ? ZONES[newZone].label : newZone),
      die: die,
      rawDelta: rawDelta,
      appliedDelta: appliedDelta,
      oldLuck: oldLuck,
      newLuck: state.player.attrs.luck.points,
      fromZone: oldZone,
      toZone: newZone
    };
    state.rollPanel = panel;
    addHistory(state, '进入' + (ZONES[newZone] ? ZONES[newZone].label : newZone) + '：幸运 ' + oldLuck + ' → ' + state.player.attrs.luck.points + '（1d10=' + die + '，' + signed(appliedDelta) + '）', 'system');
    return panel;
  }

  function addXp(state, amount) {
    const p = state.player;
    const levelUps = [];
    if (p.level >= XP_TABLE.length) {
      p.xp = 0;
      return levelUps;
    }
    if (p.xp < 0) p.xp = 0;
    p.xp += Math.max(0, Number(amount) || 0);
    const need = xpNeedForLevel(p.level);
    if (need !== null && p.xp >= need) {
      p.level += 1;
      p.xp = 0;
      p.unspentAttr += 3;
      p.unspentSkill += 1;
      levelUps.push(p.level);
    }
    if (p.level >= XP_TABLE.length) p.xp = 0;
    return levelUps;
  }

  function applyEffects(state, effects, eventTitle) {
    const lines = [];
    let dead = false;
    const p = state.player;
    if (!effects) return { lines: lines, dead: dead };

    if (effects.hp) {
      const old = p.hp;
      const before = p.hp;
      p.hp = clamp(p.hp + effects.hp, 0, maxHp(p));
      const applied = p.hp - before;
      if (applied !== 0) lines.push('HP ' + signed(applied) + '（' + old + ' → ' + p.hp + '）');
      if (p.hp <= 0) dead = true;
    }
    if (effects.gold) {
      const old = p.gold;
      p.gold = Math.max(0, p.gold + effects.gold);
      const applied = p.gold - old;
      if (applied !== 0) lines.push('金币 ' + signed(applied) + '（' + old + ' → ' + p.gold + '）');
    }
    if (effects.items && effects.items.length) {
      effects.items.forEach(function (grant) {
        addItem(state, grant.id, grant.qty || 1);
        const item = ITEMS[grant.id];
        lines.push('获得：' + (item ? item.name : grant.id) + ' ×' + (grant.qty || 1));
      });
    }
    if (effects.xp) {
      const oldXp = p.xp;
      const levelUps = addXp(state, effects.xp);
      if (levelUps.length) {
        lines.push('经验 +' + effects.xp + '，升级到 Lv.' + p.level + '（属性点 +3，技能点 +1；经验从 0 重新积累）');
      } else {
        lines.push('经验 +' + effects.xp + '（' + oldXp + ' → ' + p.xp + '）');
      }
    }
    if (effects.mood) {
      const old = p.mood;
      const applied = changeMood(state, effects.mood);
      if (applied !== 0) lines.push('心情 ' + signed(applied) + '（' + old + ' → ' + p.mood + '，' + moodLabel(p.mood) + '）');
    }
    return { lines: lines, dead: dead };
  }

  /* ---------------- 公会任务 ---------------- */

  function getQuestById(questId) {
    const stages = Object.keys(GUILD_QUESTS);
    for (let s = 0; s < stages.length; s++) {
      const list = GUILD_QUESTS[stages[s]] || [];
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === questId) return list[i];
      }
    }
    return null;
  }
  function getStageTrial(stage) {
    const list = GUILD_QUESTS[stage] || [];
    for (let i = 0; i < list.length; i++) {
      if (list[i].type === 'trial') return list[i];
    }
    return null;
  }
  function getActiveQuestByType(state, stage, type) {
    const active = state.world.guild.active;
    const ids = Object.keys(active);
    for (let i = 0; i < ids.length; i++) {
      const q = getQuestById(ids[i]);
      if (q && q.stage === stage && q.type === type && !active[ids[i]].done) return { quest: q, entry: active[ids[i]] };
    }
    return null;
  }
  function getQuestStatus(state, quest) {
    const guild = state.world.guild;
    const entry = guild.active[quest.id];
    if (entry) {
      if (entry.done) {
        return {
          code: 'ready', label: '可提交', canAccept: false, canSubmit: true,
          reason: '任务目标已经完成，回到冒险公会提交后才会结算。',
          progress: Math.max(entry.progress || 0, quest.target || 1), target: quest.target || 1
        };
      }
      return {
        code: 'active', label: '进行中', canAccept: false, canSubmit: false, reason: '这个任务已经在进行中。',
        progress: entry.progress || 0, target: quest.target || 1
      };
    }
    const d = DUNGEONS[quest.stage];
    const requiredStar = d ? d.starRequired : quest.stage;
    if (state.world.star < requiredStar) {
      return {
        code: 'locked', label: '未解锁', canAccept: false,
        reason: '需要达到' + (STAR_LABELS[requiredStar] || ('第' + requiredStar + '星')) + '。'
      };
    }
    const busy = Object.keys(guild.active).length > 0;
    const busyStatus = {
      code: 'busy', label: '已有任务', canAccept: false,
      reason: '一次只能接一个任务，先完成并提交手上的委托。'
    };
    if (quest.type === 'trial') {
      if (guild.completed[quest.id]) {
        return { code: 'done', label: '已完成', canAccept: false, reason: '这个试炼已经完成。' };
      }
      const list = GUILD_QUESTS[quest.stage] || [];
      const missing = list.filter(function (q) {
        return q.type !== 'trial' && !guild.completed[q.id];
      });
      if (missing.length) {
        return {
          code: 'locked', label: '需完成本阶段其余任务', canAccept: false,
          reason: '先完成本阶段其他三个任务。'
        };
      }
      if (busy) return busyStatus;
      return { code: 'available', label: '可接取', canAccept: true };
    }
    if (busy) return busyStatus;
    if (guild.completed[quest.id]) {
      return { code: 'available', label: '可再次接取', canAccept: true, repeat: true };
    }
    return { code: 'available', label: '可接取', canAccept: true };
  }
  function getGuildView(state) {
    const guild = state.world.guild;
    const stages = Object.keys(DUNGEONS).map(Number).sort(function (a, b) { return a - b; }).map(function (stage) {
      const d = DUNGEONS[stage];
      const quests = (GUILD_QUESTS[stage] || []).map(function (q) {
        return Object.assign({}, q, { status: getQuestStatus(state, q) });
      });
      return {
        stage: stage,
        name: d.name,
        familyLabel: d.familyLabel,
        starRequired: d.starRequired,
        unlocked: state.world.star >= d.starRequired,
        cleared: !!guild.bossOpen[stage],
        quests: quests
      };
    });
    return {
      star: state.world.star,
      starLabel: STAR_LABELS[state.world.star] || ('第' + state.world.star + '星'),
      stages: stages
    };
  }
  function acceptQuest(state, questId) {
    if (state.screen !== 'guild') return { ok: false, message: '现在不在冒险公会。' };
    const q = getQuestById(questId);
    if (!q) return { ok: false, message: '找不到这个任务。' };
    const status = getQuestStatus(state, q);
    if (!status.canAccept) return { ok: false, message: status.reason || '现在不能接取这个任务。' };
    if (Object.keys(state.world.guild.active).length > 0) {
      return { ok: false, message: '一次只能接一个任务，先完成并提交手上的委托。' };
    }
    state.world.guild.active[q.id] = { progress: 0 };
    addHistory(state, '接取任务：' + q.title, 'system');
    return { ok: true, questId: q.id };
  }

  function appendXpReward(state, amount, lines) {
    const p = state.player;
    const oldXp = p.xp;
    const levelUps = addXp(state, amount);
    if (levelUps.length) {
      lines.push('经验 +' + amount + '，升级到 Lv.' + p.level + '（属性点 +3，技能点 +1；经验从 0 重新积累）');
    } else {
      lines.push('经验 +' + amount + '（' + oldXp + ' → ' + p.xp + '）');
    }
  }

  function grantRandomGear(state, bonus) {
    let pool = GEAR_BY_BONUS[String(bonus)] || [];
    if (!pool.length) {
      pool = GEAR_CATALOG.filter(function (id) {
        const it = ITEMS[id];
        return it && it.bonuses && Object.keys(it.bonuses).some(function (k) { return it.bonuses[k] === bonus; });
      });
    }
    if (!pool.length) return null;
    const id = pool[Math.floor(rand01() * pool.length)];
    addItem(state, id, 1);
    return id;
  }

  function completeQuest(state, quest, lines) {
    const guild = state.world.guild;
    const entry = guild.active[quest.id];
    if (!entry || entry.done) return false;
    entry.done = true;
    entry.progress = Math.max(entry.progress || 0, quest.target || 1);
    lines.push('任务完成：' + quest.title + '（回到冒险公会提交后结算）');
    addHistory(state, '任务目标完成：' + quest.title + '，等待回公会提交。', 'good');
    return true;
  }

  function submitQuest(state, questId) {
    if (state.screen !== 'guild') return { ok: false, message: '需要回到冒险公会提交任务。' };
    const quest = getQuestById(questId);
    if (!quest) return { ok: false, message: '找不到这个任务。' };
    const guild = state.world.guild;
    const entry = guild.active[quest.id];
    if (!entry) return { ok: false, message: '这个任务不在进行中。' };
    if (!entry.done) return { ok: false, message: '这个任务还没有完成。' };
    delete guild.active[quest.id];
    guild.completed[quest.id] = true;
    const lines = [];
    lines.push('提交任务：' + quest.title);
    const reward = quest.reward || {};
    if (reward.xp) appendXpReward(state, reward.xp, lines);
    if (reward.gold) {
      const old = state.player.gold;
      state.player.gold += reward.gold;
      lines.push('金币 +' + reward.gold + '（' + old + ' → ' + state.player.gold + '）');
    }
    if (reward.gearBonus) {
      const gearId = grantRandomGear(state, reward.gearBonus);
      if (gearId) {
        const item = ITEMS[gearId];
        lines.push('任务奖励：获得 ' + (item ? item.name : gearId) + '（+' + reward.gearBonus + '）');
      } else {
        lines.push('任务装备奖励生成失败。');
      }
    }
    if (quest.type === 'trial') {
      guild.bossOpen[quest.stage] = true;
      if (quest.stage < 3 && state.world.star < quest.stage + 1) {
        state.world.star = Math.min(3, quest.stage + 1);
        lines.push('试炼通过：晋升为' + (STAR_LABELS[state.world.star] || ('第' + state.world.star + '星')) + '，新的地下城已经开放。');
      } else {
        lines.push('试炼通过：' + quest.title + ' 已完成。');
      }
    }
    ensureSkills(state.player, state.world.star);
    addHistory(state, '提交任务：' + quest.title + '，奖励已结算。', 'good');
    return { ok: true, questId: quest.id, message: lines.join('；'), lines: lines };
  }

  function progressHuntQuests(state, def, lines) {
    const guild = state.world.guild;
    if (!guild || !def) return;
    const stage = state.world.stage;
    const d = DUNGEONS[stage];
    if (!d || def.stage !== stage) return;
    if (state.world.floor >= d.floors.length) return;
    if (def.rank === 'boss') return;
    Object.keys(guild.active).forEach(function (qid) {
      const q = getQuestById(qid);
      if (!q || q.type !== 'hunt' || q.stage !== stage || q.family !== def.family) return;
      const entry = guild.active[q.id];
      if (!entry || entry.done) return;
      entry.progress = (entry.progress || 0) + 1;
      if (entry.progress >= (q.target || 5)) {
        completeQuest(state, q, lines);
      } else {
        lines.push('讨伐进度：' + q.title + ' ' + entry.progress + '/' + (q.target || 5));
      }
    });
  }

  function completeBossTrial(state, def, lines) {
    if (!def || def.rank !== 'boss' || state.world.stage !== def.stage) return;
    const trial = getStageTrial(def.stage);
    if (trial && state.world.guild.active[trial.id]) {
      completeQuest(state, trial, lines);
    }
  }

  /* ---------------- 商店 ---------------- */

  function seededRng(seed) {
    let s = (seed >>> 0) || 0x9e3779b9;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function itemHasBonusValue(item, attrKey, maxBonus) {
    if (!item || !item.bonuses) return false;
    const value = item.bonuses[attrKey];
    return Number.isFinite(value) && value >= 1 && value <= maxBonus;
  }
  function buildShopStock(state) {
    const world = state.world;
    const star = clamp(Math.round(world.star), 1, 3);
    const seed = ((world.day * 7919) ^ (star * 104729) ^ 0x5f3759df) >>> 0;
    const local = seededRng(seed);
    const maxBonus = Math.min(CONSTANTS.MAX_GEAR_BONUS, star + 1);
    const gearIds = [];
    ATTRIBUTES.forEach(function (attr) {
      const pool = GEAR_CATALOG.filter(function (id) {
        return ITEMS[id] && itemHasBonusValue(ITEMS[id], attr.key, maxBonus);
      });
      if (pool.length) gearIds.push(pool[Math.floor(local() * pool.length)]);
    });
    const hasMax = gearIds.some(function (id) {
      const it = ITEMS[id];
      return it && it.bonuses && Object.keys(it.bonuses).some(function (k) { return it.bonuses[k] === maxBonus; });
    });
    if (!hasMax && gearIds.length) {
      const attr = ATTRIBUTES[Math.floor(local() * ATTRIBUTES.length)];
      const maxPool = GEAR_CATALOG.filter(function (id) {
        const it = ITEMS[id];
        return it && it.bonuses && it.bonuses[attr.key] === maxBonus;
      });
      if (maxPool.length) {
        const idx = ATTRIBUTES.indexOf(attr);
        if (idx >= 0 && idx < gearIds.length) {
          gearIds[idx] = maxPool[Math.floor(local() * maxPool.length)];
        }
      }
    }
    const potions = POTION_TIERS.slice(0, Math.min(POTION_TIERS.length, star));
    return potions.concat(gearIds);
  }
  function ensureShopStock(state) {
    const world = state.world;
    if (!world.shop || world.shop.day !== world.day || world.shop.star !== world.star) {
      world.shop = { day: world.day, star: world.star, ids: buildShopStock(state) };
    }
    return world.shop;
  }
  function getShopStock(state) {
    return ensureShopStock(state).ids.slice();
  }
  function getShopPrice(state, itemId) {
    const item = ITEMS[itemId];
    if (!item) return NaN;
    const cha = state.player.attrs.cha.points;
    const factor = 1.25 - CONSTANTS.SHOP_CHARM_DISCOUNT_PER_POINT * cha;
    return Math.max(1, floorNum(item.price * factor));
  }
  function getSellPrice(state, itemId) {
    const item = ITEMS[itemId];
    if (!item) return NaN;
    const cha = state.player.attrs.cha.points;
    const buyFactor = 1.25 - CONSTANTS.SHOP_CHARM_DISCOUNT_PER_POINT * cha;
    const sellFactor = 2 - buyFactor;
    const basePrice = Number(item.price) || 0;
    return Math.max(0, floorNum(basePrice * CONSTANTS.SELL_PRICE_RATIO * sellFactor));
  }
  function buyItem(state, itemId) {
    if (state.screen !== 'shop') return { ok: false, message: '现在不在商店。' };
    const stock = ensureShopStock(state).ids;
    if (stock.indexOf(itemId) < 0) return { ok: false, message: '今天的货架没有这件商品。' };
    const item = ITEMS[itemId];
    if (!item) return { ok: false, message: '找不到这个物品。' };
    const price = getShopPrice(state, itemId);
    if (price > state.player.gold) return { ok: false, message: '金币不够。' };
    state.player.gold -= price;
    addItem(state, itemId, 1);
    addHistory(state, '购买：' + item.name + '，花费 ' + price + ' 金币。', 'neutral');
    return { ok: true, price: price };
  }
  function sellItem(state, itemId) {
    if (state.screen !== 'shop') return { ok: false, message: '现在不在商店。' };
    const item = ITEMS[itemId];
    if (!item) return { ok: false, message: '找不到这个物品。' };
    if (!hasItem(state, itemId)) return { ok: false, message: '行囊里没有这个物品。' };
    const price = getSellPrice(state, itemId);
    if (!(price > 0)) return { ok: false, message: '这件物品卖不出价钱。' };
    const goldBefore = state.player.gold;
    removeItem(state, itemId, 1);
    state.player.gold += price;
    addHistory(state, '出售：' + item.name + ' ×1，得到 ' + price + ' 金币（' + goldBefore + ' → ' + state.player.gold + '）。', 'good');
    return { ok: true, price: price, goldBefore: goldBefore, goldAfter: state.player.gold };
  }

  /* ---------------- 铁匠 ---------------- */

  function gearBonusValue(item) {
    if (!item || !item.bonuses) return null;
    const keys = Object.keys(item.bonuses).filter(function (k) {
      return Number.isFinite(Number(item.bonuses[k])) && Number(item.bonuses[k]) > 0;
    });
    if (keys.length !== 1) return null;
    return { attr: keys[0], value: Number(item.bonuses[keys[0]]) };
  }
  function getForgeCandidates(state) {
    const list = [];
    (state.player.inventory || []).forEach(function (entry) {
      const item = ITEMS[entry.id];
      const bonus = gearBonusValue(item);
      if (!item || item.kind !== 'equipment' || !bonus) return;
      list.push({
        itemId: entry.id,
        name: item.name,
        qty: entry.qty,
        slot: item.slot,
        slotLabel: GEAR_SLOT_LABELS[item.slot] || item.slot,
        bonusAttr: bonus.attr,
        bonusAttrName: ATTR_BY_KEY[bonus.attr] ? ATTR_BY_KEY[bonus.attr].name : bonus.attr,
        bonusValue: bonus.value,
        rarity: item.rarity || '',
        description: item.description || ''
      });
    });
    return list;
  }
  function getForgePreview(state, firstId, secondId) {
    if (!firstId || !secondId) return { ok: false, message: '请选择两件装备。' };
    const first = ITEMS[firstId];
    const second = ITEMS[secondId];
    if (!first || !second) return { ok: false, message: '找不到要合成的装备。' };
    if (first.kind !== 'equipment' || second.kind !== 'equipment') return { ok: false, message: '只有装备可以合成。' };
    const countFirst = itemCount(state, firstId);
    const countSecond = itemCount(state, secondId);
    if (firstId === secondId) {
      if (countFirst < 2) return { ok: false, message: '需要两件相同的装备。' };
    } else if (countFirst < 1 || countSecond < 1) {
      return { ok: false, message: '行囊里没有这两件装备。' };
    }
    const a = gearBonusValue(first);
    const b = gearBonusValue(second);
    if (!a || !b) return { ok: false, message: '只有带单一属性加成的装备可以合成。' };
    if (a.value !== b.value) return { ok: false, message: '两件装备的属性加成数值必须相同。' };
    if (a.value >= CONSTANTS.MAX_GEAR_BONUS) return { ok: false, message: '已经是最高加成了。' };
    const bonus = a.value + 1;
    const slotLabel = GEAR_SLOT_LABELS[first.slot] || first.slot;
    if (a.attr !== b.attr) {
      return {
        ok: true,
        mode: 'random',
        randomAttr: true,
        firstId: firstId,
        secondId: secondId,
        resultId: null,
        resultName: '随机属性装备（+' + bonus + '）',
        attr: null,
        attrName: '随机属性',
        bonus: bonus,
        slot: first.slot,
        slotLabel: slotLabel,
        note: '两件装备加成数值相同但属性不同，结果会在六种属性中随机；装备类型跟随第一件。'
      };
    }
    const resultId = 'gear_' + first.slot + '_' + a.attr + '_' + bonus + '_0';
    const resultItem = ITEMS[resultId];
    if (!resultItem) return { ok: false, message: '找不到对应的合成结果。' };
    return {
      ok: true,
      mode: 'same',
      randomAttr: false,
      firstId: firstId,
      secondId: secondId,
      resultId: resultId,
      resultName: resultItem.name,
      attr: a.attr,
      attrName: ATTR_BY_KEY[a.attr] ? ATTR_BY_KEY[a.attr].name : a.attr,
      bonus: bonus,
      slot: first.slot,
      slotLabel: slotLabel,
      note: '合成结果保持该属性；装备类型跟随第一件。'
    };
  }
  function forgeItems(state, firstId, secondId) {
    if (state.screen !== 'smith') return { ok: false, message: '现在不在铁匠铺。' };
    const preview = getForgePreview(state, firstId, secondId);
    if (!preview.ok) return preview;
    let finalPreview = preview;
    if (preview.randomAttr) {
      const attrKeys = ATTRIBUTES.map(function (a) { return a.key; });
      const chosen = attrKeys[Math.floor(rand01() * attrKeys.length)];
      const resultId = 'gear_' + preview.slot + '_' + chosen + '_' + preview.bonus + '_0';
      const resultItem = ITEMS[resultId];
      if (!resultItem) return { ok: false, message: '找不到对应的合成结果。' };
      finalPreview = {
        ok: true,
        mode: 'random',
        randomAttr: true,
        firstId: firstId,
        secondId: secondId,
        resultId: resultId,
        resultName: resultItem.name,
        attr: chosen,
        attrName: ATTR_BY_KEY[chosen] ? ATTR_BY_KEY[chosen].name : chosen,
        bonus: preview.bonus,
        slot: preview.slot,
        slotLabel: preview.slotLabel,
        note: '随机属性合成：得到了' + resultItem.name + '。'
      };
    }
    removeItem(state, firstId, 1);
    removeItem(state, secondId, 1);
    addItem(state, finalPreview.resultId, 1);
    addHistory(state, '铁匠合成：' + ITEMS[firstId].name + ' + ' + ITEMS[secondId].name + ' → ' + finalPreview.resultName, 'good');
    return finalPreview;
  }

  /* ---------------- 地下城路径 ---------------- */

  function shuffleCopy(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand01() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function buildFloorRun(state, stage, floor) {
    const d = DUNGEONS[stage];
    const nodes = new Array(9).fill(null);
    nodes[4] = { type: 'rest', label: d.campName || '营地' };
    const special = {};
    const lastFloor = d.floors.length;
    if (floor === lastFloor) {
      const enemy = ENEMIES[d.bossId];
      nodes[8] = { type: 'boss', enemyId: d.bossId, label: enemy ? enemy.name : (d.bossName || '头目') };
      special[8] = true;
    }
    const openPositions = [];
    for (let i = 0; i < 9; i++) {
      if (i === 4 || special[i]) continue;
      openPositions.push(i);
    }
    if (floor === 1 && openPositions.length) {
      const pos = openPositions.splice(Math.floor(rand01() * openPositions.length), 1)[0];
      const ev = EVENTS[d.gatherId];
      nodes[pos] = { type: 'gather', label: ev ? ev.title : '采集点' };
      special[pos] = true;
    } else if (floor === 2 && openPositions.length) {
      const pos = openPositions.splice(Math.floor(rand01() * openPositions.length), 1)[0];
      const ev = EVENTS[d.rescueId];
      nodes[pos] = { type: 'rescue', label: ev ? ev.title : '受伤的冒险者' };
      special[pos] = true;
    }
    const positions = [];
    for (let i = 0; i < 9; i++) {
      if (i === 4 || special[i]) continue;
      positions.push(i);
    }
    const pattern = shuffleCopy(['combat', 'combat', 'event', 'event', 'explore', 'explore', 'trap']);
    const eventPool = shuffleCopy((d.eventPool || []).slice());
    let eventIdx = 0;
    positions.forEach(function (pos, index) {
      const kind = pattern[index];
      if (kind === 'combat') {
        let enemyId = null;
        const eliteChance = floor === 1 ? 0 : (floor === 2 ? 0.12 : 0.18);
        if (rand01() < eliteChance && d.eliteId && ENEMIES[d.eliteId]) {
          enemyId = d.eliteId;
        } else if (d.enemyPool && d.enemyPool.length) {
          enemyId = d.enemyPool[Math.floor(rand01() * d.enemyPool.length)];
        }
        if (!enemyId && d.eliteId) enemyId = d.eliteId;
        const def = enemyId ? ENEMIES[enemyId] : null;
        nodes[pos] = { type: 'combat', enemyId: enemyId, label: def ? def.name : '战斗' };
      } else if (kind === 'event') {
        const eventId = eventPool.length ? eventPool[eventIdx % eventPool.length] : null;
        eventIdx += 1;
        const ev = eventId ? EVENTS[eventId] : null;
        nodes[pos] = { type: 'event', eventId: eventId, label: ev ? ev.title : '事件' };
      } else if (kind === 'explore') {
        const ev = EVENTS[d.exploreId];
        nodes[pos] = { type: 'explore', eventId: d.exploreId, label: ev ? ev.title : '探索' };
      } else {
        const ev = EVENTS[d.trapId];
        nodes[pos] = { type: 'trap', eventId: d.trapId, label: ev ? ev.title : '陷阱' };
      }
    });
    return { nodes: nodes };
  }

  function getFloorPlan(state) {
    if (!state || !state.world || !state.world.run) return null;
    const d = DUNGEONS[state.world.stage];
    return {
      stage: state.world.stage,
      floor: state.world.floor,
      totalFloors: d ? d.floors.length : 3,
      step: state.world.floorStep,
      nodes: state.world.run.nodes,
      zone: state.world.zone,
      campRestUsed: state.world.campRestUsed,
      floorInfo: d && d.floors[state.world.floor - 1] ? d.floors[state.world.floor - 1] : null
    };
  }
  function getCurrentNode(state) {
    const plan = getFloorPlan(state);
    if (!plan || !plan.nodes || plan.step >= plan.nodes.length) return null;
    return plan.nodes[plan.step];
  }
  function getDungeonChoices(state) {
    const guild = state.world.guild;
    return Object.keys(DUNGEONS).map(Number).sort(function (a, b) { return a - b; }).map(function (stage) {
      const d = DUNGEONS[stage];
      return {
        stage: stage,
        name: d.name,
        familyLabel: d.familyLabel,
        starRequired: d.starRequired,
        unlocked: state.world.star >= d.starRequired,
        cleared: !!guild.bossOpen[stage],
        floors: d.floors.length,
        bossName: d.bossName
      };
    });
  }

  /* ---------------- 状态与角色 ---------------- */

  function newGame(options) {
    const opts = options || {};
    const name = opts.name || CONSTANTS.STARTING_NAME;
    const cls = CLASSES.warrior;
    const start = cls.starting;
    const cha = rollD10();
    const luck = rollD10();
    const equipment = {};
    Object.keys(EQUIP_SLOTS).forEach(function (slot) {
      equipment[slot] = start.equipment[slot] || null;
    });
    const player = {
      name: name,
      classId: cls.id,
      className: cls.name,
      level: start.level,
      xp: start.xp,
      attrs: {
        str: { tier: start.attrs.str.tier, points: start.attrs.str.points },
        int: { tier: start.attrs.int.tier, points: start.attrs.int.points },
        agi: { tier: start.attrs.agi.tier, points: start.attrs.agi.points },
        end: { tier: start.attrs.end.tier, points: start.attrs.end.points },
        cha: { tier: 1, points: cha },
        luck: { tier: 1, points: luck }
      },
      unspentAttr: 0,
      unspentSkill: 0,
      equipment: equipment,
      inventory: start.inventory.map(function (e) { return { id: e.id, qty: e.qty }; }),
      mood: start.mood,
      gold: start.gold,
      hp: 0
    };
    player.baseAttrs = cloneAttrs(player.attrs);
    player.skills = defaultSkills(1);
    player.hp = maxHp(player);
    const state = {
      version: VERSION,
      screen: 'town',
      mode: 'normal',
      turn: 0,
      player: player,
      world: {
        zone: 'safe',
        day: 1,
        star: 1,
        stage: 1,
        floor: 1,
        floorStep: 0,
        campRestUsed: false,
        run: null,
        shop: null,
        guild: {
          active: {},
          completed: {},
          bossOpen: {},
          gatherDay: {}
        }
      },
      activeEvent: null,
      result: null,
      combat: null,
      rollPanel: null,
      death: null,
      history: []
    };
    addHistory(state, '你在灰灯镇醒来。冒险者公会门口贴着新的委托。', 'system');
    addHistory(state, '新的一局：' + name + '，战士。命运掷定：魅力 ' + cha + '、幸运 ' + luck + '（各 1d10）。', 'system');
    return state;
  }

  function isValidState(state) {
    return !!(state && state.version === VERSION && state.player && state.player.attrs && state.player.skills &&
      state.world && state.world.guild && SCREENS.indexOf(state.screen) >= 0);
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.version === 2 && raw.player && raw.player.attrs && raw.world && raw.world.guild) {
      const previousLevel = Math.max(1, Math.trunc(Number(raw.player.level) || 1));
      raw.player.xp = Math.max(0, (Number(raw.player.xp) || 0) - (XP_TABLE[previousLevel - 1] || 0));
      raw.version = 3;
    }
    if (raw.version !== 3 && raw.version !== VERSION) return null;
    if (!raw.player || !raw.player.attrs || !raw.world || !raw.world.guild) return null;
    raw.version = VERSION;
    ensureSkills(raw.player, raw.world.star || 1);
    ensureBaseAttrs(raw.player);
    if (raw.screen === 'combat') {
      const old = raw.combat;
      if (!old) return null;
      if (!old.buffs) {
        // v0.3 保存的是打完的回合数。只补回合制字段，不重开战斗或重复发奖。
        const current = createCombat(raw, old.enemyId, old.after);
        if (!current) return null;
        current.enemyHp = old.enemyHp;
        current.enemyMaxHp = old.enemyMaxHp;
        current.phase = old.phase;
        current.rewards = old.rewards;
        current.round = Math.max(1, old.round + (old.phase === 'fighting' ? 1 : 0));
        raw.combat = current;
        if (current.phase === 'fighting') current.enemyPlan = planEnemyTurn(raw);
      }
    }
    raw.player.hp = Math.min(raw.player.hp, maxHp(raw.player));
    return isValidState(raw) ? raw : null;
  }

  function renamePlayer(state, name) {
    if (!state || !state.player) return { ok: false, message: '现在不能改名。' };
    const raw = String(name == null ? '' : name).trim();
    if (!raw) return { ok: false, message: '名字不能为空。' };
    if (Array.from(raw).length > 12) return { ok: false, message: '名字最多 12 个字。' };
    const old = state.player.name;
    state.player.name = raw;
    addHistory(state, '你把名字从「' + old + '」改成「' + raw + '」。', 'system');
    return { ok: true, name: raw };
  }

  /* ---------------- 事件与探索 ---------------- */

  function forcedFor(state, event, option) {
    if (!event || !event.force) return { option: option, forced: false, original: option };
    const mood = getMoodBand(state.player.mood);
    if (mood.key === 'reckless' && option.tone === '回避') {
      const target = event.options.filter(function (o) { return o.tone === '冒险'; })[0];
      if (target && target.id !== option.id) return { option: target, forced: true, original: option };
    }
    if (mood.key === 'timid' && option.tone === '冒险') {
      const target = event.options.filter(function (o) { return o.tone === '回避'; })[0];
      if (target && target.id !== option.id) return { option: target, forced: true, original: option };
    }
    return { option: option, forced: false, original: option };
  }

  function optionRequirementsMet(state, option) {
    if (!option || !option.requires) return true;
    return option.requires.every(function (req) {
      return itemCount(state, req.id) >= (req.qty || 1);
    });
  }
  function optionRequirementText(state, option) {
    if (!option || !option.requires) return '';
    return option.requires.map(function (req) {
      const item = ITEMS[req.id];
      const need = req.qty || 1;
      return (item ? item.name : req.id) + ' ×' + need + '（当前 ' + itemCount(state, req.id) + '）';
    }).join('、');
  }
  function setActiveEvent(state, id) {
    state.activeEvent = { id: id };
  }

  function canEnterBossRoom(state) {
    if (!state.world.run) return false;
    const stage = state.world.stage;
    const guild = state.world.guild;
    const trial = getStageTrial(stage);
    return !!guild.bossOpen[stage] || !!(trial && guild.active[trial.id]);
  }

  function startNextEvent(state) {
    if (state.screen !== 'explore') return { ok: false, message: '现在不能探查事件。' };
    const world = state.world;
    const run = world.run;
    if (!run) return { ok: false, message: '没有当前楼层。' };
    const step = world.floorStep;
    if (step >= run.nodes.length) return { ok: false, message: '这一层已经没有可探查的地点。' };
    const node = run.nodes[step];
    if (!node) return { ok: false, message: '这一处地点是空的。' };
    const d = DUNGEONS[world.stage];

    if (node.type === 'rest') {
      world.floorStep = step + 1;
      world.campRestUsed = false;
      state.activeEvent = null;
      state.result = null;
      changeZone(state, 'neutral');
      state.screen = 'camp';
      addHistory(state, '你在' + node.label + '里停下脚步，周围暂时安静下来。', 'neutral');
      return { ok: true, screen: 'camp' };
    }
    if (node.type === 'boss') {
      if (!canEnterBossRoom(state)) {
        return { ok: false, message: '头目房的大门还锁着。完成本阶段的试炼任务前，你只能先返回城镇。' };
      }
      state.activeEvent = null;
      state.result = null;
      world.floorStep = run.nodes.length;
      const started = startCombat(state, node.enemyId, { kind: 'boss' });
      return started.ok ? { ok: true, screen: 'combat' } : started;
    }
    if (node.type === 'combat') {
      state.activeEvent = null;
      state.result = null;
      const started = startCombat(state, node.enemyId, { kind: 'node' });
      return started.ok ? { ok: true, screen: 'combat' } : started;
    }

    let eventId = null;
    if (node.type === 'gather') {
      const active = getActiveQuestByType(state, world.stage, 'gather');
      const gathered = world.guild.gatherDay[world.stage] === world.day;
      eventId = (active && !gathered) ? d.gatherId : d.gatherIdleId;
    } else if (node.type === 'rescue') {
      const active = getActiveQuestByType(state, world.stage, 'rescue');
      eventId = active ? d.rescueId : d.rescueIdleId;
    } else {
      eventId = node.eventId;
    }
    if (!eventId || !EVENTS[eventId]) return { ok: false, message: '没有可用的剧本事件。' };
    setActiveEvent(state, eventId);
    state.result = null;
    state.combat = null;
    state.death = null;
    state.screen = 'event';
    addHistory(state, '你开始探查：' + EVENTS[eventId].title, 'neutral');
    return { ok: true, screen: 'event', eventId: eventId };
  }

  function previewOption(state, optionId) {
    if (!state.activeEvent) return null;
    const event = EVENTS[state.activeEvent.id];
    if (!event) return null;
    const option = event.options.filter(function (o) { return o.id === optionId; })[0];
    if (!option) return null;
    const preview = forcedFor(state, event, option);
    return {
      option: preview.option,
      forced: preview.forced,
      original: preview.original,
      available: optionRequirementsMet(state, preview.option),
      requirement: optionRequirementText(state, preview.option)
    };
  }

  function finishCurrentNode(state) {
    const world = state.world;
    if (!world.run) { state.screen = 'explore'; return; }
    world.floorStep += 1;
    state.activeEvent = null;
    state.result = null;
    state.screen = 'explore';
    const d = DUNGEONS[world.stage];
    if (!d) return;
    if (world.floorStep >= world.run.nodes.length) {
      if (world.floor < d.floors.length) {
        world.floor += 1;
        world.floorStep = 0;
        world.campRestUsed = false;
        world.run = buildFloorRun(state, world.stage, world.floor);
        const fl = d.floors[world.floor - 1];
        addHistory(state, '你沿石阶来到' + (fl ? fl.title : ('第' + world.floor + '层')) + '。', 'neutral');
      }
    }
  }

  function finishEvent(state) {
    finishCurrentNode(state);
    return { ok: true, screen: state.screen };
  }

  function chooseOption(state, optionId) {
    if (state.screen !== 'event' || !state.activeEvent) return { ok: false, message: '现在没有可选的事件。' };
    const event = EVENTS[state.activeEvent.id];
    const raw = event ? event.options.filter(function (o) { return o.id === optionId; })[0] : null;
    if (!raw) return { ok: false, message: '找不到这个选项。' };
    if (!optionRequirementsMet(state, raw)) {
      return { ok: false, message: '缺少需要的物品：' + optionRequirementText(state, raw) };
    }
    const preview = forcedFor(state, event, raw);
    const selected = preview.option;
    if (!optionRequirementsMet(state, selected)) {
      return { ok: false, message: '缺少需要的物品：' + optionRequirementText(state, selected) };
    }
    let roll = null;
    let thresholds = null;
    let bands = null;
    let band = null;
    let outcome = null;

    if (selected.roll) {
      thresholds = selected.roll.thresholds;
      roll = rollAttribute(state.player, selected.roll.attr, { combat: false });
      band = bandFromTotal(roll.total, thresholds);
      bands = describeBands(thresholds);
      outcome = selected.outcomes[band];
    } else {
      outcome = selected.outcomes.always;
    }
    if (!outcome) outcome = { text: '……什么也没有发生。' };

    const effectResult = applyEffects(state, outcome.effects, event.title);
    const lines = effectResult.lines;
    let dead = effectResult.dead;

    if (selected.roll) {
      const delta = CHECK_CHARMS[band] || 0;
      const oldCha = state.player.attrs.cha.points;
      const applied = changeCharm(state, delta);
      if (applied !== 0) lines.push('魅力 ' + signed(applied) + '（' + oldCha + ' → ' + state.player.attrs.cha.points + '）');
    }
    if (selected.requires) {
      selected.requires.forEach(function (req) {
        removeItem(state, req.id, req.qty || 1);
      });
      lines.push('交出：' + selected.requires.map(function (req) {
        const item = ITEMS[req.id];
        return (item ? item.name : req.id) + ' ×' + (req.qty || 1);
      }).join('、'));
    }
    if (state.player.hp <= 0) dead = true;

    /* 任务进度／完成，Quest 奖励自动发放 */
    if (!dead) {
      const stage = state.world.stage;
      if (event.questType === 'gather') {
        const activeGather = getActiveQuestByType(state, stage, 'gather');
        if (activeGather) {
          state.world.guild.gatherDay[stage] = state.world.day;
          if (band === 'success' || band === 'great') {
            completeQuest(state, activeGather.quest, lines);
          } else {
            lines.push('这次采集没有成功。今天不能再采集了，明天再来试试。');
          }
        }
      } else if (event.questType === 'rescue' && selected.requires) {
        const activeRescue = getActiveQuestByType(state, stage, 'rescue');
        if (activeRescue) {
          completeQuest(state, activeRescue.quest, lines);
        }
      }
    }

    if (dead) state.death = { kind: 'event', title: event.title, text: '你在「' + event.title + '」中丢掉了最后一口气。' };

    state.result = {
      eventId: event.id,
      eventTitle: event.title,
      chosenOptionId: raw.id,
      chosenLabel: raw.label,
      effectiveOptionId: selected.id,
      effectiveLabel: selected.label,
      forced: preview.forced,
      forcedFromId: preview.forced ? raw.id : null,
      forcedFromLabel: preview.forced ? raw.label : null,
      roll: roll,
      thresholds: thresholds,
      bands: bands,
      band: band,
      bandLabel: band ? bandLabel(band) : null,
      text: outcome.text,
      effects: lines,
      pendingCombatId: outcome.combat || null,
      pendingDeath: dead
    };
    state.screen = 'result';

    if (roll) {
      state.rollPanel = {
        kind: 'check',
        title: event.title,
        eventId: event.id,
        optionId: selected.id,
        roll: roll,
        thresholds: thresholds,
        bands: bands,
        band: band
      };
    }

    const historyTone = band === 'success' || band === 'great' ? 'good' : (band === 'failure' || band === 'catastrophic' ? 'bad' : 'neutral');
    let historyText = '你选择「' + raw.label + '」';
    if (preview.forced) historyText += '，但心境迫使你改为「' + selected.label + '」';
    if (roll) historyText += '：' + roll.attrName + '判定 ' + roll.total + '（' + bandLabel(band) + '）';
    addHistory(state, historyText, historyTone);

    return { ok: true, forced: preview.forced, band: band, roll: roll, dead: dead };
  }

  function continueResult(state) {
    if (state.screen !== 'result' || !state.result) return { ok: false, message: '现在没有需要继续的事件结果。' };
    if (state.result.pendingDeath || state.player.hp <= 0) {
      state.screen = 'dead';
      state.activeEvent = null;
      state.result = null;
      addHistory(state, '你倒下了。本局冒险结束。', 'bad');
      return { ok: true, screen: 'dead' };
    }
    if (state.result.pendingCombatId) {
      const enemyId = state.result.pendingCombatId;
      state.result = null;
      startCombat(state, enemyId, { kind: 'event' });
      return { ok: true, screen: 'combat' };
    }
    finishCurrentNode(state);
    return { ok: true, screen: state.screen };
  }

  /* ---------------- 战斗 ---------------- */

  function makeEnemyActor(def) {
    return {
      name: def.name,
      attrs: def.attrs,
      corrections: def.corrections || {},
      hpFactor: 1,
      skills: null,
      equipment: null,
      intro: def.intro || ''
    };
  }

  function cloneSkills(skills) {
    const source = skills || {};
    const levels = {};
    Object.keys(source.levels || {}).forEach(function (id) { levels[id] = source.levels[id]; });
    return {
      levels: levels,
      active: (source.active || []).slice(),
      passive: (source.passive || []).slice()
    };
  }

  function makeTrainingActor(state) {
    const p = state.player;
    return {
      name: TRAINING.instructorName,
      classId: p.classId,
      className: p.className,
      attrs: cloneAttrs(p.attrs),
      equipment: Object.assign({}, p.equipment),
      skills: cloneSkills(p.skills),
      corrections: getCorrections(p),
      hpFactor: hpFactorFor(p),
      intro: '站在训练场另一端的教官，与你摆出了同样的架势。'
    };
  }

  function resolveAttack(attacker, defender) {
    const result = {};
    result.hitAtk = rollAttribute(attacker, 'agi', { combat: true });
    result.hitDef = rollAttribute(defender, 'agi', { combat: true });
    result.hit = !(result.hitDef.total >= result.hitAtk.total * 2);
    if (!result.hit) return result;
    result.dmgAtk = rollAttribute(attacker, 'str', { combat: true });
    result.dmgDef = rollAttribute(defender, 'end', { combat: true });
    result.damageBeforeCrit = Math.max(0, result.dmgAtk.total - result.dmgDef.total);
    result.critAtk = rollAttribute(attacker, 'agi', { combat: true });
    result.critDef = rollAttribute(defender, 'end', { combat: true });
    result.crit = result.critAtk.total >= result.critDef.total * 2;
    result.finalDamage = floorNum(result.damageBeforeCrit * (result.crit ? 2 : 1));
    return result;
  }

  function combatActor(state, side) {
    return side === 'player' ? state.player : state.combat.enemyActor;
  }
  function combatOther(side) { return side === 'player' ? 'enemy' : 'player'; }
  function combatName(state, side) {
    return side === 'player' ? state.player.name : state.combat.enemyName;
  }
  function combatHp(state, side) {
    return side === 'player' ? state.player.hp : state.combat.enemyHp;
  }
  function combatMax(state, side) {
    return side === 'player' ? maxHp(state.player) : state.combat.enemyMaxHp;
  }
  function setCombatHp(state, side, value) {
    if (side === 'player') state.player.hp = clamp(value, 0, maxHp(state.player));
    else state.combat.enemyHp = clamp(value, 0, state.combat.enemyMaxHp);
  }
  function combatPassiveValue(state, side, id) {
    return passiveValue(combatActor(state, side), id);
  }
  function combatHasPassive(state, side, id) {
    return slotHasSkill(combatActor(state, side), 'passive', id);
  }
  function combatRoll(state, side, attrKey, options) {
    const c = state.combat;
    const opts = Object.assign({}, options || {});
    opts.combat = true;
    opts.disabledCorrections = c.disabledCorrections[side];
    if (attrKey === 'agi') opts.extraPoints = (Number(opts.extraPoints) || 0) + c.tempAgi[side];
    return rollAttribute(combatActor(state, side), attrKey, opts);
  }
  function addTempAgi(state, side, amount) {
    state.combat.tempAgi[side] += amount;
  }
  function healCombatActor(state, side, amount) {
    const before = combatHp(state, side);
    setCombatHp(state, side, before + amount);
    return combatHp(state, side) - before;
  }
  function damageCombatActor(state, side, amount) {
    const before = combatHp(state, side);
    setCombatHp(state, side, before - amount);
    return before - combatHp(state, side);
  }
  function stunActor(state, side, turns) {
    state.combat.stunTurns[side] = Math.max(state.combat.stunTurns[side], turns || 1);
  }
  function correctionCandidates(state, side) {
    const actor = combatActor(state, side);
    const corrections = getCorrections(actor) || {};
    const disabled = state.combat.disabledCorrections[side] || {};
    return Object.keys(corrections).filter(function (key) {
      return Number(corrections[key]) !== 1 && !disabled[key];
    });
  }
  function decrementDisabled(map) {
    Object.keys(map).forEach(function (key) {
      map[key] -= 1;
      if (map[key] <= 0) delete map[key];
    });
  }

  function skillReadyForSide(state, side, skillId) {
    const c = state.combat;
    const actor = combatActor(state, side);
    const def = SKILLS[skillId];
    if (!def || def.type !== 'active') return false;
    if (!slotHasSkill(actor, 'active', skillId)) return false;
    if (skillLevel(actor, skillId) < 1) return false;
    if (def.star > state.world.star) return false;
    if ((c.cooldowns[side][skillId] || 0) > c.round) return false;
    return true;
  }

  function skillUsableForSide(state, side, skillId) {
    const c = state.combat;
    if (!c || c.phase !== 'fighting') return { ok: false, reason: '战斗已经结束。' };
    if (side === 'player') {
      if (c.stunned.player) return { ok: false, reason: '你被眩晕了，这一回合无法行动。' };
      if (c.usedActive.player >= MAX_ACTIVE_PER_TURN) return { ok: false, reason: '每回合最多使用一个主动技能。' };
    } else {
      if (c.stunned.enemy) return { ok: false, reason: '对手被眩晕了。' };
      if (c.usedActive.enemy >= MAX_ACTIVE_PER_TURN) return { ok: false, reason: '对手本回合的主动技能已经用完。' };
    }
    const actor = combatActor(state, side);
    const def = SKILLS[skillId];
    if (!def || def.type !== 'active') return { ok: false, reason: '这不是主动技能。' };
    if (!slotHasSkill(actor, 'active', skillId)) return { ok: false, reason: '这个技能没有装在主动槽里。' };
    if (skillLevel(actor, skillId) < 1) return { ok: false, reason: '还没有学会这个技能。' };
    if (def.star > state.world.star) return { ok: false, reason: '星级不足，无法使用这个技能。' };
    if ((c.cooldowns[side][skillId] || 0) > c.round) return { ok: false, reason: '技能还在冷却中。' };
    return { ok: true };
  }

  function summarizeAction(action) {
    if (!action) return '';
    if (action.kind === 'attack') {
      const strikes = action.strikes || [];
      const hits = strikes.filter(function (s) { return s.hit; }).length;
      const crits = strikes.filter(function (s) { return s.crit; }).length;
      let text = action.actorName + '使用「' + action.skillName + '」';
      if (!hits) return text + '，没有命中' + action.targetName + '。';
      text += '，命中 ' + hits + ' 次';
      if (crits) text += '（其中暴击 ' + crits + ' 次）';
      return text + '，造成 ' + (action.totalDamage || 0) + ' 点伤害。';
    }
    if (action.kind === 'heal') return action.actorName + '使用「' + action.skillName + '」，回复 ' + (action.healAmount || 0) + ' 点生命。';
    if (action.kind === 'item') return action.actorName + '使用了「' + action.itemName + '」。';
    if (action.kind === 'insight') return action.actorName + '使用「' + action.skillName + '」，看出了对手的打算。';
    return action.actorName + '使用「' + action.skillName + '」。';
  }

  function resolveStrike(state, attackerSide, defenderSide, options) {
    const c = state.combat;
    const opts = options || {};
    const attacker = combatActor(state, attackerSide);
    const defender = combatActor(state, defenderSide);
    const result = {
      attackerSide: attackerSide,
      defenderSide: defenderSide,
      attackerName: combatName(state, attackerSide),
      defenderName: combatName(state, defenderSide),
      hit: false,
      crit: false,
      finalDamage: 0,
      parryActive: !!c.buffs[defenderSide].parry,
      counter: false,
      skillId: opts.skillId || null,
      skillName: opts.skillId && SKILLS[opts.skillId] ? SKILLS[opts.skillId].name : '普通攻击'
    };
    const parry = !!c.buffs[defenderSide].parry;
    const counterStance = parry && c.buffs[defenderSide].counterStanceTurns > 0;
    if (counterStance) {
      result.counter = true;
      const counterRoll = combatRoll(state, defenderSide, 'end');
      const tough = combatPassiveValue(state, attackerSide, 'tough');
      const counterDamage = Math.max(0, floorNum(counterRoll.total) - tough);
      result.counterRoll = counterRoll;
      result.counterDamage = counterDamage;
      result.counterDealt = damageCombatActor(state, attackerSide, counterDamage);
      result.finalDamage = 0;
      result.summary = '被反击';
      checkCombatOutcome(state);
      return result;
    }

    let hitAtk = combatRoll(state, attackerSide, 'agi');
    if (opts.doubleHit) {
      const first = hitAtk;
      const second = combatRoll(state, attackerSide, 'agi');
      result.hitAtkPair = [first, second];
      hitAtk = second.total > first.total ? second : first;
    }
    const hitDef = combatRoll(state, defenderSide, parry ? 'end' : 'agi');
    result.hitAtk = hitAtk;
    result.hitDef = hitDef;
    result.hit = !(hitDef.total >= hitAtk.total * 2);
    if (!result.hit) {
      result.summary = '未命中';
      return result;
    }

    if (combatHasPassive(state, attackerSide, 'veteran')) {
      const gain = combatPassiveValue(state, attackerSide, 'veteran');
      addTempAgi(state, attackerSide, gain);
      result.veteranGain = gain;
    }

    let dmgAtk = combatRoll(state, attackerSide, 'str');
    if (opts.doubleDamage) {
      const first = dmgAtk;
      const second = combatRoll(state, attackerSide, 'str');
      result.dmgAtkPair = [first, second];
      dmgAtk = second.total > first.total ? second : first;
    }
    const dmgDef = combatRoll(state, defenderSide, parry ? 'str' : 'end');
    result.dmgAtk = dmgAtk;
    result.dmgDef = dmgDef;
    result.baseDamage = Math.max(0, dmgAtk.total - dmgDef.total);
    const critAtk = combatRoll(state, attackerSide, 'agi');
    const critDef = combatRoll(state, defenderSide, 'end');
    result.critAtk = critAtk;
    result.critDef = critDef;
    result.crit = critAtk.total >= critDef.total * 2;
    const critMult = result.crit ? critMultiplierFor(attacker) : 1;
    result.afterCrit = floorNum(result.baseDamage * critMult);
    result.afterCoeff = floorNum(result.afterCrit * (opts.coeff || 1));
    let damage = result.afterCoeff;
    if (c.buffs[defenderSide].immovableTurns > 0) {
      result.immovableBlocked = true;
      damage = 0;
    }
    const tough = combatPassiveValue(state, defenderSide, 'tough');
    if (tough) {
      result.toughReduction = tough;
      damage = Math.max(0, damage - tough);
    }
    result.finalDamage = damage;
    result.dealt = damageCombatActor(state, defenderSide, damage);
    if (damage > 0) {
      if (combatHasPassive(state, attackerSide, 'bloodthirst')) {
        const healed = healCombatActor(state, attackerSide, combatPassiveValue(state, attackerSide, 'bloodthirst'));
        if (healed) result.bloodthirstHeal = healed;
      }
      if (opts.stun) {
        const turns = opts.stunTurns || 1;
        stunActor(state, defenderSide, turns);
        result.stunApplied = turns;
      }
    }
    result.summary = '命中';
    checkCombatOutcome(state);
    return result;
  }

  function finishVictory(state) {
    const c = state.combat;
    if (!c || c.phase !== 'fighting') return;
    c.phase = 'victory';
    const p = state.player;
    if (c.after && c.after.kind === 'training') {
      const lines = [];
      const oldCharm = p.attrs.cha.points;
      const charmApplied = changeCharm(state, TRAINING.winCharm || 0);
      if (charmApplied) lines.push('对练胜利：魅力 ' + signed(charmApplied) + '（' + oldCharm + ' → ' + p.attrs.cha.points + '）');
      const oldXp = p.xp;
      const levelUps = addXp(state, TRAINING.winXp || 0);
      if (levelUps.length) {
        lines.push('经验 +' + (TRAINING.winXp || 0) + '，升级到 Lv.' + p.level + '（属性点 +3，技能点 +1；经验从 0 重新积累）');
      } else {
        lines.push('经验 +' + (TRAINING.winXp || 0) + '（' + oldXp + ' → ' + p.xp + '）');
      }
      p.hp = maxHp(p);
      lines.push('对练结束，生命已经回满。');
      c.rewards = { lines: lines, levelUps: levelUps };
      addHistory(state, '对练胜利。', 'good');
      return;
    }
    const def = ENEMIES[c.enemyId];
    const lines = [];
    let xp = 0;
    let gold = 0;
    let moodApplied = 0;
    let levelUps = [];
    if (def) {
      xp = def.xp || 0;
      const oldXp = p.xp;
      levelUps = addXp(state, xp);
      if (levelUps.length) {
        lines.push('经验 +' + xp + '，升级到 Lv.' + p.level + '（属性点 +3，技能点 +1；经验从 0 重新积累）');
      } else {
        lines.push('经验 +' + xp + '（' + oldXp + ' → ' + p.xp + '）');
      }
      gold = rollRange(def.gold[0], def.gold[1]);
      const oldGold = p.gold;
      p.gold += gold;
      lines.push('金币 +' + gold + '（' + oldGold + ' → ' + p.gold + '）');
      const oldMood = p.mood;
      moodApplied = changeMood(state, def.moodOnWin || 0);
      if (moodApplied !== 0) lines.push('心情 ' + signed(moodApplied) + '（' + oldMood + ' → ' + p.mood + '，' + moodLabel(p.mood) + '）');
      progressHuntQuests(state, def, lines);
      completeBossTrial(state, def, lines);
      addHistory(state, '击败了' + def.name + '。', 'good');
    }
    c.rewards = { xp: xp, gold: gold, mood: moodApplied, lines: lines, levelUps: levelUps };
  }

  function finishDefeat(state) {
    const c = state.combat;
    if (!c || c.phase !== 'fighting') return;
    c.phase = 'defeat';
    if (c.after && c.after.kind === 'training') {
      state.player.hp = maxHp(state.player);
      c.rewards = { lines: ['对练失败，没有惩罚，生命已经回满。'] };
      addHistory(state, '对练失败，没有损失。', 'neutral');
      return;
    }
    state.death = { kind: 'combat', enemyName: c.enemyName, text: '你被' + c.enemyName + '击倒在了地下城里。' };
    addHistory(state, '你被' + c.enemyName + '击倒了。', 'bad');
  }

  function checkCombatOutcome(state) {
    const c = state.combat;
    if (!c || c.phase !== 'fighting') return c ? c.phase : null;
    if (c.enemyHp <= 0) { finishVictory(state); return 'victory'; }
    if (state.player.hp <= 0) { finishDefeat(state); return 'defeat'; }
    return 'fighting';
  }

  function planEnemyTurn(state) {
    const c = state.combat;
    const actor = c.enemyActor;
    const active = actor.skills && Array.isArray(actor.skills.active)
      ? actor.skills.active.filter(function (id) { return !!id; })
      : [];
    if (c.stunTurns.enemy > 0) return [{ kind: 'stunned' }];
    if (!active.length) return c.training ? [] : [{ kind: 'basic' }];
    const plan = [];
    function has(id) { return active.indexOf(id) >= 0 && skillReadyForSide(state, 'enemy', id); }
    function add(id) {
      if (plan.length >= MAX_ACTIVE_PER_TURN || !has(id)) return false;
      if (plan.some(function (step) { return step.skillId === id; })) return false;
      plan.push({ kind: 'skill', skillId: id });
      return true;
    }
    if (has('emergency_heal') && c.enemyHp < c.enemyMaxHp * 0.6) add('emergency_heal');
    if (!c.buffs.enemy.immovableTurns && has('immovable')) add('immovable');
    if (!c.buffs.enemy.counterStanceTurns && has('counter_stance')) add('counter_stance');
    if (!c.buffs.enemy.parry && has('parry')) add('parry');
    ['deadly_strike', 'quick_slash', 'charge', 'slash'].forEach(function (id) {
      if (plan.length < MAX_ACTIVE_PER_TURN) add(id);
    });
    if (plan.length < MAX_ACTIVE_PER_TURN && has('taunt') && correctionCandidates(state, 'player').length) add('taunt');
    return plan;
  }

  function startPlayerTurn(state) {
    const c = state.combat;
    c.usedActive.player = 0;
    c.usedItems.player = 0;
    c.buffs.player.parry = false;
    if (c.buffs.player.counterStanceTurns > 0) c.buffs.player.counterStanceTurns -= 1;
    if (c.buffs.player.immovableTurns > 0) c.buffs.player.immovableTurns -= 1;
    c.stunned.player = c.stunTurns.player > 0;
    c.enemyPlan = planEnemyTurn(state);
  }

  function startEnemyTurn(state) {
    const c = state.combat;
    c.usedActive.enemy = 0;
    c.usedItems.enemy = 0;
    c.buffs.enemy.parry = false;
    if (c.buffs.enemy.counterStanceTurns > 0) c.buffs.enemy.counterStanceTurns -= 1;
    if (c.buffs.enemy.immovableTurns > 0) c.buffs.enemy.immovableTurns -= 1;
    c.stunned.enemy = c.stunTurns.enemy > 0;
  }

  function createCombat(state, enemyId, after) {
    let actor;
    let enemyName;
    let enemyRank;
    let enemyStage;
    let startHp;
    const resolvedAfter = after || { kind: 'event' };
    if (enemyId === '__instructor__' && resolvedAfter.kind === 'training') {
      actor = makeTrainingActor(state);
      enemyName = actor.name;
      enemyRank = '训练对手';
      enemyStage = state.world.stage;
      startHp = maxHp(actor);
    } else {
      const def = ENEMIES[enemyId];
      if (!def) return null;
      actor = makeEnemyActor(def);
      enemyName = def.name;
      enemyRank = def.rank;
      enemyStage = def.stage;
      startHp = def.hp;
    }
    return {
      enemyId: enemyId,
      enemyName: enemyName,
      enemyRank: enemyRank,
      enemyStage: enemyStage,
      enemyActor: actor,
      enemyHp: startHp,
      enemyMaxHp: startHp,
      phase: 'fighting',
      round: 1,
      after: resolvedAfter,
      rewards: null,
      actions: [],
      lastAction: null,
      enemyPlan: [],
      buffs: {
        player: { parry: false, counterStanceTurns: 0, immovableTurns: 0 },
        enemy: { parry: false, counterStanceTurns: 0, immovableTurns: 0 }
      },
      tempAgi: { player: 0, enemy: 0 },
      stunTurns: { player: 0, enemy: 0 },
      cooldowns: { player: {}, enemy: {} },
      usedActive: { player: 0, enemy: 0 },
      usedItems: { player: 0, enemy: 0 },
      disabledCorrections: { player: {}, enemy: {} },
      stunned: { player: false, enemy: false },
      insightRevealedRound: 0,
      training: resolvedAfter.kind === 'training'
    };
  }

  function startCombat(state, enemyId, after) {
    const combat = createCombat(state, enemyId, after);
    if (!combat) return { ok: false, message: '找不到敌人。' };
    state.combat = combat;
    state.result = null;
    state.screen = 'combat';
    state.rollPanel = null;
    if (combat.after.kind !== 'event') state.activeEvent = null;
    combat.enemyPlan = planEnemyTurn(state);
    addHistory(state, '战斗开始：' + combat.enemyName + '。' + (combat.enemyActor.intro || ''), 'bad');
    return { ok: true };
  }

  function executeSkillEffect(state, side, skillId, lvl) {
    const c = state.combat;
    const def = SKILLS[skillId];
    const target = combatOther(side);
    const action = {
      side: side,
      actorName: combatName(state, side),
      targetName: combatName(state, target),
      skillId: skillId,
      skillName: def.name,
      level: lvl,
      kind: 'buff',
      notes: [],
      strikes: [],
      totalDamage: 0,
      hpBefore: { player: state.player.hp, enemy: c.enemyHp }
    };

    function strikeOnce(opts) {
      const strike = resolveStrike(state, side, target, opts);
      action.strikes.push(strike);
      action.totalDamage += (strike.dealt || 0);
      return strike;
    }

    if (skillId === 'slash' || skillId === 'deadly_strike' || skillId === 'charge' || skillId === 'quick_slash') {
      action.kind = 'attack';
      const coeff = def.coeff ? def.coeff[Math.min(lvl, def.coeff.length) - 1] : 1;
      if (skillId === 'quick_slash') {
        const maxHits = def.maxHits || 4;
        for (let i = 0; i < maxHits && c.phase === 'fighting'; i += 1) {
          const strike = strikeOnce({ skillId: skillId, coeff: coeff });
          if (!strike.hit || strike.finalDamage <= 0 || strike.counter) break;
        }
      } else {
        const opts = { skillId: skillId, coeff: coeff };
        if (skillId === 'deadly_strike') {
          opts.doubleHit = true;
          opts.doubleDamage = true;
        }
        if (skillId === 'charge') {
          opts.stun = true;
          opts.stunTurns = def.stunTurns || 1;
        }
        strikeOnce(opts);
      }
      if (action.strikes.some(function (s) { return s.counter; })) {
        action.notes.push('对手的反击姿态挡下了这次攻击并反击。');
      }
    } else if (skillId === 'parry') {
      c.buffs[side].parry = true;
      action.notes.push('进入招架：本回合受到攻击时以耐力抵挡命中、以力量减伤。');
    } else if (skillId === 'counter_stance') {
      c.buffs[side].counterStanceTurns = def.values[Math.min(lvl, def.values.length) - 1] || 1;
      action.notes.push('进入反击姿态：' + c.buffs[side].counterStanceTurns + ' 回合内，招架会格挡并反击。');
    } else if (skillId === 'immovable') {
      c.buffs[side].immovableTurns = def.invulnerableTurns || 3;
      action.notes.push('不动如山：接下来 ' + c.buffs[side].immovableTurns + ' 回合不会受到伤害。');
    } else if (skillId === 'emergency_heal') {
      const pct = def.healPct[Math.min(lvl, def.healPct.length) - 1] || 0.6;
      const amount = floorNum(combatMax(state, side) * pct);
      const before = combatHp(state, side);
      setCombatHp(state, side, before + amount);
      action.kind = 'heal';
      action.healAmount = combatHp(state, side) - before;
      action.notes.push('紧急疗伤：回复 ' + action.healAmount + ' HP（最大生命的 ' + Math.round(pct * 100) + '%）。');
    } else if (skillId === 'insight') {
      c.insightRevealedRound = c.round;
      action.kind = 'insight';
      action.plan = c.enemyPlan.slice();
      action.notes.push('看破：看到对手本回合的打算。');
    } else if (skillId === 'taunt') {
      const selfRoll = combatRoll(state, side, 'int');
      const targetRoll = combatRoll(state, target, 'int');
      action.kind = 'debuff';
      action.rolls = { self: selfRoll, target: targetRoll };
      if (targetRoll.total > selfRoll.total) {
        const candidates = correctionCandidates(state, target);
        if (candidates.length) {
          const key = candidates[Math.floor(rand01() * candidates.length)];
          c.disabledCorrections[target][key] = def.debuffTurns || 3;
          action.debuff = { attrKey: key, attrName: ATTR_BY_KEY[key] ? ATTR_BY_KEY[key].name : key, turns: def.debuffTurns || 3 };
          action.notes.push('嘲讽成功：对手的' + action.debuff.attrName + '补正失效 ' + action.debuff.turns + ' 回合。');
        } else {
          action.notes.push('嘲讽成功，但对手已经没有可失效的属性补正。');
        }
      } else {
        action.notes.push('嘲讽失败：对手的智力判定没有高过你。');
      }
    } else {
      action.notes.push('这个技能还没有实现效果。');
    }
    action.hpAfter = { player: state.player.hp, enemy: c.enemyHp };
    checkCombatOutcome(state);
    action.summary = summarizeAction(action);
    addHistory(state, action.summary, side === 'player' ? 'neutral' : 'bad');
    return action;
  }

  function useSkillForSide(state, side, skillId) {
    const check = skillUsableForSide(state, side, skillId);
    if (!check.ok) return { ok: false, message: check.reason };
    const c = state.combat;
    const actor = combatActor(state, side);
    const def = SKILLS[skillId];
    const lvl = skillLevel(actor, skillId);
    const cooldown = def.cooldown[Math.min(lvl, def.cooldown.length) - 1] || 0;
    c.cooldowns[side][skillId] = c.round + cooldown + 1;
    c.usedActive[side] += 1;
    const action = executeSkillEffect(state, side, skillId, lvl);
    c.actions.push(action);
    if (c.actions.length > 40) c.actions.shift();
    c.lastAction = action;
    state.rollPanel = { kind: 'combat', turn: c.round, action: action };
    return { ok: true, action: action };
  }

  function performBasicAttack(state, side) {
    const c = state.combat;
    const target = combatOther(side);
    const action = {
      side: side,
      actorName: combatName(state, side),
      targetName: combatName(state, target),
      skillId: null,
      skillName: '普通攻击',
      level: 1,
      kind: 'attack',
      notes: [],
      strikes: [],
      totalDamage: 0,
      hpBefore: { player: state.player.hp, enemy: c.enemyHp }
    };
    const strike = resolveStrike(state, side, target, { coeff: 1 });
    action.strikes.push(strike);
    action.totalDamage += (strike.dealt || 0);
    action.hpAfter = { player: state.player.hp, enemy: c.enemyHp };
    action.summary = summarizeAction(action);
    c.actions.push(action);
    if (c.actions.length > 40) c.actions.shift();
    c.lastAction = action;
    state.rollPanel = { kind: 'combat', turn: c.round, action: action };
    addHistory(state, action.summary, side === 'player' ? 'neutral' : 'bad');
    return action;
  }

  function useActiveSkill(state, skillId) {
    if (state.screen !== 'combat' || !state.combat || state.combat.phase !== 'fighting') {
      return { ok: false, message: '现在不能使用技能。' };
    }
    const check = skillUsableForSide(state, 'player', skillId);
    if (!check.ok) return { ok: false, message: check.reason };
    const res = useSkillForSide(state, 'player', skillId);
    if (!res.ok) return { ok: false, message: res.message };
    return {
      ok: true,
      action: res.action,
      screen: state.screen,
      phase: state.combat ? state.combat.phase : state.screen,
      message: res.action.summary
    };
  }

  function useCombatItem(state, itemId) {
    if (state.screen !== 'combat' || !state.combat || state.combat.phase !== 'fighting') {
      return { ok: false, message: '现在不能使用物品。' };
    }
    const c = state.combat;
    if (c.stunned.player) return { ok: false, message: '你被眩晕了，这一回合无法行动。' };
    if (c.usedItems.player >= 1) return { ok: false, message: '每回合最多使用一个道具。' };
    const item = ITEMS[itemId];
    if (!item || item.kind !== 'consumable' || !hasItem(state, itemId)) {
      return { ok: false, message: '行囊里没有这个物品。' };
    }
    if (item.effect && item.effect.heal && state.player.hp >= maxHp(state.player)) {
      return { ok: false, message: 'HP 已经是满的。' };
    }
    const action = {
      side: 'player',
      actorName: state.player.name,
      targetName: c.enemyName,
      itemId: itemId,
      itemName: item.name,
      skillId: null,
      skillName: item.name,
      kind: 'item',
      notes: [],
      hpBefore: { player: state.player.hp, enemy: c.enemyHp }
    };
    removeItem(state, itemId, 1);
    if (item.effect && item.effect.heal) {
      const healed = healCombatActor(state, 'player', item.effect.heal);
      action.healAmount = healed;
      action.notes.push('回复 ' + healed + ' 点生命。');
    } else if (item.effect && item.effect.damage) {
      const dealt = damageCombatActor(state, 'enemy', item.effect.damage);
      action.damage = dealt;
      action.notes.push('造成 ' + dealt + ' 点伤害。');
    } else {
      action.notes.push('这个道具在战斗中暂时没有效果。');
    }
    c.usedItems.player += 1;
    action.hpAfter = { player: state.player.hp, enemy: c.enemyHp };
    checkCombatOutcome(state);
    action.summary = summarizeAction(action);
    c.actions.push(action);
    if (c.actions.length > 40) c.actions.shift();
    c.lastAction = action;
    state.rollPanel = { kind: 'combat', turn: c.round, action: action };
    addHistory(state, action.summary, 'neutral');
    return { ok: true, action: action, screen: state.screen, phase: c.phase, message: action.summary };
  }

  function endTurn(state) {
    if (state.screen !== 'combat' || !state.combat || state.combat.phase !== 'fighting') {
      return { ok: false, message: '现在不能结束回合。' };
    }
    const c = state.combat;
    const wasStunned = c.stunned.player;
    if (wasStunned) {
      c.stunTurns.player = Math.max(0, c.stunTurns.player - 1);
      c.stunned.player = false;
      addHistory(state, state.player.name + '被眩晕，跳过了这一回合。', 'bad');
    }
    decrementDisabled(c.disabledCorrections.player);
    startEnemyTurn(state);
    const actions = [];
    if (c.phase === 'fighting') {
      if (c.stunned.enemy) {
        c.stunTurns.enemy = Math.max(0, c.stunTurns.enemy - 1);
        c.stunned.enemy = false;
        addHistory(state, c.enemyName + '被眩晕，无法行动。', 'good');
      } else {
        const plan = c.enemyPlan || [];
        for (let i = 0; i < plan.length; i += 1) {
          if (c.phase !== 'fighting') break;
          const step = plan[i];
          if (step.kind === 'skill') {
            const res = useSkillForSide(state, 'enemy', step.skillId);
            if (res.ok) actions.push(res.action);
          } else if (step.kind === 'basic') {
            actions.push(performBasicAttack(state, 'enemy'));
          }
        }
      }
      decrementDisabled(c.disabledCorrections.enemy);
    }
    if (c.phase === 'fighting') {
      c.round += 1;
      startPlayerTurn(state);
    }
    return {
      ok: true,
      actions: actions,
      screen: state.screen,
      phase: c.phase,
      message: actions.length ? actions[actions.length - 1].summary : (wasStunned ? '你被眩晕，跳过了回合。' : '你选择结束回合。')
    };
  }

  function canFleeCombat(state) {
    const c = state.combat;
    return !!(state.screen === 'combat' && c && c.phase === 'fighting' && !c.training && !c.stunned.player && c.round >= 3);
  }

  // 镜像双方可能都无法击穿对方的防御。认输走原来的对练失败结算。
  function yieldTraining(state) {
    const c = state.combat;
    if (state.screen !== 'combat' || !c || !c.training || c.after.kind !== 'training' || c.phase !== 'fighting') {
      return { ok: false, message: '当前不在对练中。' };
    }
    finishDefeat(state);
    return continueCombat(state);
  }

  function continueCombat(state) {
    if (state.screen !== 'combat' || !state.combat) return { ok: false, message: '现在没有战斗。' };
    const c = state.combat;
    if (c.phase === 'fighting') return { ok: false, message: '战斗还没有结束。' };
    const after = c.after || { kind: 'event' };
    if (after.kind === 'training') {
      state.combat = null;
      state.activeEvent = null;
      state.result = null;
      state.death = null;
      state.screen = 'training';
      addHistory(state, '对练结束，你回到了训练场。', 'system');
      return { ok: true, screen: 'training' };
    }
    if (c.phase === 'defeat') {
      state.combat = null;
      state.activeEvent = null;
      state.result = null;
      state.screen = 'dead';
      addHistory(state, '你倒下了。本局冒险结束。', 'bad');
      return { ok: true, screen: 'dead' };
    }
    const enemyName = c.enemyName || '敌人';
    state.combat = null;
    if (after.kind === 'dev') {
      state.activeEvent = null;
      state.result = null;
      const allowed = ['town', 'guild', 'smith', 'inn', 'shop', 'training', 'explore', 'camp'];
      const back = after.returnScreen || 'town';
      state.screen = allowed.indexOf(back) >= 0 ? back : 'town';
      addHistory(state, '开发者战斗测试结束。', 'system');
      return { ok: true, screen: state.screen };
    }
    if (after.kind === 'event' || after.kind === 'node') {
      finishCurrentNode(state);
      return { ok: true, screen: state.screen };
    }
    if (after.kind === 'camp') {
      state.screen = 'camp';
      addHistory(state, '营地暂时安静了下来。', 'neutral');
      return { ok: true, screen: 'camp' };
    }
    if (after.kind === 'boss') {
      state.activeEvent = null;
      state.result = null;
      state.death = null;
      state.world.run = null;
      state.world.floor = 1;
      state.world.floorStep = 0;
      state.world.campRestUsed = false;
      changeZone(state, 'safe');
      state.screen = 'town';
      addHistory(state, '你击败了' + enemyName + '，带着战利品回到灰灯镇。', 'good');
      addHistory(state, '可以休整、升级、再接任务，然后再次进入地下城。', 'neutral');
      return { ok: true, screen: 'town' };
    }
    state.screen = 'explore';
    return { ok: true, screen: 'explore' };
  }

  function fleeCombat(state) {
    if (state.screen !== 'combat' || !state.combat || state.combat.phase !== 'fighting') {
      return { ok: false, message: '现在没有可以逃跑的战斗。' };
    }
    const c = state.combat;
    if (c.training) {
      return { ok: false, message: '训练场对练不能逃跑，输了也没有惩罚。' };
    }
    if (c.stunned.player) return { ok: false, message: '你被眩晕了，这一回合无法行动。' };
    if (c.round < 3) {
      return { ok: false, message: '战斗经过两个回合后，第 3 回合起才能逃跑。' };
    }

    const p = state.player;
    const goldBefore = p.gold;
    const lostGold = Math.ceil(Math.max(0, goldBefore) / 2);
    p.gold = Math.max(0, goldBefore - lostGold);

    const units = [];
    (p.inventory || []).forEach(function (entry) {
      const qty = Math.max(0, Math.floor(Number(entry.qty) || 0));
      for (let i = 0; i < qty; i += 1) units.push(entry.id);
    });
    const totalUnits = units.length;
    const lostCount = Math.ceil(totalUnits / 2);
    for (let i = units.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand01() * (i + 1));
      const tmp = units[i];
      units[i] = units[j];
      units[j] = tmp;
    }
    const lostById = {};
    units.slice(0, lostCount).forEach(function (id) {
      lostById[id] = (lostById[id] || 0) + 1;
    });
    const lostItems = [];
    (p.inventory || []).slice().forEach(function (entry) {
      const qty = lostById[entry.id];
      if (!qty) return;
      removeItem(state, entry.id, qty);
      delete lostById[entry.id];
      const item = ITEMS[entry.id];
      lostItems.push({ id: entry.id, name: item ? item.name : entry.id, qty: qty });
    });
    Object.keys(lostById).forEach(function (id) {
      const qty = lostById[id];
      removeItem(state, id, qty);
      const item = ITEMS[id];
      lostItems.push({ id: id, name: item ? item.name : id, qty: qty });
    });

    state.combat = null;
    state.activeEvent = null;
    state.result = null;
    state.death = null;
    state.world.run = null;
    state.world.floor = 1;
    state.world.floorStep = 0;
    state.world.campRestUsed = false;
    changeZone(state, 'safe');
    state.screen = 'town';

    const lostNames = lostItems.length
      ? lostItems.map(function (item) { return item.name + ' ×' + item.qty; }).join('、')
      : '无';
    const message = '逃跑成功，你回到了灰灯镇。丢失金币 ' + lostGold + '（' + goldBefore + ' → ' + p.gold + '），丢失物品：' + lostNames + '。';
    addHistory(state, message, 'bad');
    return {
      ok: true,
      screen: 'town',
      message: message,
      lostGold: lostGold,
      goldBefore: goldBefore,
      goldAfter: p.gold,
      lostItems: lostItems,
      lostCount: lostCount
    };
  }


  /* ---------------- 城镇、子界面与地下城流转 ---------------- */

  function openInn(state) {
    if (state.screen !== 'town') return { ok: false };
    state.screen = 'inn';
    return { ok: true };
  }
  function openShop(state) {
    if (state.screen !== 'town') return { ok: false };
    ensureShopStock(state);
    state.screen = 'shop';
    return { ok: true };
  }
  function openGuild(state) {
    if (state.screen !== 'town') return { ok: false };
    state.screen = 'guild';
    return { ok: true };
  }
  function openSmith(state) {
    if (state.screen !== 'town') return { ok: false };
    state.screen = 'smith';
    return { ok: true };
  }
  function openTraining(state) {
    if (state.screen !== 'town') return { ok: false };
    state.screen = 'training';
    return { ok: true };
  }
  function practiceBlocker(player) {
    // 教官照搬当前技能，双方均无法直接造成伤害时，对练永远不会结束。
    if (!player.skills.active.some(function (id) { return id && SKILLS[id].coeff; })) {
      return '请先装备「挥砍」等能直接造成伤害的技能。';
    }
    if (player.gold < TRAINING.practiceCost) return '金币不够，对练需要 ' + TRAINING.practiceCost + ' 金币。';
    return '';
  }
  function startTrainingBattle(state) {
    if (state.screen !== 'training') return { ok: false, message: '现在不在训练场。' };
    const reason = practiceBlocker(state.player);
    if (reason) return { ok: false, message: reason };
    const oldGold = state.player.gold;
    const res = startCombat(state, '__instructor__', { kind: 'training' });
    if (!res.ok) return res;
    state.player.gold -= TRAINING.practiceCost;
    addHistory(state, '训练场：花费 ' + TRAINING.practiceCost + ' 金币，与' + TRAINING.instructorName + '对练。', 'system');
    return { ok: true, screen: 'combat', gold: oldGold - state.player.gold };
  }
  function leaveTownSubscreen(state) {
    if (['inn', 'shop', 'guild', 'smith', 'training'].indexOf(state.screen) < 0) return { ok: false };
    state.screen = 'town';
    return { ok: true };
  }

  function restAtInn(state, direction) {
    if (state.screen !== 'inn') return { ok: false, message: '现在不在旅店。' };
    if (state.player.gold < CONSTANTS.INN_COST) return { ok: false, message: '金币不够住店。' };
    const dir = direction === -1 ? -1 : 1;
    const oldGold = state.player.gold;
    state.player.gold -= CONSTANTS.INN_COST;
    const oldHp = state.player.hp;
    state.player.hp = maxHp(state.player);
    const oldMood = state.player.mood;
    const moodDelta = changeMood(state, dir * CONSTANTS.INN_MOOD_DELTA);
    state.world.day += 1;
    addHistory(state, '你在旅店睡了一夜（第 ' + state.world.day + ' 天）：金币 ' + oldGold + ' → ' + state.player.gold + '，HP ' + oldHp + ' → ' + state.player.hp + '，心情 ' + signed(moodDelta) + '（' + oldMood + ' → ' + state.player.mood + '，' + moodLabel(state.player.mood) + '）', 'good');
    return { ok: true, moodDelta: moodDelta, screen: 'inn', day: state.world.day };
  }

  function enterDungeon(state, stage) {
    if (state.screen !== 'town') return { ok: false, message: '现在不能进入地下城。' };
    const st = Number(stage) || 1;
    const d = DUNGEONS[st];
    if (!d) return { ok: false, message: '找不到这个地下城。' };
    if (state.world.star < d.starRequired) {
      return { ok: false, message: '你还没有获得进入这里的资格。' };
    }
    state.world.stage = st;
    state.world.floor = 1;
    state.world.floorStep = 0;
    state.world.campRestUsed = false;
    state.world.run = buildFloorRun(state, st, 1);
    state.activeEvent = null;
    state.result = null;
    state.combat = null;
    state.death = null;
    changeZone(state, 'danger');
    state.screen = 'explore';
    addHistory(state, '你举着油灯走进' + d.name + '。', 'neutral');
    return { ok: true, stage: st };
  }

  function returnToTown(state) {
    if (state.screen !== 'explore' && state.screen !== 'camp') return { ok: false, message: '现在不能回城。' };
    state.activeEvent = null;
    state.result = null;
    state.combat = null;
    state.death = null;
    state.world.run = null;
    state.world.floor = 1;
    state.world.floorStep = 0;
    state.world.campRestUsed = false;
    changeZone(state, 'safe');
    state.screen = 'town';
    addHistory(state, '你沿着原路回到灰灯镇。', 'neutral');
    return { ok: true };
  }

  function leaveCamp(state) {
    if (state.screen !== 'camp') return { ok: false, message: '现在不在营地。' };
    changeZone(state, 'danger');
    state.screen = 'explore';
    addHistory(state, '你离开营地，继续向地下城深处走去。', 'neutral');
    return { ok: true, screen: 'explore' };
  }

  function campRest(state, direction) {
    if (state.screen !== 'camp') return { ok: false, message: '现在不在营地。' };
    if (state.world.campRestUsed) return { ok: false, message: '这一次到访已经调整过心情了。' };
    const dir = direction === -1 ? -1 : 1;
    const oldMood = state.player.mood;
    const applied = changeMood(state, dir * CONSTANTS.CAMP_MOOD_DELTA);
    state.world.campRestUsed = true;
    addHistory(state, '你在营地歇了一会儿：心情 ' + signed(applied) + '（' + oldMood + ' → ' + state.player.mood + '，' + moodLabel(state.player.mood) + '）', 'neutral');
    const die = rollD10();
    const ambush = die <= CONSTANTS.CAMP_AMBUSH_DIE_MAX;
    const risk = {
      kind: 'risk',
      title: '营地遇袭风险',
      die: die,
      threshold: CONSTANTS.CAMP_AMBUSH_DIE_MAX,
      ambush: ambush
    };
    state.rollPanel = risk;
    if (ambush) {
      const d = DUNGEONS[state.world.stage];
      const pool = d && d.enemyPool ? d.enemyPool : [];
      const enemyId = pool.length ? pool[Math.floor(rand01() * pool.length)] : (d ? d.eliteId : null);
      const def = enemyId ? ENEMIES[enemyId] : null;
      addHistory(state, '营地遇袭：d10=' + die + ' ≤ ' + CONSTANTS.CAMP_AMBUSH_DIE_MAX + '，' + (def ? def.name : '敌人') + '摸了过来！', 'bad');
      if (enemyId) {
        startCombat(state, enemyId, { kind: 'camp' });
        state.rollPanel = risk;
      }
    } else {
      addHistory(state, '营地风险掷骰：d10=' + die + ' > ' + CONSTANTS.CAMP_AMBUSH_DIE_MAX + '，这一夜暂时安静。', 'good');
    }
    return { ok: true, ambush: ambush, die: die, moodDelta: applied };
  }

  /* ---------------- 管理操作 ---------------- */

  function canSaveManual(state) { return state.screen === 'town'; }
  function canManageEquipment(state) { return MANAGE_SCREENS.indexOf(state.screen) >= 0; }
  function canSpendAttributes(state) { return MANAGE_SCREENS.indexOf(state.screen) >= 0; }
  function canRankUp(state) { return state.screen === 'town'; }
  function canUsePotion(state) { return MANAGE_SCREENS.indexOf(state.screen) >= 0; }

  function equipItem(state, itemId) {
    if (!canManageEquipment(state)) return { ok: false, message: '现在不能整理装备。' };
    const item = ITEMS[itemId];
    if (!item || item.kind !== 'equipment') return { ok: false, message: '这个物品不能装备。' };
    if (!hasItem(state, itemId)) return { ok: false, message: '背包里没有这件装备。' };
    const p = state.player;
    const slotKeys = Object.keys(EQUIP_SLOTS);
    const slot = slotKeys.filter(function (key) { return !p.equipment[key]; })[0];
    if (!slot) return { ok: false, message: '五个装备栏都满了，请先卸下一件装备。' };
    const oldMax = maxHp(p);
    const hpBefore = p.hp;
    removeItem(state, itemId, 1);
    p.equipment[slot] = itemId;
    const newMax = maxHp(p);
    if (state.world.zone === 'safe' && newMax > oldMax) {
      p.hp = Math.min(newMax, p.hp + (newMax - oldMax));
    } else {
      p.hp = Math.min(p.hp, newMax);
    }
    addHistory(state, '装备：' + item.name + '。HP ' + hpBefore + ' → ' + p.hp + '（上限 ' + oldMax + ' → ' + newMax + '）', 'system');
    return { ok: true, slot: slot, oldMax: oldMax, newMax: newMax, hpBefore: hpBefore, hpAfter: p.hp };
  }

  function unequipItem(state, slot) {
    if (!canManageEquipment(state)) return { ok: false, message: '现在不能整理装备。' };
    if (!EQUIP_SLOTS[slot]) return { ok: false, message: '没有这个装备栏。' };
    const p = state.player;
    const id = p.equipment[slot];
    if (!id) return { ok: false, message: '这个装备栏是空的。' };
    const item = ITEMS[id];
    const oldMax = maxHp(p);
    const hpBefore = p.hp;
    p.equipment[slot] = null;
    addItem(state, id, 1);
    const newMax = maxHp(p);
    p.hp = Math.min(p.hp, newMax);
    addHistory(state, '卸下：' + (item ? item.name : id) + '。HP ' + hpBefore + ' → ' + p.hp + '（上限 ' + oldMax + ' → ' + newMax + '）', 'system');
    return { ok: true, oldMax: oldMax, newMax: newMax, hpBefore: hpBefore, hpAfter: p.hp };
  }

  function usePotion(state, itemId) {
    if (!canUsePotion(state)) return { ok: false, message: '现在不能使用物品。' };
    const item = ITEMS[itemId];
    if (!item || item.kind !== 'consumable' || !hasItem(state, itemId)) return { ok: false, message: '背包里没有这个物品。' };
    if (state.player.hp >= maxHp(state.player)) return { ok: false, message: 'HP 已经是满的。' };
    if (item.effect && item.effect.heal) {
      const old = state.player.hp;
      removeItem(state, itemId, 1);
      state.player.hp = Math.min(maxHp(state.player), state.player.hp + item.effect.heal);
      addHistory(state, '使用' + item.name + '：HP ' + old + ' → ' + state.player.hp + '。', 'good');
      return { ok: true, message: '恢复了 ' + (state.player.hp - old) + ' 点 HP。' };
    }
    return { ok: false, message: '这个物品暂时用不了。' };
  }

  function allocateAttribute(state, key) {
    if (!canSpendAttributes(state)) return { ok: false, message: '现在不能分配属性点。' };
    if (key === 'cha' || key === 'luck') return { ok: false, message: '魅力与幸运不能通过升级加点提升。' };
    const p = state.player;
    if (!p.attrs[key]) return { ok: false, message: '没有这个属性。' };
    if (p.unspentAttr <= 0) return { ok: false, message: '没有可分配的属性点。' };
    if (p.attrs[key].points >= CONSTANTS.MAX_ATTR_POINTS) {
      return { ok: false, message: '不升阶时，属性点最多到 ' + CONSTANTS.MAX_ATTR_POINTS + '。' };
    }
    p.attrs[key].points += 1;
    p.unspentAttr -= 1;
    p.hp = Math.min(p.hp, maxHp(p));
    addHistory(state, '属性点 +1：' + ATTR_BY_KEY[key].name + '点 ' + (p.attrs[key].points - 1) + ' → ' + p.attrs[key].points + '。', 'system');
    return { ok: true };
  }

  function rankUp(state, key) {
    if (!canRankUp(state)) return { ok: false, message: '升阶只能在安全区（城镇）进行。' };
    if (key === 'cha' || key === 'luck') return { ok: false, message: '魅力与幸运不能通过升阶提升。' };
    const p = state.player;
    const stat = p.attrs[key];
    if (!stat) return { ok: false, message: '没有这个属性。' };
    if (stat.tier >= CONSTANTS.MAX_ATTR_TIER) {
      return { ok: false, message: '属性阶数最高到 ' + CONSTANTS.MAX_ATTR_TIER + ' 阶。' };
    }
    if (stat.points < 5) return { ok: false, message: '属性点达到 5 才能升阶。' };
    const oldMax = maxHp(p);
    stat.tier += 1;
    stat.points = Math.max(1, stat.points - 5);
    const newMax = maxHp(p);
    p.hp = Math.min(p.hp, newMax);
    addHistory(state, '升阶：' + ATTR_BY_KEY[key].name + ' ' + (stat.tier - 1) + '阶 → ' + stat.tier + '阶，点数 → ' + stat.points + '。', 'system');
    return { ok: true, oldMax: oldMax, newMax: newMax };
  }

  /* ---------------- 技能与训练场 ---------------- */

  function canEditSkillSlots(state) {
    return !!(state && SKILL_EDIT_SCREENS.indexOf(state.screen) >= 0);
  }

  function skillSpentPoints(player) {
    let spent = 0;
    Object.keys((player.skills && player.skills.levels) || {}).forEach(function (id) {
      const level = Math.max(0, Math.trunc(Number(player.skills.levels[id]) || 0));
      spent += Math.max(0, level - (id === 'slash' ? 1 : 0));
    });
    return spent;
  }

  function attributeSpentPoints(player) {
    ensureBaseAttrs(player);
    let spent = 0;
    ['str', 'int', 'agi', 'end'].forEach(function (key) {
      const cur = player.attrs[key];
      const base = player.baseAttrs[key];
      spent += Math.max(0, (cur.tier - base.tier) * 5 + (cur.points - base.points));
    });
    // 恰好 5 点升阶后会保留 1 点。该保底点不能再洗成可分配点数。
    const earned = (player.level - CLASSES.warrior.starting.level) * 3;
    return Math.min(spent, Math.max(0, earned - player.unspentAttr));
  }

  function getSkillView(state) {
    const p = state.player;
    ensureSkills(p, state.world.star);
    const training = state.screen === 'training';
    const reason = training ? practiceBlocker(p) : '';
    return {
      star: state.world.star,
      unspentSkill: p.unspentSkill,
      activeCap: activeSlotCapacity(state.world.star),
      passiveCap: passiveSlotCapacity(state.world.star),
      active: p.skills.active.slice(),
      passive: p.skills.passive.slice(),
      editable: canEditSkillSlots(state),
      training: training,
      canPractice: training && !reason,
      practiceReason: reason,
      practiceCost: TRAINING.practiceCost,
      skillResetCost: TRAINING.skillResetCost,
      attrResetCost: TRAINING.attrResetCost,
      canResetSkills: training && p.gold >= TRAINING.skillResetCost && skillSpentPoints(p) > 0,
      canResetAttributes: training && p.gold >= TRAINING.attrResetCost && attributeSpentPoints(p) > 0,
      columns: SKILL_COLUMNS.map(function (column) {
        return {
          key: column.key,
          label: column.label,
          hint: column.hint,
          skills: Object.keys(SKILLS).filter(function (id) {
            return SKILLS[id].column === column.key;
          }).map(function (id) {
            const def = SKILLS[id];
            const level = skillLevel(p, id);
            const slots = def.type === 'active' ? p.skills.active : p.skills.passive;
            return {
              id: def.id,
              name: def.name,
              type: def.type,
              column: def.column,
              star: def.star,
              description: def.description,
              cooldown: def.cooldown || null,
              level: level,
              maxLevel: MAX_SKILL_LEVEL,
              learned: level > 0,
              equipped: slots.indexOf(id) >= 0,
              starLocked: def.star > state.world.star,
              canLearn: training && level === 0 && def.star <= state.world.star && p.unspentSkill > 0,
              canUpgrade: training && level >= 1 && level < MAX_SKILL_LEVEL && def.star <= state.world.star && p.unspentSkill > 0
            };
          })
        };
      })
    };
  }

  function learnSkill(state, skillId) {
    if (state.screen !== 'training') return { ok: false, message: '技能只能在训练场学习或升级。' };
    const p = state.player;
    ensureSkills(p, state.world.star);
    const def = SKILLS[skillId];
    if (!def) return { ok: false, message: '没有这个技能。' };
    if (def.star > state.world.star) {
      return { ok: false, message: '需要达到' + (STAR_LABELS[def.star] || def.star + '星') + '才能学习。' };
    }
    const level = skillLevel(p, skillId);
    if (level >= MAX_SKILL_LEVEL) return { ok: false, message: '这个技能已经满级。' };
    if (p.unspentSkill <= 0) return { ok: false, message: '没有可用的技能点。' };
    p.unspentSkill -= 1;
    p.skills.levels[skillId] = level + 1;
    let equipped = false;
    if (level === 0) {
      const slots = def.type === 'active' ? p.skills.active : p.skills.passive;
      const empty = slots.indexOf(null);
      if (empty >= 0) {
        slots[empty] = skillId;
        equipped = true;
      }
    }
    const label = level === 0 ? '学会' : '升到 Lv.' + (level + 1);
    addHistory(state, '训练场：' + def.name + ' ' + label + '。', 'good');
    return { ok: true, skillId: skillId, level: level + 1, equipped: equipped, message: def.name + ' ' + label + '。' };
  }

  function setSkillSlot(state, type, index, skillId) {
    if (!canEditSkillSlots(state)) return { ok: false, message: '只能在城镇安全区或中立营地整理技能槽。' };
    if (type !== 'active' && type !== 'passive') return { ok: false, message: '没有这种技能槽。' };
    const p = state.player;
    ensureSkills(p, state.world.star);
    const slots = p.skills[type];
    const idx = Math.trunc(Number(index));
    if (!Number.isFinite(idx) || idx < 0 || idx >= slots.length) return { ok: false, message: '没有这个技能槽。' };
    if (!skillId) {
      if (!slots[idx]) return { ok: true, message: '这个槽位已经是空的。' };
      const oldId = slots[idx];
      slots[idx] = null;
      p.hp = Math.min(p.hp, maxHp(p));
      addHistory(state, '技能槽调整：卸下' + (SKILLS[oldId] ? SKILLS[oldId].name : '技能') + '。', 'system');
      return { ok: true, message: '已卸下。' };
    }
    const def = SKILLS[skillId];
    if (!def || def.type !== type) return { ok: false, message: '这个技能不能放进这种槽位。' };
    if (skillLevel(p, skillId) < 1) return { ok: false, message: '还没有学会这个技能。' };
    if (def.star > state.world.star) return { ok: false, message: '星级不足。' };
    const existing = slots.indexOf(skillId);
    if (existing === idx) return { ok: true, message: '技能已经在这个槽位。' };
    if (existing >= 0) {
      const old = slots[idx];
      slots[idx] = skillId;
      slots[existing] = old;
      addHistory(state, '技能槽调整：' + def.name + '与另一个槽位互换。', 'system');
    } else {
      slots[idx] = skillId;
      addHistory(state, '技能槽调整：装上' + def.name + '。', 'system');
    }
    p.hp = Math.min(p.hp, maxHp(p));
    return { ok: true, message: '技能槽已更新。' };
  }

  function resetSkills(state) {
    if (state.screen !== 'training') return { ok: false, message: '技能洗点只能在训练场进行。' };
    const p = state.player;
    ensureSkills(p, state.world.star);
    const spent = skillSpentPoints(p);
    if (spent <= 0) return { ok: false, message: '没有需要洗掉的技能点。' };
    if (p.gold < TRAINING.skillResetCost) return { ok: false, message: '金币不够，技能洗点需要 ' + TRAINING.skillResetCost + ' 金币。' };
    p.gold -= TRAINING.skillResetCost;
    p.unspentSkill += spent;
    p.skills = defaultSkills(state.world.star);
    p.hp = Math.min(p.hp, maxHp(p));
    addHistory(state, '训练场：花费 ' + TRAINING.skillResetCost + ' 金币，技能点已洗回。', 'system');
    return { ok: true, message: '已洗掉技能，返还 ' + spent + ' 点技能点。', refunded: spent };
  }

  function resetAttributes(state) {
    if (state.screen !== 'training') return { ok: false, message: '属性洗点只能在训练场进行。' };
    const p = state.player;
    ensureBaseAttrs(p);
    const spent = attributeSpentPoints(p);
    if (spent <= 0) return { ok: false, message: '没有需要洗掉的属性点。' };
    if (p.gold < TRAINING.attrResetCost) return { ok: false, message: '金币不够，属性洗点需要 ' + TRAINING.attrResetCost + ' 金币。' };
    ['str', 'int', 'agi', 'end'].forEach(function (key) {
      p.attrs[key] = { tier: p.baseAttrs[key].tier, points: p.baseAttrs[key].points };
    });
    p.unspentAttr += spent;
    p.hp = Math.min(p.hp, maxHp(p));
    p.gold -= TRAINING.attrResetCost;
    addHistory(state, '训练场：花费 ' + TRAINING.attrResetCost + ' 金币，属性点已洗回。', 'system');
    return { ok: true, message: '已洗掉属性，返还 ' + spent + ' 点属性点。', refunded: spent };
  }

  /* ---------------- 开发者模式 ---------------- */

  function devAdjustXp(state, delta) {
    const p = state.player;
    const amount = Math.trunc(Number(delta) || 0);
    if (!amount) return { ok: false, message: '经验没有变化。' };
    if (amount > 0) addXp(state, amount);
    else p.xp = Math.max(0, p.xp + amount);
    const next = xpNeedForLevel(p.level);
    addHistory(state, '开发者模式：经验 ' + signed(amount) + '，当前 Lv.' + p.level + '（' + p.xp + (next === null ? '，已满级' : ' / ' + next) + '）。', 'system');
    return { ok: true, level: p.level, xp: p.xp };
  }

  function devSetLevel(state, level) {
    const p = state.player;
    const value = Number(level);
    if (!Number.isFinite(value)) return { ok: false, message: '请输入正确的等级。' };
    const next = clamp(Math.trunc(value), 1, CONSTANTS.MAX_LEVEL);
    p.level = next;
    p.xp = 0;
    p.hp = Math.min(p.hp, maxHp(p));
    addHistory(state, '开发者模式：等级设为 Lv.' + next + '。', 'system');
    return { ok: true, level: next };
  }

  function devAdjustAttribute(state, key, part, delta) {
    const p = state.player;
    const stat = p.attrs[key];
    if (!stat) return { ok: false, message: '没有这个属性。' };
    const amount = Math.trunc(Number(delta) || 0);
    if (!amount) return { ok: false, message: '属性没有变化。' };
    if (part === 'tier') stat.tier = clamp(stat.tier + amount, 1, 99);
    else if (part === 'points') stat.points = clamp(stat.points + amount, 0, 99);
    else return { ok: false, message: '只能调整阶或点。' };
    p.hp = Math.min(p.hp, maxHp(p));
    addHistory(state, '开发者模式：' + ATTR_BY_KEY[key].name + ' → ' + stat.tier + ' 阶 ' + stat.points + ' 点。', 'system');
    return { ok: true, tier: stat.tier, points: stat.points };
  }

  function devHeal(state) {
    state.player.hp = maxHp(state.player);
    addHistory(state, '开发者模式：生命回满。', 'system');
    return { ok: true, message: '生命已回满。' };
  }

  function devAddGear(state, slot, attrKey, bonusValue, qty) {
    if (!GEAR_SLOT_LABELS[slot]) return { ok: false, message: '没有这种装备类型。' };
    if (!ATTR_BY_KEY[attrKey]) return { ok: false, message: '没有这个属性。' };
    const bonus = Math.trunc(Number(bonusValue));
    if (!(bonus >= 1 && bonus <= CONSTANTS.MAX_GEAR_BONUS)) {
      return { ok: false, message: '加成必须在 1 到 ' + CONSTANTS.MAX_GEAR_BONUS + ' 之间。' };
    }
    const itemId = 'gear_' + slot + '_' + attrKey + '_' + bonus + '_0';
    if (!ITEMS[itemId]) return { ok: false, message: '找不到这件装备。' };
    const amount = clamp(Math.trunc(Number(qty) || 1), 1, 99);
    addItem(state, itemId, amount);
    addHistory(state, '开发者模式：获得 ' + ITEMS[itemId].name + ' ×' + amount + '。', 'system');
    return { ok: true, itemId: itemId, qty: amount };
  }

  function devRemoveItem(state, itemId, qty) {
    if (!ITEMS[itemId]) return { ok: false, message: '找不到这个物品。' };
    const amount = clamp(Math.trunc(Number(qty) || 1), 1, 99);
    if (!removeItem(state, itemId, amount)) return { ok: false, message: '行囊里没有足够的物品。' };
    return { ok: true };
  }

  function devEnterFloor(state, stage, floor) {
    if (state.screen === 'combat') return { ok: false, message: '战斗中不能传送。' };
    const s = Math.trunc(Number(stage));
    const f = Math.trunc(Number(floor));
    const d = DUNGEONS[s];
    if (!d || !d.floors[f - 1]) return { ok: false, message: '没有这个地下城或楼层。' };
    state.world.stage = s;
    state.world.floor = f;
    state.world.floorStep = 0;
    state.world.campRestUsed = false;
    state.world.run = buildFloorRun(state, s, f);
    state.activeEvent = null;
    state.result = null;
    state.death = null;
    state.combat = null;
    if (state.world.zone !== 'danger') changeZone(state, 'danger');
    state.screen = 'explore';
    addHistory(state, '开发者模式：传送到' + d.name + '第 ' + f + ' 层。', 'system');
    return { ok: true };
  }

  function devStartBattle(state, enemyId) {
    const def = ENEMIES[enemyId];
    if (!def) return { ok: false, message: '找不到敌人。' };
    const allowed = ['town', 'guild', 'smith', 'inn', 'shop', 'training', 'explore', 'camp'];
    const back = state.screen;
    if (allowed.indexOf(back) < 0) return { ok: false, message: '当前场景不能开始测试战斗。' };
    state.activeEvent = null;
    state.result = null;
    state.death = null;
    const res = startCombat(state, enemyId, { kind: 'dev', returnScreen: back });
    if (!res.ok) return res;
    addHistory(state, '开发者模式：开始测试战斗（' + def.name + '）。', 'system');
    return { ok: true };
  }

  return {
    VERSION: 4,
    MAX_ACTIVE_PER_TURN,
    ATTRIBUTES, MOOD_BANDS, ZONES, EQUIP_SLOTS, GEAR_SLOT_LABELS, STAR_LABELS, CLASSES, ITEMS,
    GEAR_CATALOG, GEAR_BY_BONUS, ENEMIES, EVENTS, DUNGEONS, GUILD_QUESTS,
    POTION_TIERS, XP_TABLE, CHECK_CHARMS, CONSTANTS,
    setRng, rollD10, rollRange, rollAttribute, bandFromTotal, bandLabel, describeBands,
    getMoodBand, moodLabel, getCorrections, correctionFor, equipmentBonus, maxHp,
    getAttrInfo, getAttributesView, getXpInfo, xpNeedForLevel, addXp,
    newGame, isValidState, normalizeState, renamePlayer,
    getDungeonChoices, getFloorPlan, getCurrentNode,
    getGuildView, getQuestStatus, getQuestById, acceptQuest, submitQuest,
    getShopStock, ensureShopStock, getShopPrice, getSellPrice, buyItem, sellItem,
    getForgeCandidates, getForgePreview, forgeItems,
    startNextEvent, previewOption, optionRequirementsMet, optionRequirementText,
    chooseOption, continueResult, finishEvent,
    resolveAttack, resolveStrike, startCombat, useActiveSkill, useCombatItem, endTurn,
    canFleeCombat, fleeCombat, continueCombat,
    openInn, openShop, openGuild, openSmith, openTraining, leaveTownSubscreen, restAtInn,
    startTrainingBattle, yieldTraining,
    canSaveManual, canManageEquipment, canSpendAttributes, canRankUp, canUsePotion,
    equipItem, unequipItem, usePotion, allocateAttribute, rankUp,
    getSkillView, learnSkill, setSkillSlot, resetSkills, resetAttributes, canEditSkillSlots,
    enterDungeon, returnToTown, leaveCamp, campRest, canEnterBossRoom,
    devAdjustXp, devSetLevel, devAdjustAttribute, devHeal, devAddGear, devRemoveItem,
    devEnterFloor, devStartBattle,
    addHistory, addItem, removeItem, hasItem, itemCount, ownsItem
  };
});
