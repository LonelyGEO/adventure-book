(function () {
  'use strict';

  const D = window.AdventureData;
  const E = window.AdventureEngine;
  const STORAGE_PREFIX = 'adventure-book.v02.';
  const AUTO_KEY = STORAGE_PREFIX + 'auto';
  const DEV_UNLOCK_KEY = 'adventure-book.dev-unlocked';
  const SLOT_COUNT = 5;
  const ATTR_NAMES = {};
  D.ATTRIBUTES.forEach(function (attr) { ATTR_NAMES[attr.key] = attr.name; });

  let state = null;
  let modal = null;
  let forgeSelection = { first: '', second: '' };
  let devUnlocked = false;
  let storageOk = true;

  const $ = function (id) { return document.getElementById(id); };
  const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) { return ESC_MAP[ch]; });
  }
  function signed(value) { return value > 0 ? '+' + value : String(value); }
  function pct(value, max) {
    if (!max || max <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((value / max) * 100)));
  }
  function readInt(value, fallback) {
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? n : (fallback || 0);
  }

  /* ------------------------------------------------------------------ *
   * 本地存档
   * ------------------------------------------------------------------ */
  function testStorage() {
    try {
      const probe = STORAGE_PREFIX + '__probe';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      storageOk = true;
    } catch (err) {
      storageOk = false;
    }
  }
  function readJSON(key) {
    if (!storageOk) return null;
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }
  function writeJSON(key, value) {
    if (!storageOk) return false;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }
  function slotKey(index) { return STORAGE_PREFIX + 'slot.' + index; }
  function getAuto() {
    const data = readJSON(AUTO_KEY);
    if (!data || !data.state) return null;
    const normalized = E.normalizeState(data.state);
    return normalized ? { savedAt: data.savedAt || 0, state: normalized } : null;
  }
  function saveAuto() {
    if (!state) return false;
    return writeJSON(AUTO_KEY, { savedAt: Date.now(), state: state });
  }
  function getSlots() {
    const result = [];
    for (let i = 1; i <= SLOT_COUNT; i += 1) {
      const data = readJSON(slotKey(i));
      const normalized = data && data.state ? E.normalizeState(data.state) : null;
      if (normalized) {
        result.push({ index: i, empty: false, state: normalized, savedAt: data.savedAt || 0 });
      } else {
        result.push({ index: i, empty: true });
      }
    }
    return result;
  }
  function hasManualSaves() { return getSlots().some(function (slot) { return !slot.empty; }); }
  function formatTime(ts) {
    if (!ts) return '未知时间';
    try {
      return new Date(ts).toLocaleString('zh-CN', {
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
      });
    } catch (err) {
      return '未知时间';
    }
  }
  function saveSummary(stateObj) {
    const p = stateObj.player;
    const star = (stateObj.world && D.STAR_LABELS[stateObj.world.star]) || '';
    let tail = '';
    if (stateObj.screen === 'dead') tail = ' · 已倒下';
    return ['Lv.' + p.level, p.name, star, locationLabel(stateObj)].filter(Boolean).join(' · ') + tail;
  }

  /* ------------------------------------------------------------------ *
   * 小提示
   * ------------------------------------------------------------------ */
  function notify(message, tone) {
    const root = $('toast-root');
    if (!root) return;
    // A burst of actions should not obscure the next control.
    if (window.matchMedia('(max-width: 1080px)').matches) root.textContent = '';
    const el = document.createElement('div');
    el.className = 'toast toast-' + (tone || 'neutral');
    el.textContent = message;
    root.appendChild(el);
    window.setTimeout(function () { el.classList.add('is-leaving'); }, 2600);
    window.setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3000);
  }

  /* ------------------------------------------------------------------ *
   * 标题画面
   * ------------------------------------------------------------------ */
  function renderTitle() {
    const auto = getAuto();
    const manual = hasManualSaves();
    let actions = '';
    if (auto) {
      actions += '<button type="button" class="btn btn-primary btn-title" data-action="continue-auto">继续上次</button>';
    }
    actions += '<button type="button" class="btn ' + (auto ? 'btn-title-ghost' : 'btn-primary btn-title') + '" data-action="new-game">开始新的冒险</button>';
    if (manual) {
      actions += '<button type="button" class="btn btn-title-ghost" data-action="open-title-load">读取存档</button>';
    }
    $('title-actions').innerHTML = actions;

    let meta = '';
    if (!storageOk) {
      meta = '当前浏览器未启用本地存储，这局冒险不会被保存。';
    } else if (auto) {
      meta = '自动记录：' + saveSummary(auto.state) + ' · ' + formatTime(auto.savedAt);
    } else {
      meta = '进度自动保存在当前浏览器';
    }
    $('title-meta').textContent = meta;
  }

  /* ------------------------------------------------------------------ *
   * 通用组件
   * ------------------------------------------------------------------ */
  function attrName(key) { return ATTR_NAMES[key] || key; }
  function bonusText(item) {
    if (!item || !item.bonuses) return '';
    return Object.keys(item.bonuses).map(function (key) {
      return attrName(key) + ' +' + item.bonuses[key];
    }).join(' · ');
  }
  function itemEffectText(item) {
    if (item.effect && item.effect.heal) return '恢复 ' + item.effect.heal + ' HP';
    return bonusText(item) || '没有额外效果';
  }
  function optionToneClass(tone) {
    if (tone === '冒险') return 'tone-adventure';
    if (tone === '回避') return 'tone-avoid';
    if (tone === '交谈') return 'tone-talk';
    return 'tone-neutral';
  }
  function questTypeText(type) {
    return { gather: '采集', hunt: '讨伐', rescue: '救援', trial: '试炼' }[type] || '任务';
  }
  function questRewardText(quest) {
    const reward = quest.reward || {};
    const parts = [];
    if (reward.xp) parts.push('经验 +' + reward.xp);
    if (reward.gold) parts.push('金币 +' + reward.gold);
    if (reward.gearBonus) parts.push('随机 +' + reward.gearBonus + ' 装备');
    return parts.join(' · ') || '没有报酬';
  }
  function questRequiresText(quest) {
    if (!quest.requires || !quest.requires.length) return '';
    return quest.requires.map(function (req) {
      const item = D.ITEMS[req.id];
      return (item ? item.name : req.id) + ' ×' + req.qty;
    }).join(' · ');
  }
  function zoneTag(zoneKey) {
    const zone = D.ZONES[zoneKey] || D.ZONES.safe;
    return '<span class="zone-tag zone-' + esc(zone.key) + '">' + esc(zone.label) + '</span>';
  }
  function sceneHead(kicker, title, tags, sub) {
    return '<div class="scene-head">' +
      '<div class="eyebrow">' + esc(kicker) + '</div>' +
      '<div class="scene-head-row">' +
        '<h2 class="scene-title">' + esc(title) + '</h2>' +
        (tags ? '<div class="scene-tags">' + tags + '</div>' : '') +
      '</div>' +
      (sub ? '<p class="scene-sub">' + esc(sub) + '</p>' : '') +
      '</div>' +
      '<div class="rule-line" aria-hidden="true"><span></span><i></i><span></span></div>';
  }
  function diceChips(dice, className) {
    return (dice || []).map(function (die) {
      return '<span class="' + (className || 'die-chip') + '">' + die + '</span>';
    }).join('');
  }
  function rollMini(roll) {
    if (!roll) return '';
    const equip = roll.equip ? ' + 装备 ' + roll.equip : '';
    const corr = roll.correction !== 1 ? ' ×' + roll.correction : '';
    return '<span class="roll-inline">' +
      diceChips(roll.dice, 'die-chip') +
      '<span class="roll-math">+ 点 ' + roll.points + equip + corr + ' = <b>' + roll.total + '</b></span>' +
      '</span>';
  }
  function stageDef(s) {
    return s && s.world ? D.DUNGEONS[s.world.stage] : null;
  }
  function placeName(s) {
    const d = stageDef(s);
    if (s && s.world && s.world.zone === 'neutral') return (d && d.campName) || '营地';
    if (s && s.world && s.world.zone === 'danger') return (d && d.name) || '地下城';
    return '灰灯镇';
  }
  function locationLabel(s) {
    const d = stageDef(s);
    if (s.screen === 'inn') return '灰灯镇 · 旅店';
    if (s.screen === 'shop') return '灰灯镇 · 杂货铺';
    if (s.screen === 'guild') return '灰灯镇 · 冒险公会';
    if (s.screen === 'smith') return '灰灯镇 · 铁匠铺';
    if (s.screen === 'camp') return ((d && d.campName) || '营地') + ' · 中立区';
    if (s.screen === 'dead') return ((d && d.name) || '地下城') + ' · 冒险止步';
    if (s.screen === 'victory') return '冒险结束';
    if (s.screen === 'town') return '灰灯镇 · 安全区';
    return placeName(s) + ' · ' + D.ZONES[s.world.zone].label;
  }

  /* ------------------------------------------------------------------ *
   * 角色侧栏
   * ------------------------------------------------------------------ */
  function renderCharacterPanel() {
    const p = state.player;
    const max = E.maxHp(p);
    const hpPercent = pct(p.hp, max);
    const xp = E.getXpInfo(state);
    let xpPercent = 100;
    let xpText = '已满级';
    if (!xp.maxed) {
      xpPercent = pct(p.xp, xp.next);
      xpText = p.xp + ' / ' + xp.next;
    }
    const mood = E.getMoodBand(p.mood);
    const attrs = E.getAttributesView(p);
    const unspent = p.unspentAttr + p.unspentSkill;

    const attrsHtml = attrs.map(function (a) {
      const gear = a.gear ? '<span class="gear-bonus">装备 +' + a.gear + '</span>' : '';
      return '<div class="attr-row" title="' + esc(a.hint) + '">' +
        '<span class="attr-glyph">' + esc(a.glyph) + '</span>' +
        '<div class="attr-main">' +
          '<div class="attr-name">' + esc(a.name) + '<span class="attr-tier">' + a.tier + '阶 ' + a.points + '点</span></div>' +
          '<div class="attr-formula">' + a.dice + ' + ' + a.effectivePoints + gear + '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    const equipHtml = Object.keys(D.EQUIP_SLOTS).map(function (slot) {
      const id = p.equipment ? p.equipment[slot] : null;
      const item = id ? D.ITEMS[id] : null;
      return '<div class="equip-row">' +
        '<span class="slot-label">' + esc(D.EQUIP_SLOTS[slot].label) + '</span>' +
        '<span class="item-name' + (item ? '' : ' is-empty') + '">' + (item ? esc(item.name) : '空') + '</span>' +
        '</div>';
    }).join('');

    return '<div class="identity">' +
        '<div class="sigil" aria-hidden="true">战</div>' +
        '<div class="identity-copy">' +
          '<div class="identity-kicker">冒险者</div>' +
          '<div class="identity-name-row"><div class="identity-name">' + esc(p.name) + '</div>' +
            '<button type="button" class="rename-link" data-action="open-rename" title="修改名字">改名</button></div>' +
          '<div class="identity-line">' + esc(D.CLASSES[p.classId].name) + ' · Lv.' + p.level +
            ' · ' + esc(D.STAR_LABELS[state.world.star] || '') + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="vital-grid">' +
        '<div class="vital">' +
          '<div class="vital-head"><span>生命</span><strong>' + p.hp + ' / ' + max + '</strong></div>' +
          '<div class="bar bar-hp"><span style="width:' + hpPercent + '%"></span></div>' +
        '</div>' +
        '<div class="vital">' +
          '<div class="vital-head"><span>历练</span><strong>' + xpText + '</strong></div>' +
          '<div class="bar bar-xp"><span style="width:' + xpPercent + '%"></span></div>' +
        '</div>' +
      '</div>' +
      '<div class="mood-block">' +
        '<div class="mood-head">' +
          '<span class="mood-title">心境</span>' +
          '<span class="mood-value"><strong>' + mood.label + '</strong> ' + p.mood + ' / 100</span>' +
        '</div>' +
        '<div class="mood-bar" aria-hidden="true">' +
          '<span class="mood-marker" style="left:' + p.mood + '%"></span>' +
        '</div>' +
        '<div class="mood-scale" aria-hidden="true">' +
          D.MOOD_BANDS.map(function (b) { return '<span class="' + (b.key === mood.key ? 'is-active' : '') + '">' + esc(b.label) + '</span>'; }).join('') +
        '</div>' +
        '<div class="mood-note">' + esc(mood.short) + '</div>' +
      '</div>' +
      '<div class="panel-rule"></div>' +
      '<div class="panel-heading"><span>属性</span><span class="panel-hint">1d10 + 点数</span></div>' +
      '<div class="attr-list">' + attrsHtml + '</div>' +
      '<div class="panel-rule"></div>' +
      '<div class="panel-heading"><span>装备</span></div>' +
      '<div class="equip-list">' + equipHtml + '</div>' +
      '<div class="side-actions">' +
        '<button type="button" class="btn btn-light-outline btn-block" data-action="open-character">角色与行囊' +
          (unspent ? '<span class="badge">' + unspent + '</span>' : '') +
        '</button>' +
      '</div>';
  }

  /* ------------------------------------------------------------------ *
   * 标题
   * ------------------------------------------------------------------ */
  function renderTown() {
    const p = state.player;
    const xp = E.getXpInfo(state);
    const starLabel = D.STAR_LABELS[state.world.star] || ('第 ' + state.world.star + ' 星');
    const choices = E.getDungeonChoices(state);
    const cleared = choices.filter(function (choice) { return choice.cleared; }).length;
    const activeIds = Object.keys(state.world.guild.active);
    const activeQuests = activeIds.length;
    const readyQuests = activeIds.filter(function (id) {
      return state.world.guild.active[id] && state.world.guild.active[id].done;
    }).length;
    const body = '<div class="prose">' +
        '<p class="lead">天还没有亮。灰灯镇的街石被夜露打湿，镇口那盏长明灯把你的影子拖得很长。冒险者公会门口已经贴出了新的委托。</p>' +
        '<p>公会的木牌上标着三处地下城：雾灯地窟、黑水盗洞和赤牙兽寨。想换一处更深的冒险，得先通过眼前这座地下城的试炼。</p>' +
      '</div>' +
      '<div class="room-stats town-stats">' +
        '<div><span>金币</span><strong>' + p.gold + '</strong></div>' +
        '<div><span>冒险者资格</span><strong>' + esc(starLabel) + '</strong></div>' +
        '<div><span>时间</span><strong>第 ' + state.world.day + ' 天</strong></div>' +
        '<div><span>已通过试炼</span><strong>' + cleared + ' / ' + choices.length + '</strong></div>' +
      '</div>' +
      '<div class="action-grid town-actions">' +
        '<button type="button" class="btn btn-primary btn-large" data-action="open-dungeon">选择地下城</button>' +
        '<button type="button" class="btn btn-outline btn-large" data-action="open-guild">冒险公会' +
          (readyQuests ? '<span class="badge badge-ready">待提交</span>' : (activeQuests ? '<span class="badge">' + activeQuests + '</span>' : '')) + '</button>' +
        '<button type="button" class="btn btn-outline btn-large" data-action="open-smith">铁匠铺</button>' +
        '<button type="button" class="btn btn-outline btn-large" data-action="open-inn">旅店休息</button>' +
        '<button type="button" class="btn btn-outline btn-large" data-action="open-shop">杂货铺</button>' +
        '<button type="button" class="btn btn-outline btn-large" data-action="open-character">角色与行囊</button>' +
      '</div>' +
      '<p class="town-footnote">金币 <strong>' + p.gold + '</strong> · 当前心境 <strong>' + esc(E.moodLabel(p.mood)) + '</strong>' +
        ' · 可分配属性点 <strong>' + p.unspentAttr + '</strong>' +
        (activeQuests ? (readyQuests ? ' · 公会委托可提交 <strong>' + readyQuests + '</strong>' : ' · 公会进行中任务 <strong>' + activeQuests + '</strong>') : '') +
        '。在安全区可以手动存档和读档。</p>';
    return sceneHead('安全区 · 灰灯镇', '镇口的灯还亮着',
      zoneTag('safe') + '<span class="chip chip-star">' + esc(starLabel) + '</span>' +
      '<span class="chip">Lv.' + p.level + '</span>' +
      (xp.maxed ? '<span class="chip">满级</span>' : '') +
      (cleared ? '<span class="chip">试炼已过 ' + cleared + '</span>' : ''),
      cleared ? '试炼已经打开了更深的路。也可以回头再下一趟地窟。' : '休息、补给、接委托。然后选择要下哪一座地下城。') +
      '<div class="scene-body">' + body + '</div>';
  }

  function renderInn() {
    const p = state.player;
    const max = E.maxHp(p);
    const cost = D.CONSTANTS.INN_COST;
    const moodDelta = D.CONSTANTS.INN_MOOD_DELTA;
    const affordable = p.gold >= cost;
    const disabled = !affordable;
    let reason = '';
    if (!affordable) reason = '金币不够，住不起下一晚了。';
    const body = '<div class="prose">' +
        '<p class="lead">旅店的掌柜把一盏油灯推到柜台边：“一晚上五枚银币，热汤和毯子都有。想睡几晚，就付几晚的钱。”</p>' +
        '<p>木床很硬，但比地窟里的石砖强得多。躺下时，你能听见窗外远远的滴水声。</p>' +
      '</div>' +
      '<div class="room-stats">' +
        '<div><span>生命</span><strong>' + p.hp + ' / ' + max + '</strong></div>' +
        '<div><span>金币</span><strong>' + p.gold + '</strong></div>' +
        '<div><span>心境</span><strong>' + esc(E.moodLabel(p.mood)) + ' ' + p.mood + '</strong></div>' +
      '</div>' +
      '<div class="action-stack">' +
        '<button type="button" class="btn btn-primary btn-large btn-with-note" data-action="inn-rest"' + (disabled ? ' disabled' : '') + '>' +
          '<span>好好睡一觉</span><small>回满 HP · 心情 +' + moodDelta + ' · ' + cost + ' 金币</small>' +
        '</button>' +
        '<button type="button" class="btn btn-outline btn-large btn-with-note" data-action="inn-drink"' + (disabled ? ' disabled' : '') + '>' +
          '<span>喝点闷酒</span><small>回满 HP · 心情 −' + moodDelta + ' · ' + cost + ' 金币</small>' +
        '</button>' +
      '</div>' +
      (reason ? '<p class="note">' + esc(reason) + '</p>' : '') +
      '<p class="note">只要金币够，就可以连续休息，直到付不起下一晚为止。</p>' +
      '<div class="action-row"><button type="button" class="btn btn-outline" data-action="leave-subscreen">回镇口</button></div>';
    return sceneHead('灰灯镇 · 旅店', '一晚五枚银币', zoneTag('safe'), '在安全区里，可以放心把灯留在床头。') +
      '<div class="scene-body">' + body + '</div>';
  }

  function renderShop() {
    const p = state.player;
    const factor = 1.25 - D.CONSTANTS.SHOP_CHARM_DISCOUNT_PER_POINT * p.attrs.cha.points;
    const sellFactor = 2 - factor;
    const itemsHtml = E.getShopStock(state).map(function (id) {
      const item = D.ITEMS[id];
      if (!item) return '';
      const price = E.getShopPrice(state, id);
      const owned = E.itemCount(state, id);
      const affordable = p.gold >= price;
      const disabled = !affordable;
      const buttonText = !affordable ? '金币不足' : '购买';
      return '<article class="shop-item">' +
        '<div class="shop-item-head">' +
          '<div><h3>' + esc(item.name) + '</h3><p>' + esc(item.description) + '</p></div>' +
          '<div class="price-tag">' + price + '<small>金</small></div>' +
        '</div>' +
        '<div class="shop-item-foot">' +
          '<span class="item-effect">' + esc(itemEffectText(item)) +
            (owned ? ' · 已拥有 ' + owned : '') + '</span>' +
          '<button type="button" class="btn btn-small btn-outline" data-action="buy" data-item="' + esc(id) + '"' + (disabled ? ' disabled' : '') + '>' + buttonText + '</button>' +
        '</div>' +
      '</article>';
    }).join('');
    const sellItemsHtml = p.inventory.length ? p.inventory.map(function (entry) {
      const item = D.ITEMS[entry.id];
      if (!item) return '';
      const sellPrice = E.getSellPrice(state, entry.id);
      const canSell = sellPrice > 0;
      return '<article class="shop-item">' +
        '<div class="shop-item-head">' +
          '<div><h3>' + esc(item.name) + (entry.qty > 1 ? '<span class="shop-qty"> ×' + entry.qty + '</span>' : '') + '</h3><p>' + esc(item.description) + '</p></div>' +
          '<div class="price-tag' + (canSell ? '' : ' is-unsellable') + '">' + (canSell ? sellPrice + '<small>金</small>' : '—') + '</div>' +
        '</div>' +
        '<div class="shop-item-foot">' +
          '<span class="item-effect">' + esc(itemEffectText(item)) + '</span>' +
          '<button type="button" class="btn btn-small btn-outline" data-action="sell" data-item="' + esc(entry.id) + '"' + (canSell ? '' : ' disabled') + '>' + (canSell ? '出售' : '无卖价') + '</button>' +
        '</div>' +
      '</article>';
    }).join('') : '';
    const body = '<div class="prose">' +
        '<p class="lead">杂货铺的柜台上摆着药水、皮甲和几件旧铁器。老板打量了你一眼，目光在你的徽记上停了一瞬。</p>' +
        '<p>“魅力高的人，在我这儿买得便宜，卖得也高些；魅力低的，我可要多收一点。”他慢吞吞地说。</p>' +
      '</div>' +
      '<div class="purse-line">你的金币 <strong>' + p.gold + '</strong> <span>第 ' + state.world.day + ' 天 · 魅力 ' +
        p.attrs.cha.points + ' · 买价系数 ×' + factor.toFixed(2) + ' · 卖价系数 ×' + sellFactor.toFixed(2) + '</span></div>' +
      '<section class="shop-block">' +
        '<div class="shop-block-head"><h3 class="shop-heading">铺里的货</h3><span class="shop-block-note">买价已按魅力调整 · 货物每天刷新</span></div>' +
        '<div class="shop-list">' + itemsHtml + '</div>' +
      '</section>' +
      '<section class="shop-block">' +
        '<div class="shop-block-head"><h3 class="shop-heading">出售行囊</h3><span class="shop-block-note">基础卖价 = 基础买价 ×0.5，再按魅力调整</span></div>' +
        (sellItemsHtml ? '<div class="shop-list">' + sellItemsHtml + '</div>' : '<p class="shop-empty">行囊里没有可以出售的东西。</p>') +
      '</section>' +
      '<p class="note">卖价按物品基础买价的一半计算，再乘魅力卖价系数（魅力越高，卖得越多）。已装备的物品要先卸下才能出售；基础价为 0 的物品没有卖价。</p>' +
      '<p class="note">同样的装备可以重复购买，用来交给铁匠合成更高一档的装备。睡过一夜后，货架上的货物会按你当前的冒险者星级重新变化。</p>' +
      '<p class="note">买到的装备会放进行囊，打开“角色与行囊”即可装备。</p>' +
      '<div class="action-row"><button type="button" class="btn btn-outline" data-action="leave-subscreen">回镇口</button></div>';
    return sceneHead('灰灯镇 · 杂货铺', '老板在擦一只旧杯子', zoneTag('safe'), '魅力会改变买卖两边的价格。') +
      '<div class="scene-body">' + body + '</div>';
  }

  function renderGuild() {
    const view = E.getGuildView(state);
    const activeCount = Object.keys(state.world.guild.active).length;
    const readyCount = Object.keys(state.world.guild.active).filter(function (id) {
      return state.world.guild.active[id] && state.world.guild.active[id].done;
    }).length;
    const stagesHtml = view.stages.map(function (stage) {
      const starText = D.STAR_LABELS[stage.starRequired] || ('第 ' + stage.starRequired + ' 星');
      const stageState = stage.unlocked
        ? (stage.cleared ? '试炼已通过' : '可接取本阶段委托')
        : '需要 ' + starText + ' 资格';
      const questsHtml = stage.quests.map(function (quest) {
        const status = quest.status || { code: 'locked', label: '', canAccept: false };
        const requirement = questRequiresText(quest);
        const progress = (status.code === 'active' || status.code === 'ready')
          ? '进度 ' + (status.progress || 0) + ' / ' + (status.target || quest.target || 1)
          : '';
        let actionHtml = '';
        if (status.canSubmit) {
          actionHtml = '<button type="button" class="btn btn-small btn-primary" data-action="submit-quest" data-quest="' + esc(quest.id) + '">提交结算</button>';
        } else if (status.canAccept) {
          actionHtml = '<button type="button" class="btn btn-small btn-outline" data-action="accept-quest" data-quest="' + esc(quest.id) + '">' +
            (status.repeat ? '再次接取' : '接取任务') + '</button>';
        } else {
          const reason = status.code === 'active'
            ? ('进行中' + (progress ? ' · ' + progress : ''))
            : (status.reason || status.label || '');
          actionHtml = '<span class="guild-quest-reason">' + esc(reason) + '</span>';
        }
        return '<article class="guild-quest is-' + esc(status.code || 'locked') + '">' +
          '<div class="guild-quest-head">' +
            '<div class="guild-quest-title"><span class="guild-quest-type">' + esc(questTypeText(quest.type)) + '</span>' +
              '<h3>' + esc(quest.title) + '</h3></div>' +
            '<span class="guild-quest-status">' + esc(status.label || '') + '</span>' +
          '</div>' +
          '<p class="guild-quest-desc">' + esc(quest.description || '') + '</p>' +
          '<div class="guild-quest-meta"><span>报酬：' + esc(questRewardText(quest)) + '</span>' +
            (requirement ? '<span>需要：' + esc(requirement) + '</span>' : '') +
            (progress ? '<span>' + esc(progress) + '</span>' : '') + '</div>' +
          '<div class="guild-quest-foot">' + actionHtml + '</div>' +
        '</article>';
      }).join('');
      return '<section class="guild-stage' + (stage.unlocked ? '' : ' is-locked') + '">' +
        '<div class="guild-stage-head">' +
          '<div><h3>' + esc(stage.name) + '</h3>' +
            '<p>' + esc(stage.familyLabel) + ' · ' + stage.quests.length + ' 项委托</p></div>' +
          '<span class="guild-stage-state' + (stage.unlocked ? '' : ' is-locked') + '">' + esc(stageState) + '</span>' +
        '</div>' +
        '<div class="guild-quest-list">' + questsHtml + '</div>' +
      '</section>';
    }).join('');
    const body = '<div class="prose">' +
        '<p class="lead">公会的告示板上钉满了羊皮纸。书记官把三座地下城的委托分成三叠，推到你面前。</p>' +
        '<p>一次只能接取一个委托。普通委托可以反复接取；完成目标后不会当场发奖，要回到公会提交才会结算报酬。每个地下城的试炼只能完成一次，提交后会提高你的冒险者资格，并打开下一座地下城。</p>' +
      '</div>' +
      '<div class="room-stats">' +
        '<div><span>冒险者资格</span><strong>' + esc(view.starLabel) + '</strong></div>' +
        '<div><span>进行中委托</span><strong>' + (activeCount - readyCount) + '</strong></div>' +
        '<div><span>待提交委托</span><strong>' + readyCount + '</strong></div>' +
      '</div>' +
      '<div class="guild-stage-list">' + stagesHtml + '</div>' +
      '<p class="note">一次只能接一个委托，完成目标后回公会提交才会结算。讨伐委托会跨回城累计，只计算当前目标家族的普通敌人；试炼只能在对应地下城的头目房完成。</p>' +
      '<div class="action-row"><button type="button" class="btn btn-outline" data-action="leave-subscreen">回镇口</button></div>';
    return sceneHead('安全区 · 灰灯镇', '冒险公会', zoneTag('safe') +
      '<span class="chip chip-star">' + esc(view.starLabel) + '</span>' +
      (activeCount ? '<span class="chip">' + (readyCount ? '待提交委托 ' + readyCount : '进行中委托 ' + activeCount) + '</span>' : ''),
      '接下委托，看看有没有值得走一趟的活。') +
      '<div class="scene-body">' + body + '</div>';
  }

  function renderSmith() {
    const candidates = E.getForgeCandidates(state);
    const byId = {};
    candidates.forEach(function (candidate) { byId[candidate.itemId] = candidate; });
    if (forgeSelection.first && (!byId[forgeSelection.first] || byId[forgeSelection.first].qty < 1)) forgeSelection.first = '';
    if (forgeSelection.second && (!byId[forgeSelection.second] || byId[forgeSelection.second].qty < 1)) forgeSelection.second = '';
    if (forgeSelection.first && forgeSelection.second &&
        forgeSelection.first === forgeSelection.second && byId[forgeSelection.first].qty < 2) {
      forgeSelection.second = '';
    }
    const first = forgeSelection.first;
    const second = forgeSelection.second;
    const preview = first && second ? E.getForgePreview(state, first, second) : null;
    const candidatesHtml = candidates.map(function (candidate) {
      const isFirst = candidate.itemId === first;
      const isSecond = candidate.itemId === second;
      let selection = '';
      if (isFirst && isSecond) selection = '已选 ×2';
      else if (isFirst) selection = '第一件';
      else if (isSecond) selection = '第二件';
      return '<article class="shop-item forge-item' + (selection ? ' is-selected' : '') + '">' +
        '<div class="shop-item-head">' +
          '<div><h3>' + esc(candidate.name) +
            (candidate.qty > 1 ? '<span class="shop-qty"> ×' + candidate.qty + '</span>' : '') + '</h3>' +
            '<p>' + esc(candidate.description) + '</p></div>' +
          '<div class="forge-bonus">+' + candidate.bonusValue + '<small>' + esc(candidate.bonusAttrName) + '</small></div>' +
        '</div>' +
        '<div class="shop-item-foot">' +
          '<span class="item-effect">' + esc(candidate.slotLabel) +
            (candidate.rarity ? ' · ' + esc(candidate.rarity) : '') + '</span>' +
          '<button type="button" class="btn btn-small btn-outline" data-action="forge-toggle" data-item="' +
            esc(candidate.itemId) + '">' + (selection ? '重选' : '选择') + '</button>' +
        '</div>' +
        (selection ? '<div class="forge-selection-tag">' + esc(selection) + '</div>' : '') +
      '</article>';
    }).join('');
    let previewHtml = '';
    if (preview) {
      if (preview.ok) {
        previewHtml = '<div class="forge-preview is-ok"><strong>合成结果：' + esc(preview.resultName) + '</strong>' +
          '<span>' + (preview.randomAttr ? '属性在六种属性中随机 · 装备类型跟随第一件 · 加成 +' + preview.bonus : esc(preview.slotLabel) + ' · ' + esc(preview.attrName) + ' +' + preview.bonus) + '</span>' +
          '<small>' + esc(preview.note) + '</small></div>';
      } else {
        previewHtml = '<div class="forge-preview is-bad">' + esc(preview.message) + '</div>';
      }
    } else {
      previewHtml = '<p class="note">先选两件要看对的装备。两件装备的加成数值必须相同；属性相同会合出同属性装备，属性不同会随机生成一种属性。同一件装备有 2 件时，连续点它两次即可都选上。</p>';
    }
    const firstItem = first ? D.ITEMS[first] : null;
    const secondItem = second ? D.ITEMS[second] : null;
    const chosen = (firstItem ? esc(firstItem.name) : '未选') + ' + ' + (secondItem ? esc(secondItem.name) : '未选');
    const body = '<div class="prose">' +
        '<p class="lead">炉火把铁砧照得发红。铁匠用钳子敲了敲台面：“两件加成数值一样的装备，我能给你合到一起。”</p>' +
        '<p>合成会消耗两件装备，得到一件加成高出 1 点的装备，最高 +10。属性相同则保持该属性；属性不同则从六种属性中随机生成。装备类型跟随你选的第一件。</p>' +
      '</div>' +
      '<div class="forge-chosen">已选：' + chosen + '</div>' +
      '<section class="shop-block">' +
        '<div class="shop-block-head"><h3 class="shop-heading">行囊里的装备</h3><span class="shop-block-note">同加成数值 · 最高 +10</span></div>' +
        (candidatesHtml ? '<div class="shop-list">' + candidatesHtml + '</div>' : '<p class="shop-empty">行囊里没有可以合成的装备。</p>') +
      '</section>' +
      previewHtml +
      '<div class="action-row">' +
        '<button type="button" class="btn btn-primary btn-large" data-action="forge-confirm"' + (preview && preview.ok ? '' : ' disabled') + '>让铁匠下锤</button>' +
        '<button type="button" class="btn btn-outline" data-action="forge-clear"' + (first ? '' : ' disabled') + '>清空选择</button>' +
        '<button type="button" class="btn btn-outline" data-action="leave-subscreen">回镇口</button>' +
      '</div>' +
      '<p class="note">铁匠只处理行囊里的装备；已装备的物品要先在角色栏卸下。</p>';
    return sceneHead('安全区 · 灰灯镇', '铁匠铺', zoneTag('safe') + '<span class="chip">同值合成</span>',
      '把两件旧装备打成一件更好的。') +
      '<div class="scene-body">' + body + '</div>';
  }

  /* ------------------------------------------------------------------ *
   * 地窟探索
   * ------------------------------------------------------------------ */
  function renderExplore() {
    const plan = E.getFloorPlan(state);
    if (!plan) return sceneHead('危险区', '前面的路消失了', '', '这一层还没有内容。');
    const d = D.DUNGEONS[state.world.stage];
    const stageName = d ? d.name : '地下城';
    const floor = state.world.floor;
    const step = state.world.floorStep;
    const total = plan.nodes.length;
    const cleared = step >= total;
    const mood = E.getMoodBand(state.player.mood);
    const currentNode = E.getCurrentNode(state);
    const floorInfo = plan.floorInfo;

    const nodes = plan.nodes.map(function (node, index) {
      const done = index < step;
      const current = index === step && !cleared;
      const isRest = node.type === 'rest';
      const isBoss = node.type === 'boss';
      const known = done || isRest || isBoss;
      const label = done ? node.label : (isRest ? '休息区' : (isBoss ? '头目房' : '未探明'));
      const mark = done ? '✓' :
        (isRest || isBoss ? (isRest ? '营' : '王') : (current ? '◆' : String(index + 1)));
      return '<div class="trail-node' + (done ? ' is-done' : '') + (current ? ' is-current' : '') +
        (isRest || isBoss ? ' is-special' : '') + (known ? '' : ' is-unknown') + '">' +
        '<span class="trail-dot">' + mark + '</span>' +
        '<span class="trail-label">' + esc(label) + '</span>' +
        '</div>';
    }).join('');

    let primary = '';
    if (!cleared) {
      let label = '继续探查';
      let next = '下一处：未探明地点';
      if (currentNode && currentNode.type === 'rest') next = '下一处：休息区';
      if (currentNode && currentNode.type === 'boss') {
        label = '推开石门，挑战头目';
        next = '下一处：头目房';
      }
      const bossLocked = !!(currentNode && currentNode.type === 'boss' && !E.canEnterBossRoom(state));
      if (bossLocked) {
        primary = '<button type="button" class="btn btn-primary btn-large" disabled>头目房大门紧锁<small>需要完成本阶段的试炼任务</small></button>';
      } else {
        primary = '<button type="button" class="btn btn-primary btn-large" data-action="explore-next">' + label +
          '<small>' + next + '</small></button>';
      }
    } else {
      primary = '<span class="note">这一层已经探查完了。</span>';
    }

    const lockedNote = currentNode && currentNode.type === 'boss' && !E.canEnterBossRoom(state)
      ? '<p class="note warning-note">头目房的大门还锁着。完成并接取本阶段的试炼任务前，你只能先返回城镇。</p>' : '';
    const body = '<div class="prose">' +
        '<p class="lead">' + esc(floorInfo ? floorInfo.intro : '油灯的光只能照到前面几步。') + '</p>' +
        '<p>这一层有 <strong>9</strong> 处地点。第 5 处固定为中立休息区；除此之外，其余地点要等你亲自探查后才知道里面有什么。</p>' +
      '</div>' +
      '<div class="trail" aria-label="本层探索进度">' + nodes + '</div>' +
      '<div class="explore-stats">' +
        '<span>已探查 <strong>' + Math.min(step, total) + ' / ' + total + '</strong></span>' +
        '<span>当前心境 <strong>' + esc(mood.label) + ' ' + state.player.mood + '</strong></span>' +
        '<span>生命 <strong>' + state.player.hp + ' / ' + E.maxHp(state.player) + '</strong></span>' +
      '</div>' +
      '<div class="action-row">' + primary +
        '<button type="button" class="btn btn-outline btn-large" data-action="return-town">返回灰灯镇</button>' +
      '</div>' +
      lockedNote +
      '<p class="note">这里不能手动存读档。每次探查的结果都会立刻写进自动记录。</p>';
    return sceneHead('危险区 · ' + stageName, floorInfo ? floorInfo.title : ('第 ' + floor + ' 层'),
      zoneTag('danger') + '<span class="chip">第 ' + floor + ' / ' + plan.totalFloors + ' 层</span>',
      cleared ? '这一层已经走到了尽头。' : '地图上有九处地点，第 5 处是固定的休息区。') +
      '<div class="scene-body">' + body + '</div>';
  }

  function renderCamp() {
    const p = state.player;
    const max = E.maxHp(p);
    const used = state.world.campRestUsed;
    const delta = D.CONSTANTS.CAMP_MOOD_DELTA;
    const plan = E.getFloorPlan(state);
    const d = D.DUNGEONS[state.world.stage] || {};
    const campName = d.campName || '营地';
    const floor = state.world.floor;
    const body = '<div class="prose">' +
        '<p class="lead">石阶旁裂开一道仅容一人的岩缝，里面有前人留下的灰烬和半截蜡烛。风被岩壁挡住了，火苗安静地立着。</p>' +
        '<p>这里不在灰灯镇的保护范围里。可以歇一口气，但附近的眼睛并没有完全闭上——营地是中立区，并不是绝对安全。</p>' +
      '</div>' +
      '<div class="room-stats">' +
        '<div><span>生命</span><strong>' + p.hp + ' / ' + max + '</strong></div>' +
        '<div><span>心境</span><strong>' + esc(E.moodLabel(p.mood)) + ' ' + p.mood + '</strong></div>' +
        '<div><span>补给</span><strong>' + (used ? '已歇过' : '未调整') + '</strong></div>' +
      '</div>' +
      '<div class="action-stack">' +
        '<button type="button" class="btn btn-outline btn-large btn-with-note" data-action="camp-rest-up"' + (used ? ' disabled' : '') + '>' +
          '<span>烤火，缓一缓</span><small>心情 +' + delta + ' · 之后会掷一次遇袭风险</small>' +
        '</button>' +
        '<button type="button" class="btn btn-outline btn-large btn-with-note" data-action="camp-rest-down"' + (used ? ' disabled' : '') + '>' +
          '<span>盯着黑暗，绷紧神经</span><small>心情 −' + delta + ' · 之后会掷一次遇袭风险</small>' +
        '</button>' +
      '</div>' +
      '<div class="action-row">' +
        '<button type="button" class="btn btn-primary btn-large" data-action="leave-camp">继续向地窟深处走</button>' +
        '<button type="button" class="btn btn-outline btn-large" data-action="return-town">返回灰灯镇</button>' +
      '</div>' +
      '<p class="note">营地是中立区，不能存读档。每次到访只能调整一次心情；离开营地后才能再回来。</p>';
    return sceneHead('中立区 · ' + campName, '岩缝里的火光',
      zoneTag('neutral') + '<span class="chip">第 ' + floor + ' / ' + (plan ? plan.totalFloors : 3) + ' 层</span>',
      '可以歇脚，但不保证安全。') + '<div class="scene-body">' + body + '</div>';
  }

  function renderEvent() {
    const active = state.activeEvent;
    const event = active ? D.EVENTS[active.id] : null;
    const d = D.DUNGEONS[state.world.stage] || {};
    const stageName = d.name || '地下城';
    if (!event) {
      return sceneHead('危险区 · ' + stageName, '什么也没有发生', '', '') +
        '<div class="scene-body"><div class="action-row"><button type="button" class="btn btn-primary" data-action="return-town">返回灰灯镇</button></div></div>';
    }
    const mood = E.getMoodBand(state.player.mood);
    const plan = E.getFloorPlan(state);
    const total = plan ? plan.nodes.length : '?';
    const step = plan ? plan.step : state.world.floorStep;
    const optionsHtml = event.options.map(function (option) {
      const preview = E.previewOption(state, option.id);
      const forced = !!(preview && preview.forced);
      const available = !preview || preview.available !== false;
      let rollText = '<span class="choice-roll choice-roll-muted">不掷骰</span>';
      if (option.roll) {
        const info = E.getAttrInfo(state.player, option.roll.attr);
        rollText = '<span class="choice-roll">' + esc(info.name) + '判定 · ' + info.tier + 'd10 + ' + info.effectivePoints + '</span>';
      }
      const reqText = preview && preview.requirement
        ? '<span class="choice-requirement">需要：' + esc(preview.requirement) + '</span>' : '';
      const warning = forced
        ? '<span class="choice-warning">当前心境「' + esc(mood.label) + '」：选择后角色会改做「' + esc(preview.option.label) + '」。</span>'
        : '';
      return '<button type="button" class="choice' + (forced ? ' is-forced' : '') + (available ? '' : ' is-unavailable') +
        '" data-action="choose-option" data-option="' + esc(option.id) + '"' + (available ? '' : ' disabled') + '>' +
        '<span class="choice-main"><span class="choice-title">' + esc(option.label) + '</span>' +
          '<span class="choice-tone ' + optionToneClass(option.tone) + '">' + esc(option.tone) + '</span></span>' +
        '<span class="choice-detail">' + rollText + reqText + warning + '</span>' +
      '</button>';
    }).join('');

    const body = '<div class="prose"><p class="lead">' + esc(event.intro) + '</p></div>' +
      '<div class="choice-list">' + optionsHtml + '</div>' +
      '<p class="note">所有判定都由程序掷骰并展示过程。心境强制时，选项仍然显示，但角色会自作主张。</p>';
    return sceneHead('危险区 · ' + stageName, event.title,
      zoneTag(state.world.zone) + '<span class="chip">事件 ' + (typeof total === 'number' ? Math.min(step + 1, total) : '?') + ' / ' + total + '</span>' +
      '<span class="chip chip-mood">' + esc(mood.label) + ' ' + state.player.mood + '</span>',
      '这事需要你做一个选择。') + '<div class="scene-body">' + body + '</div>';
  }

  /* ------------------------------------------------------------------ *
   * 掷骰展示
   * ------------------------------------------------------------------ */
  function renderBandGrid(bands, activeBand) {
    if (!bands) return '';
    return '<div class="band-grid">' + bands.map(function (band) {
      return '<div class="band-cell' + (band.key === activeBand ? ' is-active' : '') + '">' +
        '<span class="band-label">' + esc(band.label) + '</span>' +
        '<span class="band-range">' + esc(band.range) + '</span>' +
        '</div>';
    }).join('') + '</div>';
  }

  function renderCheckBreakdown(roll, bands, band) {
    const equip = roll.equip ? ' + 装备 ' + roll.equip : '';
    const formula = roll.tier + 'd10（骰值 ' + roll.diceSum + '）+ 属性点 ' + roll.points + equip + ' = ' + roll.total;
    return '<div class="check-card">' +
      '<div class="check-card-head">' +
        '<div>' +
          '<div class="check-kicker">' + esc(roll.attrName) + '判定</div>' +
          '<div class="check-formula">' + formula + '</div>' +
        '</div>' +
        '<div class="check-total"><span>' + roll.total + '</span><small>' + esc(E.bandLabel(band)) + '</small></div>' +
      '</div>' +
      '<div class="check-dice-row">' +
        diceChips(roll.dice, 'die die-lg') +
        '<span class="check-plus">+</span>' +
        '<span class="check-bonus">属性点 ' + roll.points + (roll.equip ? ' · 装备 ' + roll.equip : '') + '</span>' +
      '</div>' +
      renderBandGrid(bands, band) +
      '</div>';
  }

  function renderResult() {
    const r = state.result;
    if (!r) {
      return sceneHead('事件结果', '没有结果', '', '') +
        '<div class="scene-body"><div class="action-row"><button type="button" class="btn btn-primary" data-action="return-town">返回灰灯镇</button></div></div>';
    }
    const mood = E.getMoodBand(state.player.mood);
    const feedback = r.forced
      ? '<p class="forced-note">你选择了「' + esc(r.chosenLabel) + '」，但当前心境「' + esc(mood.label) + '」让角色改做了「' + esc(r.effectiveLabel) + '」。</p>'
      : '<p class="choice-made">你选择了「' + esc(r.effectiveLabel) + '」。</p>';
    const rollPart = r.roll ? renderCheckBreakdown(r.roll, r.bands, r.band) : '<div class="no-check">这次行动不需要掷骰。</div>';
    const effectsPart = r.effects && r.effects.length
      ? '<ul class="effect-list">' + r.effects.map(function (line) { return '<li>' + esc(line) + '</li>'; }).join('') + '</ul>'
      : '';
    const actionLabel = r.pendingDeath ? '……' : (r.pendingCombatId ? '拔剑迎战' : '继续');
    const body = feedback + rollPart +
      '<div class="prose"><p class="lead">' + esc(r.text) + '</p></div>' +
      effectsPart +
      (r.pendingDeath ? '<p class="danger-note">你的生命已经耗尽。</p>' : '') +
      '<div class="action-row"><button type="button" class="btn btn-primary btn-large" data-action="continue-result">' + actionLabel + '</button></div>';
    return sceneHead('事件结果', r.eventTitle, zoneTag(state.world.zone), '骰子已经落定，接下来只能接着往前走。') +
      '<div class="scene-body">' + body + '</div>';
  }

  function renderAttackBlock(attack, attacker, defender) {
    if (!attack) return '';
    const missed = !attack.hit;
    const verdict = missed ? '未命中' : (attack.crit ? '暴击' : '命中');
    let rows = '';
    rows += '<div class="attack-line"><span class="line-label">命中</span><span class="line-body">' +
      esc(attacker) + ' 敏捷 ' + rollMini(attack.hitAtk) +
      '<span class="vs">vs</span>' + esc(defender) + ' 敏捷 ' + rollMini(attack.hitDef) + '</span></div>';
    if (missed) {
      rows += '<div class="attack-line attack-condition"><span class="line-label"></span><span class="condition">守方 ' + attack.hitDef.total +
        ' ≥ 攻方 ' + attack.hitAtk.total + ' × 2 → 没有打中</span></div>';
    } else {
      rows += '<div class="attack-line attack-condition"><span class="line-label"></span><span class="condition">守方 ' + attack.hitDef.total +
        ' < 攻方 ' + attack.hitAtk.total + ' × 2 → 命中</span></div>';
      rows += '<div class="attack-line"><span class="line-label">伤害</span><span class="line-body">' +
        esc(attacker) + ' 力量 ' + rollMini(attack.dmgAtk) +
        '<span class="vs">−</span>' + esc(defender) + ' 耐力 ' + rollMini(attack.dmgDef) + '</span></div>';
      rows += '<div class="attack-line attack-condition"><span class="line-label"></span><span class="condition">基础伤害 = max(0, ' +
        attack.dmgAtk.total + ' − ' + attack.dmgDef.total + ') = ' + attack.damageBeforeCrit + '</span></div>';
      rows += '<div class="attack-line"><span class="line-label">暴击</span><span class="line-body">' +
        esc(attacker) + ' 敏捷 ' + rollMini(attack.critAtk) +
        '<span class="vs">vs</span>' + esc(defender) + ' 耐力 ' + rollMini(attack.critDef) + '</span></div>';
      rows += '<div class="attack-line attack-condition"><span class="line-label"></span><span class="condition">' +
        attack.critAtk.total + (attack.crit ? ' ≥ ' : ' < ') + attack.critDef.total + ' × 2 → ' +
        (attack.crit ? '暴击，伤害 ×2' : '未暴击') + '</span></div>';
      rows += '<div class="attack-total"><span>实际伤害</span><strong>' + attack.finalDamage + '</strong></div>';
    }
    return '<div class="attack-block ' + (missed ? 'is-miss' : (attack.crit ? 'is-crit' : 'is-hit')) + '">' +
      '<div class="attack-head"><span class="attack-route">' + esc(attacker) + ' <span class="attack-arrow">→</span> ' + esc(defender) + '</span>' +
        '<span class="attack-badge">' + verdict + '</span></div>' + rows + '</div>';
  }

  function renderCombatRound(round, enemyName) {
    let blocks = renderAttackBlock(round.playerAttack, state.player.name, enemyName);
    if (round.enemyAttack) {
      blocks += renderAttackBlock(round.enemyAttack, enemyName, state.player.name);
    }
    return '<div class="round-card">' +
      '<div class="round-head"><span class="round-number">第 ' + round.round + ' 回合</span>' +
        '<span class="round-hp">你 ' + round.playerHpBefore + ' → ' + round.playerHpAfter +
        ' · ' + esc(enemyName) + ' ' + round.enemyHpBefore + ' → ' + round.enemyHpAfter + '</span></div>' +
      blocks + '</div>';
  }

  function renderCombat() {
    const c = state.combat;
    const stageData = D.DUNGEONS[state.world.stage] || {};
    const stageName = stageData.name || '地下城';
    if (!c) {
      return sceneHead('危险区 · ' + stageName, '战斗已经结束', '', '') +
        '<div class="scene-body"><div class="action-row"><button type="button" class="btn btn-primary" data-action="return-town">返回灰灯镇</button></div></div>';
    }
    const def = D.ENEMIES[c.enemyId];
    const rank = D.RANKS[def.rank] ? D.RANKS[def.rank].label : def.rank;
    const enemyPercent = pct(c.enemyHp, c.enemyMaxHp);
    const playerMax = E.maxHp(state.player);
    const playerPercent = pct(state.player.hp, playerMax);
    const corrections = Object.keys(def.corrections || {}).map(function (key) {
      return attrName(key) + ' ×' + def.corrections[key];
    }).join(' · ');
    const enemyCard = '<div class="enemy-card">' +
      '<div class="enemy-head">' +
        '<div><div class="enemy-name">' + esc(def.name) + '</div><div class="enemy-rank">' + esc(rank) + '</div></div>' +
        '<div class="enemy-hp-text">' + c.enemyHp + ' / ' + c.enemyMaxHp + '</div>' +
      '</div>' +
      '<div class="bar bar-enemy"><span style="width:' + enemyPercent + '%"></span></div>' +
      '<div class="enemy-meta">补正：' + esc(corrections || '无') + '</div>' +
      '<p class="enemy-intro">' + esc(def.intro) + '</p>' +
      '</div>';
    const duelCard = '<div class="duel-card">' +
      '<div class="duel-label">你 · ' + esc(state.player.name) + '</div>' +
      '<div class="duel-hp"><strong>' + state.player.hp + '</strong><span>/ ' + playerMax + ' HP</span></div>' +
      '<div class="bar bar-hp"><span style="width:' + playerPercent + '%"></span></div>' +
      '</div>';
    let actionHtml = '';
    if (c.phase === 'fighting') {
      const canFlee = c.round >= 2;
      actionHtml = '<div class="action-row">' +
        '<button type="button" class="btn btn-primary btn-large" data-action="attack">挥剑攻击</button>' +
        '<button type="button" class="btn btn-outline btn-large" data-action="flee-combat"' + (canFlee ? '' : ' disabled') +
          ' title="第三回合起可逃跑。随机丢失行囊中一半物品和一半金币（向上取整），直接回到灰灯镇">逃跑</button>' +
        '</div>' +
        (canFlee
          ? '<p class="note">已经经过两个回合。现在可以逃跑：随机丢失行囊中一半物品和一半金币（都向上取整），直接回到灰灯镇。</p>'
          : '<p class="note">战斗经过两个回合后，第 3 回合起可以逃跑。</p>') +
        '<p class="note">战斗中不能使用物品、整理装备或手动存读档。</p>';
    } else if (c.phase === 'victory') {
      let continueLabel = '继续冒险';
      if (c.after && c.after.kind === 'camp') continueLabel = '回到营地';
      else if (c.after && c.after.kind === 'boss') continueLabel = '回到灰灯镇';
      else if (c.after && c.after.kind === 'node') continueLabel = '继续探查';
      else if (c.after && c.after.kind === 'event') continueLabel = '回到事件';
      actionHtml = (c.rewards && c.rewards.lines.length ? '<ul class="effect-list">' + c.rewards.lines.map(function (line) { return '<li>' + esc(line) + '</li>'; }).join('') + '</ul>' : '') +
        '<div class="action-row"><button type="button" class="btn btn-primary btn-large" data-action="continue-combat">' + continueLabel + '</button></div>';
    } else if (c.phase === 'defeat') {
      actionHtml = '<p class="danger-note">你倒在了' + esc(def.name) + '面前。</p>' +
        '<div class="action-row"><button type="button" class="btn btn-primary btn-large" data-action="continue-combat">……</button></div>';
    }
    const roundHtml = c.lastRound ? renderCombatRound(c.lastRound, c.enemyName) : '';
    const body = '<div class="duel-grid">' + duelCard + enemyCard + '</div>' +
      roundHtml + actionHtml;
    return sceneHead('危险区 · ' + stageName, '战斗 · ' + c.enemyName,
      zoneTag(state.world.zone) + '<span class="chip">第 ' + state.world.floor + ' 层</span>',
      '骰子决定命中，力量与耐力决定伤害。') + '<div class="scene-body">' + body + '</div>';
  }

  function renderDead() {
    const p = state.player;
    const deathText = state.death && state.death.text ? state.death.text : '你在这局冒险中倒下了。';
    const canLoad = hasManualSaves();
    const body = '<div class="prose">' +
        '<p class="lead">' + esc(deathText) + '</p>' +
        '<p>这一局到这里结束。普通模式可以读取一份手动存档，退回灰灯镇重新准备；也可以立刻开一局新的冒险。</p>' +
      '</div>' +
      '<div class="room-stats">' +
        '<div><span>等级</span><strong>Lv.' + p.level + '</strong></div>' +
        '<div><span>到达</span><strong>第 ' + state.world.floor + ' 层</strong></div>' +
        '<div><span>金币</span><strong>' + p.gold + '</strong></div>' +
      '</div>' +
      '<div class="action-row">' +
        (canLoad ? '<button type="button" class="btn btn-outline btn-large" data-action="open-save">读取手动存档</button>' : '') +
        '<button type="button" class="btn btn-primary btn-large" data-action="new-game">开始新的一局</button>' +
      '</div>' +
      '<p class="note">自动记录会停在这一屏，刷新页面不会让你回到死亡之前。普通模式可以读取手动存档；铁人模式尚未开放。</p>';
    return sceneHead('冒险止步', '你倒下了', '', '') + '<div class="scene-body">' + body + '</div>';
  }

  function renderScene() {
    switch (state.screen) {
      case 'town': return renderTown();
      case 'guild': return renderGuild();
      case 'smith': return renderSmith();
      case 'inn': return renderInn();
      case 'shop': return renderShop();
      case 'explore': return renderExplore();
      case 'camp': return renderCamp();
      case 'event': return renderEvent();
      case 'result': return renderResult();
      case 'combat': return renderCombat();
      case 'dead': return renderDead();
      default: return renderTown();
    }
  }

  /* ------------------------------------------------------------------ *
   * 右侧：最近掷骰与旅程记录
   * ------------------------------------------------------------------ */
  function renderLatestRoll(panel) {
    if (!panel) {
      return '<div class="roll-empty"><span class="empty-glyph">◇</span><p>还没有掷骰</p><small>下一次判定会记录在这里</small></div>';
    }
    if (panel.kind === 'check') {
      const roll = panel.roll;
      return '<div class="latest-roll">' +
        '<div class="latest-title">' + esc(panel.title) + '</div>' +
        '<div class="latest-value">' + roll.total + '<small>' + esc(roll.attrName) + '</small></div>' +
        '<div class="latest-band">' + esc(E.bandLabel(panel.band)) + '</div>' +
        '<div class="latest-dice">' + diceChips(roll.dice, 'side-die') +
          '<span class="side-math">+ 点 ' + roll.points + (roll.equip ? ' + 装备 ' + roll.equip : '') + '</span></div>' +
        '<div class="latest-formula">' + roll.tier + 'd10 + ' + (roll.points + roll.equip) + ' = ' + roll.total + '</div>' +
        '</div>';
    }
    if (panel.kind === 'zone') {
      return '<div class="latest-roll">' +
        '<div class="latest-title">' + esc(panel.title) + '</div>' +
        '<div class="latest-value">' + panel.die + '<small>d10</small></div>' +
        '<div class="latest-band">幸运 ' + panel.oldLuck + ' → ' + panel.newLuck + '（' + signed(panel.appliedDelta) + '）</div>' +
        '<div class="latest-formula">1–3 降一 · 4–7 不变 · 8–10 升一</div>' +
        '</div>';
    }
    if (panel.kind === 'risk') {
      return '<div class="latest-roll">' +
        '<div class="latest-title">' + esc(panel.title) + '</div>' +
        '<div class="latest-value">' + panel.die + '<small>d10</small></div>' +
        '<div class="latest-band">' + (panel.ambush ? '≤ ' + panel.threshold + ' · 遇袭' : '> ' + panel.threshold + ' · 暂时平安') + '</div>' +
        '<div class="latest-formula">营地只在 d10 ≤ ' + panel.threshold + ' 时遇袭</div>' +
        '</div>';
    }
    if (panel.kind === 'combat') {
      const round = panel.round;
      const lines = [];
      lines.push('<div class="latest-line"><span>你 → ' + esc(round.enemyName) + '</span><strong>' +
        (!round.playerAttack.hit ? '未命中' : (round.playerAttack.crit ? '暴击 ' + round.playerAttack.finalDamage : '命中 ' + round.playerAttack.finalDamage)) + '</strong></div>');
      if (round.enemyAttack) {
        lines.push('<div class="latest-line"><span>' + esc(round.enemyName) + ' → 你</span><strong>' +
          (!round.enemyAttack.hit ? '未命中' : (round.enemyAttack.crit ? '暴击 ' + round.enemyAttack.finalDamage : '命中 ' + round.enemyAttack.finalDamage)) + '</strong></div>');
      } else {
        lines.push('<div class="latest-line"><span>' + esc(round.enemyName) + '</span><strong>倒下了</strong></div>');
      }
      return '<div class="latest-roll">' +
        '<div class="latest-title">战斗 · 第 ' + round.round + ' 回合</div>' +
        lines.join('') +
        '<div class="latest-formula">hp ' + round.playerHpBefore + ' → ' + round.playerHpAfter + ' · 敌方 ' + round.enemyHpBefore + ' → ' + round.enemyHpAfter + '</div>' +
        '</div>';
    }
    return '';
  }

  function renderSidePanel() {
    const historyHtml = state.history.slice(0, 20).map(function (entry) {
      const tone = entry.tone || 'neutral';
      return '<li class="history-item tone-' + esc(tone) + '"><span class="history-dot"></span><span class="history-text">' + esc(entry.text) + '</span></li>';
    }).join('') || '<li class="history-empty">还没有记录。</li>';
    return '<div class="side-section">' +
        '<div class="side-title"><span>最近掷骰</span><small>所有骰子都摊在桌上</small></div>' +
        renderLatestRoll(state.rollPanel) +
      '</div>' +
      '<div class="side-section">' +
        '<div class="side-title"><span>旅程记录</span><small>从新到旧</small></div>' +
        '<ol class="history-list">' + historyHtml + '</ol>' +
      '</div>';
  }

  /* ------------------------------------------------------------------ *
   * 弹窗：通用外壳
   * ------------------------------------------------------------------ */
  function modalShell(title, body, footer, wide) {
    return '<div class="modal-backdrop">' +
      '<div class="modal' + (wide ? ' modal-wide' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
        '<div class="modal-head">' +
          '<div><div class="eyebrow">冒险之书</div><h2 class="modal-title">' + esc(title) + '</h2></div>' +
          '<button type="button" class="modal-close" data-action="close-modal" aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="modal-body">' + body + '</div>' +
        (footer ? '<div class="modal-foot">' + footer + '</div>' : '') +
      '</div>' +
    '</div>';
  }

  function renderCharacterModal() {
    const p = state.player;
    const attrs = E.getAttributesView(p);
    const max = E.maxHp(p);
    const xp = E.getXpInfo(state);
    const canEquip = E.canManageEquipment(state);
    const canSpend = E.canSpendAttributes(state);
    const canRank = E.canRankUp(state);
    const canPotion = E.canUsePotion(state);
    const locked = ['cha', 'luck'];
    const notes = [];
    if (!canSpend) notes.push('当前场景只能查看，不能分配属性点');
    if (!canEquip) notes.push('当前场景不能换装');
    if (!canRank) notes.push('升阶只能在灰灯镇进行');
    if (!canPotion) notes.push('当前场景不能使用物品');

    const attrHtml = attrs.map(function (a) {
      const isLocked = locked.indexOf(a.key) >= 0;
      const maxPoints = D.CONSTANTS.MAX_ATTR_POINTS;
      const maxTier = D.CONSTANTS.MAX_ATTR_TIER;
      const plusDisabled = isLocked || !canSpend || p.unspentAttr <= 0 || p.attrs[a.key].points >= maxPoints;
      const rankDisabled = isLocked || !canRank || p.attrs[a.key].tier >= maxTier || a.points < 5;
      const plusTitle = isLocked ? '魅力与幸运不能加点' : (p.attrs[a.key].points >= maxPoints ? '属性点最多到 ' + maxPoints + ' 点' : (!canSpend ? '当前场景不能加点' : '花费 1 点属性点'));
      const rankTitle = isLocked ? '魅力与幸运不能升阶' : (p.attrs[a.key].tier >= maxTier ? '基础属性最高到 ' + maxTier + ' 阶' : (!canRank ? '只能在灰灯镇升阶' : (a.points < 5 ? '需要至少 5 点' : '阶 +1，点数 −5（最低 1）')));
      return '<div class="manage-attr" title="' + esc(a.hint) + '">' +
        '<span class="attr-glyph">' + esc(a.glyph) + '</span>' +
        '<div class="manage-attr-main">' +
          '<div class="manage-attr-head"><span>' + esc(a.name) + '</span>' +
            '<span class="manage-attr-tier">' + a.tier + '阶 ' + a.points + '点' + (a.gear ? '（装备 +' + a.gear + '）' : '') + '</span></div>' +
          '<div class="manage-attr-formula">' + a.dice + ' + ' + a.effectivePoints + '</div>' +
        '</div>' +
        '<div class="manage-attr-actions">' +
          (isLocked ? '<span class="locked">不可加点</span>' :
            '<button type="button" class="btn btn-small btn-outline" data-action="alloc" data-attr="' + esc(a.key) + '"' + (plusDisabled ? ' disabled' : '') + ' title="' + esc(plusTitle) + '">+1</button>' +
            '<button type="button" class="btn btn-small btn-outline" data-action="rankup" data-attr="' + esc(a.key) + '"' + (rankDisabled ? ' disabled' : '') + ' title="' + esc(rankTitle) + '">升阶</button>') +
        '</div>' +
      '</div>';
    }).join('');

    const equipHtml = Object.keys(D.EQUIP_SLOTS).map(function (slot) {
      const id = p.equipment ? p.equipment[slot] : null;
      const item = id ? D.ITEMS[id] : null;
      return '<div class="manage-equip-row">' +
        '<span class="slot-label">' + esc(D.EQUIP_SLOTS[slot].label) + '</span>' +
        '<span class="manage-item-name">' + (item ? esc(item.name) + '<small>' + esc(itemEffectText(item)) + '</small>' : '<span class="is-empty">空</span>') + '</span>' +
        (item ? '<button type="button" class="btn btn-small btn-outline" data-action="unequip" data-slot="' + esc(slot) + '"' + (canEquip ? '' : ' disabled') + '>卸下</button>' : '') +
      '</div>';
    }).join('');

    const inventoryHtml = p.inventory.length ? p.inventory.map(function (entry) {
      const item = D.ITEMS[entry.id];
      if (!item) return '';
      let action = '';
      if (item.kind === 'equipment') {
        action = '<button type="button" class="btn btn-small btn-outline" data-action="equip" data-item="' + esc(entry.id) + '"' + (canEquip ? '' : ' disabled') + '>装备</button>';
      } else if (item.kind === 'consumable') {
        const disabled = !canPotion || p.hp >= max;
        action = '<button type="button" class="btn btn-small btn-outline" data-action="use-potion" data-item="' + esc(entry.id) + '"' + (disabled ? ' disabled' : '') + '>使用</button>';
      }
      return '<div class="inventory-row">' +
        '<span class="inventory-name">' + esc(item.name) + (entry.qty > 1 ? ' ×' + entry.qty : '') + '</span>' +
        '<span class="inventory-desc">' + esc(item.description) + ' · ' + esc(itemEffectText(item)) + '</span>' +
        action +
      '</div>';
    }).join('') : '<p class="empty-state">行囊里空空的。</p>';

    const body = '<div class="manage-intro">' +
        '<div class="manage-name-row"><strong>' + esc(p.name) + '</strong>' +
          '<button type="button" class="btn btn-small btn-outline" data-action="open-rename">改名</button>' +
          ' <span>· ' + esc(D.CLASSES[p.classId].name) + ' Lv.' + p.level + '</span></div>' +
        '<div>HP ' + p.hp + ' / ' + max + ' · 金币 ' + p.gold + ' · 可分配属性点 <strong>' + p.unspentAttr + '</strong> · 技能点 ' + p.unspentSkill + '</div>' +
        '<div class="xp-line">经验 ' + (xp.maxed ? p.xp + '（满级）' : p.xp + ' / ' + xp.next) + '</div>' +
      '</div>' +
      (notes.length ? '<p class="modal-note">' + esc(notes.join('；')) + '。</p>' : '') +
      '<div class="manage-grid">' +
        '<section class="manage-section">' +
          '<h3 class="manage-section-title">属性</h3>' +
          '<div class="manage-attr-list">' + attrHtml + '</div>' +
          '<p class="shared-note">升阶：属性点至少 5，阶 +1，点数 −5，最低为 1；基础属性最高 9 阶 10 点（装备加成另算）；魅力与幸运不可加点。</p>' +
        '</section>' +
        '<section class="manage-section">' +
          '<h3 class="manage-section-title">装备</h3>' +
          '<div class="manage-equip-list">' + equipHtml + '</div>' +
          '<h3 class="manage-section-title manage-section-title-second">行囊</h3>' +
          '<div class="manage-inventory">' + inventoryHtml + '</div>' +
        '</section>' +
      '</div>';
    const links = ['属性', '装备', '行囊'].map(function (label, index) {
      return '<button type="button" data-action="jump-section" data-section="' + index + '">' + label + '</button>';
    }).join('');
    return modalShell('角色与行囊', body, '<nav class="manage-links" aria-label="角色分区">' + links +
      '</nav><button type="button" class="btn btn-outline" data-action="close-modal">收起</button>', true);
  }

  function renderSaveModal() {
    const isTitle = !!modal.titleScreen;
    const canSave = !isTitle && state && E.canSaveManual(state);
    const canLoad = isTitle || (state && (state.screen === 'town' || state.screen === 'dead'));
    let intro = '';
    if (isTitle) intro = '选择一本旧档，继续上一次的冒险。';
    else if (!state) intro = '';
    else if (state.screen === 'town') intro = '你正处在安全区。可以手动保存或读取一张旧档。';
    else if (state.screen === 'dead') intro = '这局冒险已经结束，可以读取一份手动存档。';
    else intro = '现在不在安全区，不能手动存读档；只有回到灰灯镇才能操作。';
    const slotsHtml = getSlots().map(function (slot) {
      let summary = '<span class="slot-empty-text">空白的书页</span>';
      if (!slot.empty) {
        summary = '<div class="slot-summary"><strong>' + esc(saveSummary(slot.state)) + '</strong><span>' + esc(formatTime(slot.savedAt)) + '</span></div>';
      }
      const buttons = [];
      if (canSave) {
        buttons.push('<button type="button" class="btn btn-small btn-outline" data-action="save-slot" data-slot="' + slot.index + '">' + (slot.empty ? '保存' : '覆盖') + '</button>');
      }
      if (canLoad && !slot.empty) {
        buttons.push('<button type="button" class="btn btn-small btn-outline" data-action="load-slot" data-slot="' + slot.index + '">读取</button>');
      }
      return '<div class="slot-row' + (slot.empty ? ' is-empty' : '') + '">' +
        '<div class="slot-no">NO.' + slot.index + '</div>' +
        '<div class="slot-info">' + summary + '</div>' +
        '<div class="slot-actions">' + buttons.join('') + '</div>' +
        '</div>';
    }).join('');
    const footer = '<button type="button" class="btn btn-outline" data-action="close-modal">关闭</button>' +
      (!isTitle && state ? '<button type="button" class="btn btn-outline" data-action="go-title">回到标题</button>' : '');
    const transfer = canLoad
      ? '<section class="transfer-panel"><h3>换设备游玩</h3>' +
        '<div class="transfer-actions">' +
          (canSave ? '<button type="button" class="btn btn-outline" data-action="export-game">导出本局</button>' : '') +
          '<button type="button" class="btn btn-outline" data-action="import-game">导入存档</button>' +
          '<input type="file" id="save-file" accept=".json,application/json" hidden>' +
        '</div><p class="modal-note">在镇口导出进度文件，转到新设备后再导入。文件只在本机读取。</p></section>'
      : '';
    return modalShell(isTitle ? '读取存档' : '冒险存档',
      '<p class="modal-lead">' + esc(intro) + '</p>' +
      '<div class="slot-list">' + slotsHtml + '</div>' +
      '<p class="modal-note">「继续上次」读取最新自动记录，不占用手动存档位，也不能回到死亡之前。</p>' + transfer,
      footer, false);
  }

  function renderHelpModal() {
    const body = '<div class="help-intro"><p>这是《冒险之书》第三版 v0.3 可玩原型：三座地下城、冒险公会、铁匠铺、自由五装备栏、100 级上限与开发者模式已可用。AI 旁白、上传剧本、编辑器、铁人模式、法师与盗贼、完整技能系统仍未接入；事件文字与数值仍是试玩占位。</p></div>' +
      '<section class="help-section"><h3>一局的流程</h3><p>在灰灯镇补给和接任务，然后选择一座已解锁的地下城。每座地下城有三层，每层固定九处地点：第 5 处是中立休息点，第三层第 9 处是头目房；其余地点会随机变化。击败头目后回到灰灯镇，等级、属性、金币、装备与任务进度都会保留，地下城可以重新进入。</p></section>' +
      '<section class="help-section"><h3>冒险公会与资格</h3><p>初始为一星冒险者，只能进入第一阶段的三层地下城。每个阶段有四类委托：采集、讨伐、救援和试炼。一次只能接取一个委托；完成目标后不会当场结算，要回灰灯镇进入公会点击「提交结算」才发放报酬。普通委托提交后可以反复接取，试炼只能完成一次，而且需要先完成同阶段三个普通委托各一次。提交试炼会提高星级并开放下一座地下城。没有接取试炼时，头目房不会开门；试炼通过后，该头目房永久开放。</p></section>' +
      '<section class="help-section"><h3>属性与成长</h3><p>属性“X 阶 Y 点”就是掷 X 个 d10，再加 Y 点；装备直接加在点数上。探索与事件判定按四段区间给出大失败 / 失败 / 成功 / 大成功，并在结果里显示完整的骰子、点数、合计和区间；没有额外的自然 1 或自然 20。所有小数向下取整。等级上限 100 级，经验在每一级内从 0 开始积累，升级后清零重新积累（溢出的经验不保留）。每升一级获得 3 点属性点和 1 点技能点（技能系统尚未接入）。基础属性最高 9 阶 10 点，装备加成另算；属性点可在非战斗、非事件时分配；升阶只能在灰灯镇进行。魅力与幸运不能靠升级加点获得。</p></section>' +
      '<section class="help-section"><h3>心境</h3><p>心境 0–100，共五档：0–39 畏惧、40–49 保守、50–59 谨慎、60–79 激进、80–100 鲁莽。鲁莽会把“回避”选项强制改成“冒险”，畏惧会把“冒险”强制改成“回避”；中间三档不强制。心境不改变掷骰结果，战斗中的强制暂未启用。</p></section>' +
      '<section class="help-section"><h3>战斗</h3><p>先判定命中：双方各掷敏捷，守方结果 ≥ 攻方结果 × 2 就未命中。命中后算伤害：max(0, 力量结果 − 耐力结果)，再经过技能修正（当前按无技能计算），再判定暴击：攻方敏捷 ≥ 守方耐力 × 2，则伤害 ×2。战士的战斗补正：力量 ×2、耐力 ×1.5；其他属性补正 ×1，且补正只在战斗判定中使用。一般怪物、精英怪物与头目分别拥有 1、2、3 项属性补正。战斗经过两个回合后，从第 3 回合起可以逃跑；逃跑会随机丢失行囊中一半物品（按总件数向上取整）和一半金币（向上取整），直接回到灰灯镇并结束本次地下城行程，已装备的物品不会丢失。</p></section>' +
      '<section class="help-section"><h3>装备、铁匠、商店与旅店</h3><p>装备栏共五个，不限制装备类型：五个空栏位依次接收任意装备，可以同时装备多把剑或多套盔甲。装备只增加属性点，不直接提供伤害或暴击特效。耐力装备会临时提高最大 HP：在安全区换装时当前 HP 同步增加，在其他区域只按新上限截断。铁匠可以用两件加成数值相同的装备合成一件提升 1 点加成的装备，最高 +10；属性相同则保持该属性，属性不同则从六种属性中随机生成；装备类型跟随第一件。商店货物每天刷新，一星出售 +1/+2 装备，二星 +3，三星 +4；同一种装备可以重复购买。买价和卖价都受魅力影响，基础卖价是基础买价的一半。旅店可以连续休息，每次花 5 金币并推进一天，回满 HP、改变心境，直到金币不足；营地每次到访只能调整一次心境。</p></section>' +
      '<section class="help-section"><h3>存档与重开</h3><p>手动存读档只在灰灯镇；五个手动存档位以外，还有一条只用于防丢档的自动记录。v0.2 存档会在读取时自动换算经验并继续使用，更早的旧版记录不互通。在手机上点「更多」里的「重新开始」，电脑上用右下角的同名按钮。重开会重置自动记录，保留五个手动存档。冒险者倒下后可以读取一份灰灯镇的手动存档，或者重新开始。</p></section>';
    const bodyWithDev = body + '<section class="help-section"><h3>开发者模式</h3><p>手机点「更多」里的「开发者模式」，电脑点顶栏「开发者」。输入口令可调整经验、等级、属性，添加或移除装备，直达任意地下城楼层，或指定任意怪物开始测试战。开发者改动会直接写进当前自动记录，建议先手动存档。</p></section>';
    return modalShell('规则摘要', bodyWithDev, '<button type="button" class="btn btn-outline" data-action="close-modal">知道了</button>', true);
  }

  function renderConfirmNewModal() {
    const title = modal.title || '开始新的冒险';
    const message = modal.message || '当前已经有一条自动记录。开始新游戏会覆盖它，并立刻翻开新的一页；五个手动存档不会受影响。';
    const confirmLabel = modal.confirmLabel || '开始新游戏';
    return modalShell(title,
      '<p class="modal-lead">' + esc(message) + '</p>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn btn-outline" data-action="close-modal">先不开始</button>' +
        '<button type="button" class="btn btn-primary" data-action="confirm-new-game">' + esc(confirmLabel) + '</button>' +
      '</div>', '', false);
  }

  function renderDungeonModal() {
    const choices = E.getDungeonChoices(state);
    const cards = choices.map(function (choice) {
      const starText = D.STAR_LABELS[choice.starRequired] || ('第 ' + choice.starRequired + ' 星');
      const stateText = choice.unlocked
        ? (choice.cleared ? '试炼已通过 · 可重复挑战' : '已解锁')
        : ('需要 ' + starText);
      return '<article class="dungeon-card' + (choice.unlocked ? '' : ' is-locked') + '">' +
        '<div class="dungeon-card-head">' +
          '<div><h3>' + esc(choice.name) + '</h3>' +
            '<p>' + esc(choice.familyLabel) + ' · ' + choice.floors + ' 层 · 头目：' + esc(choice.bossName) + '</p></div>' +
          '<span class="dungeon-star">' + esc(starText) + '</span>' +
        '</div>' +
        '<div class="dungeon-card-foot">' +
          '<span class="dungeon-state">' + esc(stateText) + '</span>' +
          (choice.unlocked
            ? '<button type="button" class="btn btn-primary" data-action="enter-dungeon" data-stage="' + choice.stage + '">进入地下城</button>'
            : '<button type="button" class="btn btn-outline" disabled>尚未解锁</button>') +
        '</div>' +
      '</article>';
    }).join('');
    const body = '<p class="modal-lead">选择一座地下城。每座地下城分三层，每层九个地点；进入后这一层会重新生成。</p>' +
      '<div class="dungeon-list">' + cards + '</div>' +
      '<p class="modal-note">地下城的试炼在冒险公会接取。通过一个阶段的试炼，才会开放下一座地下城。</p>';
    return modalShell('选择地下城', body, '<button type="button" class="btn btn-outline" data-action="close-modal">取消</button>', true);
  }

  function renderRenameModal() {
    const current = state ? state.player.name : '';
    const body = '<div class="rename-row">' +
        '<label class="rename-label" for="rename-input">冒险者的名字</label>' +
        '<input id="rename-input" class="rename-input" type="text" maxlength="12" value="' + esc(current) +
          '" autocomplete="off" spellcheck="false" enterkeyhint="done" autofocus>' +
      '</div>' +
      '<p class="modal-note">1 到 12 个字符。改名会同步进之后的手动存档和自动记录。</p>';
    return modalShell('修改名字', body,
      '<button type="button" class="btn btn-outline" data-action="close-modal">取消</button>' +
      '<button type="button" class="btn btn-primary" data-action="rename-confirm">确认改名</button>', false);
  }

  function renderDevModal() {
    if (!devUnlocked) {
      const body = '<p class="modal-lead">开发者模式需要密码。解锁后可以调整经验、等级、属性，添加或移除装备，直接进入任意地下城楼层，或指定任意怪物开始测试战斗。</p>' +
        '<div class="dev-pass-row"><label for="dev-password">开发者密码</label>' +
          '<input id="dev-password" class="dev-input" type="password" maxlength="64" enterkeyhint="done" autocomplete="off">' +
        '</div>' +
        '<p class="modal-note">开发者模式会直接修改当前自动记录，建议先手动存档。</p>';
      return modalShell('开发者模式', body,
        '<button type="button" class="btn btn-outline" data-action="close-modal">取消</button>' +
        '<button type="button" class="btn btn-primary" data-action="dev-unlock">解锁</button>', true);
    }
    const p = state.player;
    const xp = E.getXpInfo(state);
    const stats = E.getAttributesView(p);
    const attrOptions = D.ATTRIBUTES.map(function (a) {
      return '<option value="' + a.key + '">' + esc(a.name) + '</option>';
    }).join('');
    const slotOptions = Object.keys(D.GEAR_SLOT_LABELS).map(function (slot) {
      return '<option value="' + slot + '">' + esc(D.GEAR_SLOT_LABELS[slot]) + '</option>';
    }).join('');
    const enemyOptions = Object.keys(D.ENEMIES).map(function (id) {
      const e = D.ENEMIES[id];
      const stage = D.DUNGEONS[e.stage];
      return '<option value="' + esc(id) + '">' + esc(e.name) + '（' + esc(stage ? stage.name : '未知') + '）</option>';
    }).join('');
    const stageOptions = [1, 2, 3].map(function (s) {
      return '<option value="' + s + '">' + esc(D.DUNGEONS[s].name) + '</option>';
    }).join('');
    const floorOptions = [1, 2, 3].map(function (f) {
      return '<option value="' + f + '">第 ' + f + ' 层</option>';
    }).join('');
    const attrRows = stats.map(function (a) {
      return '<div class="dev-attr-row">' +
          '<span class="dev-attr-name">' + esc(a.name) + '</span>' +
          '<span class="dev-attr-value">' + a.tier + '阶 ' + a.points + '点' + (a.gear ? '（装备 +' + a.gear + '）' : '') + '</span>' +
          '<span class="dev-attr-actions">' +
            '<button type="button" class="btn btn-small btn-outline" data-action="dev-attr" data-attr="' + a.key + '" data-part="tier" data-delta="-1">阶−</button>' +
            '<button type="button" class="btn btn-small btn-outline" data-action="dev-attr" data-attr="' + a.key + '" data-part="tier" data-delta="1">阶+</button>' +
            '<button type="button" class="btn btn-small btn-outline" data-action="dev-attr" data-attr="' + a.key + '" data-part="points" data-delta="-1">点−</button>' +
            '<button type="button" class="btn btn-small btn-outline" data-action="dev-attr" data-attr="' + a.key + '" data-part="points" data-delta="1">点+</button>' +
          '</span>' +
        '</div>';
    }).join('');
    const itemRows = p.inventory.length ? p.inventory.map(function (entry) {
      const item = D.ITEMS[entry.id];
      if (!item) return '';
      return '<div class="dev-item-row"><span>' + esc(item.name) + (entry.qty > 1 ? ' ×' + entry.qty : '') + '</span>' +
        '<button type="button" class="btn btn-small btn-outline" data-action="dev-remove-item" data-item="' + esc(entry.id) + '">移除 1 件</button></div>';
    }).join('') : '<p class="empty-state">行囊里空空的。</p>';
    const body = '<div class="dev-status">Lv.' + p.level + ' · 经验 ' + p.xp +
        (xp.maxed ? '（满级）' : ' / ' + xp.next) + ' · 金币 ' + p.gold + ' · 可分配属性点 ' + p.unspentAttr + '</div>' +
      '<section class="dev-section"><h3>角色与经验</h3>' +
        '<div class="dev-button-row">' +
          '<button type="button" class="btn btn-small btn-outline" data-action="dev-xp" data-delta="-25">经验 −25</button>' +
          '<button type="button" class="btn btn-small btn-outline" data-action="dev-xp" data-delta="25">经验 +25</button>' +
          '<button type="button" class="btn btn-small btn-outline" data-action="dev-xp" data-delta="100">经验 +100</button>' +
          '<button type="button" class="btn btn-small btn-outline" data-action="dev-level" data-delta="-1">等级 −1</button>' +
          '<button type="button" class="btn btn-small btn-outline" data-action="dev-level" data-delta="1">等级 +1</button>' +
          '<button type="button" class="btn btn-small btn-outline" data-action="dev-heal">回满生命</button>' +
        '</div>' +
        '<div class="dev-form-row"><label>直接设定等级 <input id="dev-level-input" class="dev-input dev-input-small" type="number" min="1" max="' +
          D.CONSTANTS.MAX_LEVEL + '" value="' + p.level + '"></label>' +
          '<button type="button" class="btn btn-small btn-outline" data-action="dev-set-level">设定</button></div>' +
      '</section>' +
      '<section class="dev-section"><h3>基础属性 <small>开发者可超过正常上限</small></h3>' +
        '<div class="dev-attr-list">' + attrRows + '</div>' +
      '</section>' +
      '<section class="dev-section"><h3>添加装备</h3>' +
        '<div class="dev-form-row">' +
          '<label>类型 <select id="dev-gear-slot" class="dev-select">' + slotOptions + '</select></label>' +
          '<label>属性 <select id="dev-gear-attr" class="dev-select">' + attrOptions + '</select></label>' +
          '<label>加成 <input id="dev-gear-bonus" class="dev-input dev-input-small" type="number" min="1" max="' +
            D.CONSTANTS.MAX_GEAR_BONUS + '" value="3"></label>' +
          '<label>数量 <input id="dev-gear-qty" class="dev-input dev-input-small" type="number" min="1" max="99" value="1"></label>' +
          '<button type="button" class="btn btn-small btn-primary" data-action="dev-add-gear">添加</button>' +
        '</div>' +
      '</section>' +
      '<section class="dev-section"><h3>行囊物品</h3><div class="dev-item-list">' + itemRows + '</div></section>' +
      '<section class="dev-section"><h3>直达地下城</h3>' +
        '<div class="dev-form-row">' +
          '<label>地下城 <select id="dev-stage" class="dev-select">' + stageOptions + '</select></label>' +
          '<label>楼层 <select id="dev-floor" class="dev-select">' + floorOptions + '</select></label>' +
          '<button type="button" class="btn btn-small btn-primary" data-action="dev-enter-floor">传送到这一层</button>' +
        '</div>' +
      '</section>' +
      '<section class="dev-section"><h3>测试战斗</h3>' +
        '<div class="dev-form-row">' +
          '<label>敌人 <select id="dev-enemy" class="dev-select">' + enemyOptions + '</select></label>' +
          '<button type="button" class="btn btn-small btn-primary" data-action="dev-start-battle">开始战斗</button>' +
        '</div>' +
      '</section>' +
      '<p class="modal-note">开发者模式只在这台浏览器解锁，下次打开游戏仍保持解锁。测试战结束后会回到发起战斗前的页面。</p>';
    return modalShell('开发者模式', body,
      '<button type="button" class="btn btn-outline" data-action="dev-lock">锁定开发者模式</button>' +
      '<button type="button" class="btn btn-outline" data-action="close-modal">收起</button>', true);
  }

  function renderModal() {
    if (!modal) {
      window.BookUI.dialog('', '');
      return;
    }
    let html = '';
    if (modal.type === 'character') html = renderCharacterModal();
    else if (modal.type === 'save') html = renderSaveModal();
    else if (modal.type === 'help') html = renderHelpModal();
    else if (modal.type === 'confirm-new') html = renderConfirmNewModal();
    else if (modal.type === 'dungeon') html = renderDungeonModal();
    else if (modal.type === 'rename') html = renderRenameModal();
    else if (modal.type === 'dev') html = renderDevModal();
    else if (modal.type === 'status' || modal.type === 'journal') {
      const status = modal.type === 'status';
      html = modalShell(status ? '角色状态' : '掷骰与旅程',
        '<div class="panel-dark pocket-detail">' + (status ? renderCharacterPanel() : renderSidePanel()) + '</div>', '', false);
    } else if (modal.type === 'menu') {
      html = modalShell('冒险菜单',
        '<div class="menu-actions">' +
          '<button type="button" class="btn btn-outline" data-action="open-status">角色状态</button>' +
          (document.documentElement.dataset.web ? '<a class="btn btn-outline" href="offline.html" download="冒险之书-离线版.html">下载单文件离线版</a>' : '') +
          '<button type="button" class="btn btn-outline" data-action="open-dev">开发者模式</button>' +
          '<button type="button" class="btn btn-outline" data-action="go-title">回到标题</button>' +
          '<button type="button" class="btn btn-outline restart" data-action="restart-game">重新开始</button>' +
        '</div><p class="menu-description">' +
          (storageOk ? '进度自动保存在当前浏览器。回到灰灯镇后，可以另外保留五份手动存档。' : '本地存储不可用，关闭网页后会丢失进度。') +
        '</p>', '', false);
    } else if (modal.type === 'transfer') {
      const incoming = modal.incoming;
      html = modalShell('导入这个角色吗？',
        '<p class="modal-lead">' + esc(saveSummary(incoming)) + ' · 第 ' + incoming.world.day + ' 天 · ' +
        incoming.player.gold + ' 金</p><p>导入后会替换当前自动记录，五个手动存档保持不变。</p>' +
        '<div class="modal-actions"><button type="button" class="btn btn-outline" data-action="close-modal">取消</button>' +
        '<button type="button" class="btn btn-primary" data-action="confirm-import">导入并继续</button></div>', '', false);
    } else if (modal.type === 'overwrite' || modal.type === 'flee') {
      const flee = modal.type === 'flee';
      html = modalShell(flee ? '要撤回灰灯镇吗？' : '覆盖存档 NO.' + modal.slot + '？',
        '<p class="modal-lead">' + (flee
          ? '逃跑会损失一半金币和行囊中一半的物品，数量向上取整。身上的装备会保留。'
          : esc(modal.summary) + '。覆盖后无法恢复原来的进度。') + '</p>' +
        '<div class="modal-actions"><button type="button" class="btn btn-outline" data-action="close-modal">取消</button>' +
        '<button type="button" class="btn btn-primary" data-action="' + (flee ? 'confirm-flee' : 'confirm-overwrite') + '">' +
          (flee ? '确认逃跑' : '确认覆盖') + '</button></div>', '', false);
    }
    window.BookUI.dialog(modal.type, html);
  }

  function closeModal() {
    if (modal && modal.backTo) {
      modal = { type: modal.backTo, titleScreen: modal.titleScreen };
      renderModal();
      return;
    }
    modal = null;
    renderModal();
  }

  /* ------------------------------------------------------------------ *
   * 主渲染
   * ------------------------------------------------------------------ */
  function render() {
    if (!state) {
      $('story-panel').removeAttribute('data-screen');
      $('toast-root').textContent = '';
      forgeSelection = { first: '', second: '' };
      $('title-screen').classList.remove('is-hidden');
      $('app').classList.add('is-hidden');
      renderTitle();
      renderModal();
      return;
    }
    $('title-screen').classList.add('is-hidden');
    $('app').classList.remove('is-hidden');
    $('topbar-location').textContent = locationLabel(state);
    const goldValue = $('top-gold-value');
    if (goldValue) goldValue.textContent = state.player.gold;
    $('character-panel').innerHTML = renderCharacterPanel();
    const story = $('story-panel');
    const previousTop = story.scrollTop;
    const sameScene = story.dataset.screen === state.screen;
    if (!sameScene) {
      $('toast-root').textContent = '';
      forgeSelection = { first: '', second: '' };
    }
    story.dataset.screen = state.screen;
    story.dataset.phase = state.combat ? state.combat.phase : '';
    story.innerHTML = renderScene();
    window.AdventureTown.render(story);
    $('side-panel').innerHTML = renderSidePanel();
    window.BookUI.status(state.player, E.maxHp(state.player), E.moodLabel(state.player.mood));
    renderModal();
    if (window.matchMedia('(max-width: 1080px)').matches) {
      story.scrollTop = sameScene ? previousTop : 0;
    } else {
      story.scrollTop = 0;
      const actionRow = story.querySelector('.action-row');
      if (actionRow) {
        const storyRect = story.getBoundingClientRect();
        const actionRect = actionRow.getBoundingClientRect();
        if (actionRect.bottom > storyRect.bottom - 12) {
          story.scrollTop += actionRect.bottom - storyRect.bottom + 12;
        }
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * 状态切换与操作
   * ------------------------------------------------------------------ */
  function hideTitle() {
    $('title-screen').classList.add('is-hidden');
    $('app').classList.remove('is-hidden');
  }
  function startNewGame() {
    state = E.newGame();
    modal = null;
    hideTitle();
    saveAuto();
    render();
    notify('新的冒险开始了。', 'good');
  }
  function loadSlot(index) {
    const data = getSlots()[index - 1];
    if (!data || data.empty) {
      notify('这个存档位是空的。', 'bad');
      return;
    }
    if (state && !(state.screen === 'town' || state.screen === 'dead') && !(modal && modal.titleScreen)) {
      notify('只能在灰灯镇或冒险结束后读取手动存档。', 'bad');
      return;
    }
    state = data.state;
    modal = null;
    hideTitle();
    saveAuto();
    render();
    notify('已读取存档 NO.' + index + '。', 'good');
  }
  function saveToSlot(index) {
    if (!state || !E.canSaveManual(state)) {
      notify('手动存档只能在灰灯镇进行。', 'bad');
      return;
    }
    const ok = writeJSON(slotKey(index), { savedAt: Date.now(), state: state });
    if (!ok) {
      notify('保存失败：浏览器存储不可用。', 'bad');
      return;
    }
    renderModal();
    notify('已保存到存档 NO.' + index + '。', 'good');
  }
  function requestNewGame() {
    if (state && state.screen === 'dead') {
      startNewGame();
      return;
    }
    if (getAuto()) {
      modal = { type: 'confirm-new' };
      renderModal();
      return;
    }
    startNewGame();
  }
  function requestRestart() {
    if (!state) {
      startNewGame();
      return;
    }
    modal = {
      type: 'confirm-new',
      title: '重新开始',
      message: '重新开始会立刻开启一场全新的冒险：等级、属性、装备、金币和地窟进度都会重置，并覆盖当前的自动记录；五个手动存档不会受影响。',
      confirmLabel: '重新开始'
    };
    renderModal();
  }
  function goTitle() {
    state = null;
    modal = null;
    render();
  }
  function perform(fn, okMessage) {
    let result;
    try {
      result = fn();
    } catch (err) {
      console.error(err);
      notify('出了点小问题：' + (err && err.message ? err.message : '未知错误'), 'bad');
      return null;
    }
    if (result && result.ok === false) {
      notify(result.message || '现在不能这么做。', 'bad');
      return null;
    }
    saveAuto();
    render();
    if (okMessage) {
      notify(typeof okMessage === 'function' ? okMessage(result) : okMessage, 'good');
    }
    return result;
  }

  async function handleAction(action, el) {
    switch (action) {
      case 'continue-auto': {
        const auto = getAuto();
        if (!auto) { notify('没有可继续的自动记录。', 'bad'); renderTitle(); return; }
        state = auto.state; modal = null; hideTitle(); render();
        break;
      }
      case 'new-game': requestNewGame(); break;
      case 'restart-game': requestRestart(); break;
      case 'confirm-new-game': startNewGame(); break;
      case 'open-title-load': modal = { type: 'save', titleScreen: true }; renderModal(); break;
      case 'open-save': modal = { type: 'save', titleScreen: false }; renderModal(); break;
      case 'open-help': modal = { type: 'help' }; renderModal(); break;
      case 'open-menu': modal = { type: 'menu' }; renderModal(); break;
      case 'open-status': modal = { type: 'status' }; renderModal(); break;
      case 'open-journal': modal = { type: 'journal' }; renderModal(); break;
      case 'jump-section': window.BookUI.jump(readInt(el.dataset.section)); break;
      case 'open-character': modal = { type: 'character' }; renderModal(); break;
      case 'open-dev': modal = { type: 'dev' }; renderModal(); break;
      case 'close-modal': closeModal(); break;
      case 'go-title': goTitle(); break;
      case 'open-dungeon':
        modal = { type: 'dungeon' };
        renderModal();
        break;
      case 'open-guild': perform(function () { return E.openGuild(state); }); break;
      case 'open-smith': perform(function () { return E.openSmith(state); }); break;
      case 'open-rename':
        modal = { type: 'rename', backTo: modal ? modal.type : null };
        renderModal();
        break;
      case 'rename-confirm': {
        const input = $('rename-input');
        const name = input ? input.value : '';
        const backTo = modal && modal.backTo ? modal.backTo : null;
        const result = perform(function () { return E.renamePlayer(state, name); }, function (res) {
          return '名字已改为「' + (res && res.name ? res.name : state.player.name) + '」。';
        });
        if (result) {
          modal = backTo ? { type: backTo } : null;
          render();
        }
        break;
      }
      case 'enter-dungeon': {
        const stage = readInt(el.getAttribute('data-stage'), state.world.stage || 1);
        const result = perform(function () { return E.enterDungeon(state, stage); });
        if (result) {
          modal = null;
          render();
        }
        break;
      }
      case 'open-inn': perform(function () { return E.openInn(state); }); break;
      case 'open-shop': perform(function () { return E.openShop(state); }); break;
      case 'leave-subscreen': perform(function () { return E.leaveTownSubscreen(state); }); break;
      case 'return-town': perform(function () { return E.returnToTown(state); }); break;
      case 'leave-camp': perform(function () { return E.leaveCamp(state); }); break;
      case 'inn-rest': perform(function () { return E.restAtInn(state, 1); }, '你睡了一夜，精神好多了。'); break;
      case 'inn-drink': perform(function () { return E.restAtInn(state, -1); }, '你喝了几杯闷酒，脑子沉了下来。'); break;
      case 'accept-quest': {
        const questId = el.getAttribute('data-quest');
        perform(function () { return E.acceptQuest(state, questId); }, '已接取委托。');
        break;
      }
      case 'submit-quest': {
        const questId = el.getAttribute('data-quest');
        perform(function () { return E.submitQuest(state, questId); }, function (res) {
          return res && res.message ? res.message : '任务奖励已结算。';
        });
        break;
      }
      case 'buy': {
        const id = el.getAttribute('data-item');
        const item = D.ITEMS[id];
        const price = item ? E.getShopPrice(state, id) : 0;
        perform(function () { return E.buyItem(state, id); }, '已买下「' + (item ? item.name : id) + '」，花费 ' + price + ' 金币。');
        break;
      }
      case 'sell': {
        const id = el.getAttribute('data-item');
        const item = D.ITEMS[id];
        perform(function () { return E.sellItem(state, id); },
          function (res) { return '已卖出「' + (item ? item.name : id) + '」，获得 ' + (res && res.price ? res.price : 0) + ' 金币。'; });
        break;
      }
      case 'forge-toggle': {
        const itemId = el.getAttribute('data-item');
        const count = E.itemCount(state, itemId);
        if (forgeSelection.first === itemId && forgeSelection.second === '') {
          if (count >= 2) forgeSelection.second = itemId;
          else forgeSelection.first = '';
        } else if (forgeSelection.first === itemId && forgeSelection.second === itemId) {
          forgeSelection.first = '';
          forgeSelection.second = '';
        } else if (forgeSelection.second === itemId) {
          forgeSelection.second = '';
        } else if (!forgeSelection.first) {
          forgeSelection.first = itemId;
        } else if (!forgeSelection.second) {
          forgeSelection.second = itemId;
        } else {
          forgeSelection.first = itemId;
          forgeSelection.second = '';
        }
        render();
        break;
      }
      case 'forge-clear':
        forgeSelection = { first: '', second: '' };
        render();
        break;
      case 'forge-confirm': {
        if (!forgeSelection.first || !forgeSelection.second) {
          notify('先选择两件要合成的装备。', 'bad');
          break;
        }
        const result = perform(function () { return E.forgeItems(state, forgeSelection.first, forgeSelection.second); },
          function (res) { return '铁匠打出了「' + (res && res.resultName ? res.resultName : '新装备') + '」。'; });
        if (result) {
          forgeSelection = { first: '', second: '' };
          render();
        }
        break;
      }
      case 'explore-next': perform(function () { return E.startNextEvent(state); }); break;
      case 'choose-option': {
        const id = el.getAttribute('data-option');
        perform(function () { return E.chooseOption(state, id); });
        break;
      }
      case 'continue-result': perform(function () { return E.continueResult(state); }); break;
      case 'attack': perform(function () { return E.attack(state); }); break;
      case 'flee-combat':
        modal = { type: 'flee' };
        renderModal();
        break;
      case 'confirm-flee':
        if (!modal || modal.type !== 'flee') break;
        modal = null;
        perform(function () { return E.fleeCombat(state); }, function (res) {
          return res && res.message ? res.message : '你逃回了灰灯镇。';
        });
        break;
      case 'continue-combat': perform(function () { return E.continueCombat(state); }); break;
      case 'camp-rest-up':
      case 'camp-rest-down': {
        const direction = action === 'camp-rest-up' ? 1 : -1;
        const r = perform(function () { return E.campRest(state, direction); },
          function (res) { return res && res.ambush ? '营地遇袭！' : '这一夜暂时安静。'; });
        if (r && r.ambush) notify('地精斥候摸了过来！', 'bad');
        break;
      }
      case 'equip': {
        const id = el.getAttribute('data-item');
        const item = D.ITEMS[id];
        perform(function () { return E.equipItem(state, id); }, '已装备「' + (item ? item.name : id) + '」。');
        break;
      }
      case 'unequip': {
        const slot = el.getAttribute('data-slot');
        perform(function () { return E.unequipItem(state, slot); }, '已卸下装备。');
        break;
      }
      case 'use-potion': {
        const id = el.getAttribute('data-item');
        perform(function () { return E.usePotion(state, id); }, function (res) { return res && res.message ? res.message : '已经使用。'; });
        break;
      }
      case 'alloc': {
        const key = el.getAttribute('data-attr');
        perform(function () { return E.allocateAttribute(state, key); }, '属性点 +1。');
        break;
      }
      case 'rankup': {
        const key = el.getAttribute('data-attr');
        perform(function () { return E.rankUp(state, key); }, '升阶完成。');
        break;
      }
      case 'dev-unlock': {
        const input = $('dev-password');
        const password = input ? input.value : '';
        const pending = modal;
        const valid = window.verifyGameCode && await window.verifyGameCode(password.trim());
        if (pending !== modal) break;
        if (!valid) { notify('口令不正确。请核对当前版本的开发者口令。', 'bad'); break; }
        devUnlocked = true;
        try { window.localStorage.setItem(DEV_UNLOCK_KEY, '1'); } catch (err) { /* storage 不可用时仅本次解锁 */ }
        modal = { type: 'dev' };
        renderModal();
        notify('开发者模式已解锁。', 'good');
        break;
      }
      case 'dev-lock':
        devUnlocked = false;
        try { window.localStorage.removeItem(DEV_UNLOCK_KEY); } catch (err) { /* ignore */ }
        modal = null;
        render();
        notify('开发者模式已锁定。', 'good');
        break;
      case 'dev-xp': {
        const delta = readInt(el.getAttribute('data-delta'), 0);
        perform(function () { return E.devAdjustXp(state, delta); }, function (res) {
          return '经验已调整：当前 Lv.' + res.level + '，经验 ' + res.xp + '。';
        });
        break;
      }
      case 'dev-level': {
        const delta = readInt(el.getAttribute('data-delta'), 0);
        perform(function () { return E.devSetLevel(state, state.player.level + delta); }, function (res) {
          return '等级已设为 Lv.' + res.level + '。';
        });
        break;
      }
      case 'dev-set-level': {
        const input = $('dev-level-input');
        const level = input ? readInt(input.value, state.player.level) : state.player.level;
        perform(function () { return E.devSetLevel(state, level); }, function (res) {
          return '等级已设为 Lv.' + res.level + '。';
        });
        break;
      }
      case 'dev-attr': {
        const key = el.getAttribute('data-attr');
        const part = el.getAttribute('data-part');
        const delta = readInt(el.getAttribute('data-delta'), 0);
        perform(function () { return E.devAdjustAttribute(state, key, part, delta); }, function (res) {
          return '属性已调整为 ' + res.tier + ' 阶 ' + res.points + ' 点。';
        });
        break;
      }
      case 'dev-heal':
        perform(function () { return E.devHeal(state); }, '生命已回满。');
        break;
      case 'dev-add-gear': {
        const slot = $('dev-gear-slot') ? $('dev-gear-slot').value : 'weapon';
        const attrKey = $('dev-gear-attr') ? $('dev-gear-attr').value : 'str';
        const bonus = $('dev-gear-bonus') ? readInt($('dev-gear-bonus').value, 1) : 1;
        const qty = $('dev-gear-qty') ? readInt($('dev-gear-qty').value, 1) : 1;
        perform(function () { return E.devAddGear(state, slot, attrKey, bonus, qty); }, function (res) {
          return '已添加 ' + res.qty + ' 件装备。';
        });
        break;
      }
      case 'dev-remove-item': {
        const itemId = el.getAttribute('data-item');
        perform(function () { return E.devRemoveItem(state, itemId, 1); }, '已移除 1 件物品。');
        break;
      }
      case 'dev-enter-floor': {
        const stage = $('dev-stage') ? readInt($('dev-stage').value, 1) : 1;
        const floor = $('dev-floor') ? readInt($('dev-floor').value, 1) : 1;
        const result = perform(function () { return E.devEnterFloor(state, stage, floor); }, '已传送到指定楼层。');
        if (result) { modal = null; render(); }
        break;
      }
      case 'dev-start-battle': {
        const enemyId = $('dev-enemy') ? $('dev-enemy').value : '';
        const result = perform(function () { return E.devStartBattle(state, enemyId); }, '测试战斗开始。');
        if (result) { modal = null; render(); }
        break;
      }
      case 'export-game':
        if (state && E.canSaveManual(state)) {
          try { window.AdventureTransfer.download(state); }
          catch (_) { notify('导出未完成，请检查浏览器的文件下载设置。', 'bad'); }
        }
        break;
      case 'import-game':
        if ($('save-file')) $('save-file').click();
        break;
      case 'confirm-import': {
        if (!modal || modal.type !== 'transfer') break;
        const incoming = modal.incoming;
        if (!writeJSON(AUTO_KEY, { savedAt: Date.now(), state: incoming })) {
          notify('浏览器无法保存，未替换当前进度。', 'bad');
          break;
        }
        state = incoming;
        modal = null;
        $('story-panel').removeAttribute('data-screen');
        render();
        notify('已导入「' + state.player.name + '」的镇口进度。', 'good');
        break;
      }
      case 'save-slot': {
        const index = readInt(el.getAttribute('data-slot'), 1);
        const slot = getSlots()[index - 1];
        if (slot.empty) saveToSlot(index);
        else {
          modal = { type: 'overwrite', slot: index, summary: saveSummary(slot.state), backTo: 'save' };
          renderModal();
        }
        break;
      }
      case 'confirm-overwrite': {
        if (!modal || modal.type !== 'overwrite') break;
        const index = modal.slot;
        modal = { type: 'save' };
        renderModal();
        saveToSlot(index);
        break;
      }
      case 'load-slot': {
        const index = readInt(el.getAttribute('data-slot'), 1);
        loadSlot(index);
        break;
      }
      default: break;
    }
  }

  function handleClick(event) {
    if (event.target && event.target.classList && event.target.classList.contains('modal-backdrop')) {
      closeModal();
      return;
    }
    const el = event.target.closest ? event.target.closest('[data-action]') : null;
    if (!el) return;
    if (el.disabled) return;
    event.preventDefault();
    handleAction(el.getAttribute('data-action'), el);
  }

  function handleKeydown(event) {
    if (event.isComposing || !modal) return;
    if (event.key === 'Enter' && (event.target.id === 'rename-input' || event.target.id === 'dev-password')) {
      event.preventDefault();
      handleAction(modal.type === 'rename' ? 'rename-confirm' : 'dev-unlock', event.target);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
    }
  }

  function bindEvents() {
    document.addEventListener('change', async function (event) {
      const input = event.target;
      if (input.id !== 'save-file' || !input.files[0] || !modal || modal.type !== 'save') return;
      const origin = modal;
      const file = input.files[0];
      input.value = '';
      try {
        const incoming = await window.AdventureTransfer.read(file);
        if (origin !== modal) return;
        modal = { type: 'transfer', incoming, backTo: 'save', titleScreen: origin.titleScreen };
        renderModal();
      } catch (_) {
        if (origin === modal) notify('无法读取文件。请选择从镇口导出的 JSON 存档。原进度未改变。', 'bad');
      }
    });
    document.addEventListener('click', handleClick);
    document.addEventListener('keydown', handleKeydown);
    window.BookUI.bind(closeModal);
    // Actions save synchronously. A stale tab must never write its older game when it closes.
    window.addEventListener('storage', function (event) {
      if (event.key !== AUTO_KEY) return;
      if (!state) renderTitle();
      else notify('另一个标签页更新了进度。回到标题，点「继续上次」可读取新记录。');
    });
  }

  function boot() {
    testStorage();
    try {
      devUnlocked = storageOk && window.localStorage.getItem(DEV_UNLOCK_KEY) === '1';
    } catch (err) {
      devUnlocked = false;
    }
    bindEvents();
    render();
  }

  boot();
})();
