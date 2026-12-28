/* Portable town checkpoint. Read only known fields, never merge an uploaded object into the game. */
(function (root) {
  'use strict';
  const D = root.AdventureData;
  const E = root.AdventureEngine;
  const TYPE = 'adventure-book/town-1';
  const LIMIT = 512 * 1024;
  function check(ok) { if (!ok) throw new Error('存档格式不正确或版本不兼容。'); }
  function integer(value, min = 0, max = 1000000000) {
    check(Number.isSafeInteger(value) && value >= min && value <= max);
    return value;
  }
  function str(value, length) {
    check(typeof value === 'string' && Array.from(value).length <= length);
    return value;
  }
  function itemId(id, equipped) {
    check(typeof id === 'string' && Object.prototype.hasOwnProperty.call(D.ITEMS, id));
    if (equipped) check(D.ITEMS[id].kind === 'equipment');
    return id;
  }
  function copyPlayer(p) {
    check(p.classId === 'warrior' && str(p.name, 12).trim());
    const attrs = {};
    D.ATTRIBUTES.forEach(function (attr) {
      const a = p.attrs[attr.key];
      attrs[attr.key] = { tier: integer(a.tier, 1, 99), points: integer(a.points, 0, 99) };
    });
    const equipment = {};
    Object.keys(D.EQUIP_SLOTS).forEach(function (slot) {
      const id = p.equipment[slot];
      equipment[slot] = id === null ? null : itemId(id, true);
    });
    let count = 0;
    const inventory = p.inventory.map(function (entry) {
      count += integer(entry.qty, 1);
      return { id: itemId(entry.id, false), qty: entry.qty };
    });
    check(count <= 100000 && new Set(inventory.map(entry => entry.id)).size === inventory.length);
    const player = {
      name: p.name, classId: 'warrior', className: D.CLASSES.warrior.name,
      level: integer(p.level, 1, D.CONSTANTS.MAX_LEVEL), xp: integer(p.xp),
      attrs, unspentAttr: integer(p.unspentAttr), unspentSkill: integer(p.unspentSkill),
      equipment, inventory, mood: integer(p.mood, 0, 100), gold: integer(p.gold), hp: integer(p.hp, 1)
    };
    check(player.hp <= E.maxHp(player));
    return player;
  }
  function copyGuild(source) {
    const guild = { active: {}, completed: {}, bossOpen: {}, gatherDay: {} };
    Object.keys(source.active).forEach(function (id) {
      const quest = E.getQuestById(id);
      check(quest);
      const entry = source.active[id];
      const item = { progress: integer(entry.progress) };
      if (entry.done === true) item.done = true;
      guild.active[id] = item;
    });
    check(Object.keys(guild.active).length <= 1);
    Object.keys(source.completed).forEach(function (id) {
      check(E.getQuestById(id) && source.completed[id] === true);
      guild.completed[id] = true;
    });
    Object.keys(D.DUNGEONS).forEach(function (stage) {
      if (source.bossOpen[stage] === true) guild.bossOpen[stage] = true;
      if (source.gatherDay[stage]) guild.gatherDay[stage] = integer(source.gatherDay[stage], 1);
    });
    return guild;
  }
  function checkpoint(s) {
    check(s.version === E.VERSION && s.screen === 'town' && s.world.zone === 'safe');
    const w = s.world;
    const world = {
      zone: 'safe', day: integer(w.day, 1), star: integer(w.star, 1, D.CONSTANTS.STAGE_COUNT),
      stage: integer(w.stage, 1, D.CONSTANTS.STAGE_COUNT), floor: 1, floorStep: 0,
      campRestUsed: false, run: null, shop: null, guild: copyGuild(w.guild)
    };
    const history = s.history.slice(0, 50).map(function (entry) {
      return { text: str(entry.text, 16384), tone: str(entry.tone, 25), at: integer(entry.at) };
    });
    const state = {
      version: E.VERSION, screen: 'town', mode: 'normal', turn: integer(s.turn),
      player: copyPlayer(s.player), world, activeEvent: null, result: null, combat: null,
      rollPanel: null, death: null, history
    };
    // Shop stock is a deterministic function of the day and rank. Transient battle records stay local.
    if (w.shop) E.ensureShopStock(state);
    const r = s.rollPanel;
    if (r && r.kind === 'zone' && r.toZone === 'safe') {
      state.rollPanel = {
        kind: 'zone', title: '进入安全区', die: integer(r.die, 1, 10), rawDelta: integer(r.rawDelta, -1, 1),
        appliedDelta: integer(r.appliedDelta, -99, 99), oldLuck: integer(r.oldLuck, 0, 99),
        newLuck: integer(r.newLuck, 0, 99), fromZone: r.fromZone === 'neutral' ? 'neutral' : 'danger', toZone: 'safe'
      };
    }
    return state;
  }

  function encode(state) {
    const text = JSON.stringify({ format: TYPE, state: checkpoint(state) });
    check(new Blob([text]).size <= LIMIT);
    return text;
  }
  function decode(text) {
    check(typeof text === 'string' && text.length <= LIMIT);
    const data = JSON.parse(text);
    check(data.format === TYPE);
    return checkpoint(data.state);
  }
  function download(state) {
    const file = new Blob([encode(state)], { type: 'application/json' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = '冒险之书-第' + state.world.day + '天-Lv' + state.player.level + '.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function read(file) {
    check(file && file.size <= LIMIT);
    return decode(await file.text());
  }
  root.AdventureTransfer = { encode, decode, read, download };
})(window);
