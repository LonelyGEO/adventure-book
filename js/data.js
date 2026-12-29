/*
 * 冒险之书 · 第四版试玩内容
 * 规则依据：规则与模板讨论稿v0.1.txt、2026-12-22 前确认的补充，以及试玩反馈01/02/03。
 * 未定义的数值（初始属性、商店价格、敌人数值等）是本版试玩自行填写的占位。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AdventureData = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ATTRIBUTES = [
    { key: 'str', name: '力量', glyph: '力', hint: '伤害来源；力量类事件判定。' },
    { key: 'int', name: '智力', glyph: '智', hint: '事件判定；战士不擅长。' },
    { key: 'agi', name: '敏捷', glyph: '敏', hint: '命中、暴击与敏捷类事件判定。' },
    { key: 'end', name: '耐力', glyph: '耐', hint: 'HP上限、伤害减免、抗暴击。' },
    { key: 'cha', name: '魅力', glyph: '魅', hint: '交易与社交；只能靠事件变化。' },
    { key: 'luck', name: '幸运', glyph: '运', hint: '宝箱、陷阱等幸运事件；随区域切换变化。' }
  ];

  const MOOD_BANDS = [
    { key: 'timid', min: 0, max: 39, label: '畏惧', short: '强制回避' },
    { key: 'conservative', min: 40, max: 49, label: '保守', short: '自由选择' },
    { key: 'cautious', min: 50, max: 59, label: '谨慎', short: '自由选择' },
    { key: 'bold', min: 60, max: 79, label: '激进', short: '自由选择' },
    { key: 'reckless', min: 80, max: 100, label: '鲁莽', short: '强制冒险' }
  ];

  const ZONES = {
    safe: { key: 'safe', label: '安全区', place: '灰灯镇', hint: '可以休息、交易、存档。' },
    neutral: { key: 'neutral', label: '中立区', place: '休息区', hint: '不保证安全，换装不能回血。' },
    danger: { key: 'danger', label: '危险区', place: '地下城', hint: '探索与战斗；死亡会结束本局。' }
  };

  const EQUIP_SLOTS = {
    weapon: { key: 'weapon', label: '装备 1' },
    shield: { key: 'shield', label: '装备 2' },
    armor: { key: 'armor', label: '装备 3' },
    helmet: { key: 'helmet', label: '装备 4' },
    accessory: { key: 'accessory', label: '装备 5' }
  };

  /* 装备本身的类型（与装备栏位置无关），用于名称、合成与开发者模式选择。 */
  const GEAR_SLOT_LABELS = {
    weapon: '武器',
    shield: '盾牌',
    armor: '护甲',
    helmet: '头盔',
    accessory: '饰品'
  };

  const STAR_LABELS = {
    1: '一星冒险者',
    2: '二星冒险者',
    3: '三星冒险者'
  };

  const CLASSES = {
    warrior: {
      id: 'warrior',
      name: '战士',
      hpFactor: 1.5,
      corrections: { str: 2, int: 1, agi: 1, end: 1.5, cha: 1, luck: 1 },
      starting: {
        attrs: {
          str: { tier: 1, points: 3 },
          int: { tier: 1, points: 1 },
          agi: { tier: 1, points: 3 },
          end: { tier: 1, points: 3 }
        },
        equipment: { weapon: 'old_sword', shield: null, armor: null, helmet: null, accessory: null },
        inventory: [{ id: 'healing_potion', qty: 1 }],
        gold: 25,
        mood: 55,
        level: 1,
        xp: 0
      },
      description: '把剑磨亮的人。力量与耐力都被训练过，但不太擅长解谜。'
    }
  };

  const ITEMS = {
    old_sword: {
      id: 'old_sword', name: '旧木剑', kind: 'equipment', slot: 'weapon',
      bonuses: { str: 1 }, price: 10, gearTier: 1, rarity: '凡品',
      description: '剑刃上有几道磨痕，握起来却还稳当。'
    },
    sharp_sword: {
      id: 'sharp_sword', name: '磨利的短剑', kind: 'equipment', slot: 'weapon',
      bonuses: { str: 2 }, price: 24, gearTier: 2, rarity: '凡品',
      description: '杂货铺老板亲自磨的，剑脊比旧木剑更亮。'
    },
    leather_armor: {
      id: 'leather_armor', name: '旧皮甲', kind: 'equipment', slot: 'armor',
      bonuses: { end: 1 }, price: 12, gearTier: 1, rarity: '凡品',
      description: '胸口补过一块新皮，刚好能多挡一下。'
    },
    bronze_charm: {
      id: 'bronze_charm', name: '青铜护符', kind: 'equipment', slot: 'accessory',
      bonuses: { agi: 1 }, price: 16, gearTier: 1, rarity: '凡品',
      description: '一块轻得几乎听不见响的旧护符。'
    },
    strength_band: {
      id: 'strength_band', name: '力量护腕', kind: 'equipment', slot: 'accessory',
      bonuses: { str: 1 }, price: 12, gearTier: 1, rarity: '破烂',
      description: '旧木箱里找到的护腕，内衬缝着一片薄铁。'
    },
    healing_potion: {
      id: 'healing_potion', name: '治疗药水', kind: 'consumable',
      effect: { heal: 16 }, price: 8,
      description: '恢复 16 点 HP，战斗中每回合最多使用一件道具。'
    },
    greater_healing_potion: {
      id: 'greater_healing_potion', name: '中级治疗药水', kind: 'consumable',
      effect: { heal: 50 }, price: 28,
      description: '恢复 50 点 HP，战斗中每回合最多使用一件道具。'
    },
    superior_healing_potion: {
      id: 'superior_healing_potion', name: '高级治疗药水', kind: 'consumable',
      effect: { heal: 120 }, price: 70,
      description: '恢复 120 点 HP，战斗中每回合最多使用一件道具。'
    }
  };

  /* ------------------------------------------------------------------ *
   * 装备图鉴：+1～+10、五个部位、六种属性，每个组合自动生成。
   * ------------------------------------------------------------------ */
  const GEAR_PRICE_BY_BONUS = [0, 12, 24, 45, 80, 130, 200, 300, 450, 650, 1000];
  const GEAR_RARITY = [null, '破烂', '凡品', '凡品', '精良', '精良', '精良', '史诗', '史诗', '传奇', '圣'];
  const GEAR_PREFIX = {
    1: ['破旧的', '裂口的', '生锈的', '粗糙的', '褪色的'],
    2: ['磨损的', '粗制的', '修过的', '笨重的', '旧铺的'],
    3: ['结实的', '凡品的', '刻纹的', '佣兵的', '行商的'],
    4: ['精良的', '精钢', '镶银的', '猎手的', '老兵的'],
    5: ['上佳的', '锻造的', '银纹的', '武艺的', '秘银的'],
    6: ['珍品的', '名匠的', '蓝钢的', '古旧的', '镶金的'],
    7: ['史诗的', '星陨', '古龙的', '风息的', '月影的'],
    8: ['传奇的', '龙牙', '赤焰的', '雷霆的', '暗夜的'],
    9: ['传说的', '破晓', '虚空', '永夜的', '王者的']
  };
  const GEAR_DESC = [null,
    '边角磨得发亮，勉强还能用。',
    '做工普通，但胜在结实。',
    '凡品中的上乘，寻常冒险者的装备。',
    '精良的锻打，握在手里分量正好。',
    '打磨细致，刃口泛着冷光。',
    '少见的名家手笔，价值不菲。',
    '据说是某位史诗英雄留下的旧物。',
    '传奇工匠的作品，世间少见。',
    '只在传说里出现过的装备。',
    '圣物。它的名字本身就带着光。'
  ];
  const GEAR_SLOT_NOUNS = {
    weapon: ['短剑', '长剑', '战斧', '战锤', '弯刀'],
    shield: ['圆盾', '鸢盾', '塔盾', '轻盾'],
    armor: ['皮甲', '锁甲', '板甲', '布袍'],
    helmet: ['皮盔', '铁盔', '战盔', '兜帽'],
    accessory: ['护符', '指环', '护腕', '腰带']
  };
  const GEAR_HOLY_NAMES = { weapon: '圣剑', shield: '圣盾', armor: '圣铠', helmet: '圣盔', accessory: '圣徽' };

  const ATTR_KEYS = ATTRIBUTES.map(function (a) { return a.key; });
  const ATTR_NAMES = {};
  ATTRIBUTES.forEach(function (a) { ATTR_NAMES[a.key] = a.name; });
  const SLOT_KEYS = Object.keys(EQUIP_SLOTS);
  const GEAR_CATALOG = [];
  const GEAR_BY_BONUS = {};

  for (let bonus = 1; bonus <= 10; bonus += 1) {
    GEAR_BY_BONUS[bonus] = [];
    const variants = bonus === 10 ? 1 : 2;
    for (let variant = 0; variant < variants; variant += 1) {
      ATTR_KEYS.forEach(function (attrKey) {
        SLOT_KEYS.forEach(function (slotKey) {
          const attrIndex = ATTR_KEYS.indexOf(attrKey);
          const slotIndex = SLOT_KEYS.indexOf(slotKey);
          const id = 'gear_' + slotKey + '_' + attrKey + '_' + bonus + '_' + variant;
          const nouns = GEAR_SLOT_NOUNS[slotKey];
          const noun = nouns[(attrIndex + variant + slotIndex) % nouns.length];
          let name;
          if (bonus === 10) {
            name = GEAR_HOLY_NAMES[slotKey] + '·' + ATTR_NAMES[attrKey];
          } else {
            const prefixList = GEAR_PREFIX[bonus];
            const prefix = prefixList[(attrIndex + variant + slotIndex) % prefixList.length];
            name = prefix + noun + '·' + ATTR_NAMES[attrKey];
          }
          const bonuses = {};
          bonuses[attrKey] = bonus;
          ITEMS[id] = {
            id: id,
            name: name,
            kind: 'equipment',
            slot: slotKey,
            bonuses: bonuses,
            price: GEAR_PRICE_BY_BONUS[bonus],
            gearTier: bonus,
            rarity: GEAR_RARITY[bonus],
            variant: variant,
            generated: true,
            description: GEAR_DESC[bonus]
          };
          GEAR_CATALOG.push(id);
          GEAR_BY_BONUS[bonus].push(id);
        });
      });
    }
  }

  const RANKS = {
    normal: { key: 'normal', label: '一般怪物', corrections: 1 },
    elite: { key: 'elite', label: '精英怪物', corrections: 2 },
    boss: { key: 'boss', label: '头目', corrections: 3 }
  };

  const POTION_TIERS = ['healing_potion', 'greater_healing_potion', 'superior_healing_potion'];

  /* ------------------------------------------------------------------ *
   * 三个阶段的盘面配置
   * ------------------------------------------------------------------ */
  const STAGE_CONFIGS = [
    {
      stage: 1,
      name: '雾灯地窟',
      family: 'goblin',
      familyLabel: '哥布林',
      normalTier: 1,
      eliteTier: 2,
      bossTier: 2,
      campName: '岩缝营地',
      resourceName: '雾灯矿苔',
      healItem: 'healing_potion',
      scale: { gold: 1, xp: 1, hp: 1 },
      thresholds: { common: [7, 12, 17], trap: [6, 11, 16], explore: [5, 10, 15] },
      enemyNames: {
        scout: '地精斥候', brute: '地精打手', archer: '地精弓手',
        mimic: '宝箱怪', elite: '地精萨满', boss: '锈甲地精头目'
      },
      enemyIntros: {
        scout: '它拖着木棒，鼻尖在空气里一抽一抽。',
        brute: '比普通地精壮一圈，肩上扛着缺口的大斧。',
        archer: '它躲在石柱后，弓弦被拉得吱吱作响。',
        mimic: '箱盖像下巴一样张开，里面全是细密的牙齿。',
        elite: '它披着湿漉漉的兽皮，手里的骨杖上挂着风干的爪子。',
        boss: '它把那柄卷刃的战斧从地上拖起来，锈甲缝里塞着暗红色的布条。'
      },
      floors: [
        { title: '第一层 · 潮湿回廊', intro: '油灯的光只能照到前面几步。石壁上渗着水，空气里有一股旧木头和铁锈混在一起的味道。' },
        { title: '第二层 · 苔石礼拜堂', intro: '台阶往下没入冷雾。石壁上开始出现褪色的刻痕，像有人在这里做过很久以前的礼拜。' },
        { title: '第三层 · 锈门祭台', intro: '雾更浓了。石阶尽头是一扇覆着锈迹的大门，门缝里有潮热的风吹出来。' }
      ],
      questRewards: {
        gather: { xp: 25, gold: 30 },
        hunt: { xp: 50, gold: 20, gearBonus: 2 },
        rescue: { xp: 100, gold: 70 },
        trial: { xp: 150, gold: 100, gearBonus: 3 }
      },
      texts: {
        chestTitle: '走廊里的旧木箱',
        chestIntro: '走廊尽头卡着一只旧木箱。箱盖上黏着几道新鲜的抓痕，锁扣锈死，木缝里透出一点潮湿的甜味。',
        chestOpen: '打开木箱', chestLeave: '离开木箱',
        chestLeaveText: '你贴着另一侧墙壁绕过木箱，把那些新鲜的抓痕留在身后。',
        chestCat: '箱盖猛地弹起，里面根本没有金银，只有一排尖牙和一条黏糊糊的舌头。',
        chestFail: '你刚撬开一道缝，箱内便喷出一股刺鼻的毒气，呛得你眼前发黑。',
        chestSuccess: '锁扣应声而开。里面躺着几枚沾灰的银币和一小瓶蓝色药水。',
        chestGreat: '你撬开箱盖，在夹层里摸到一小袋银币和一瓶蜡封完好的药水。',
        trapTitle: '石砖下的翻板',
        trapIntro: '走廊中段有一块颜色略深的石砖。砖缝里卡着半截断箭，周围的灰被扫得很干净。',
        trapAction: '用剑尖试探石砖', trapAvoid: '贴着墙根绕过去',
        trapAvoidText: '你尽量不踩那块石砖，贴着墙根慢慢挪了过去。',
        trapCat: '翻板啪地弹起，一截生锈的铁刺扎进你的小腿。你咬着牙把它拔了出来。',
        trapFail: '你慢了半步，脚踝被翻板边缘的铁片划开一道口子。',
        trapSuccess: '翻板在你脚下弹开，你侧身撑住墙壁，险险站稳。翻板边缘卡着几枚旧铜币。',
        trapGreat: '你一眼看穿机关，不但避开了翻板，还从卡簧里拆下一枚银币。',
        socialTitle: '受伤的佣兵',
        socialIntro: '一个披着灰斗篷的佣兵靠着墙坐下，左臂缠着渗血的布条。他抬头看了你一眼，手仍按在剑柄上。',
        socialAction: '上前搭话', socialLeave: '绕开他',
        socialLeaveText: '你按着剑柄从另一侧走过去，没有惊动他。',
        socialCat: '你的话让他越发警惕。他猛地站起来，剑尖抵住你的胸口。你花了几个银币才把话说圆。',
        socialFail: '他勉强扯了扯嘴角，却不愿多说。你只打听到这地窟里常有地精出没。',
        socialSuccess: '他放松了些，告诉你前面有头目活动的痕迹，还递来一小瓶药水。',
        socialGreat: '他被你逗笑了，告诉你一条避开巡逻的路线，还塞来一个小钱袋：“别死在下面。”',
        altarTitle: '雾中的祭坛',
        altarIntro: '拐角深处的石制祭坛被薄雾泡着。供台上刻着几枚磨损的符文，石缝里嵌着什么东西。',
        altarAction: '辨认祭坛上的符文', altarLeave: '离开祭坛',
        altarLeaveText: '你不想惊动雾里的什么东西，绕过祭坛继续往石门走去。',
        altarCat: '你碰到了一处错误的符文。祭坛喷出一股冷雾，顺着袖口直往骨头里钻。',
        altarFail: '符文在你眼里只是扭曲的刻痕。你什么也没看懂，还吸进了几口冷雾。',
        altarSuccess: '你看懂了几个重复的记号，顺着它们摸到一枚嵌在供台里的银币。',
        altarGreat: '你读出了关于“灰雾”的警告，也找到了藏在暗格里的小袋银币和一瓶药水。',
        scoutTitle: '拐角处的脚步声',
        scoutIntro: '拐角处传来鞋底蹭过碎石的声音。一个瘦小的地精拖着木棒走出来，鼻尖在空气里嗅了嗅。',
        scoutStrike: '先发制人', scoutStrikeText: '你抢先拔剑冲了出去，抢在它回头之前堵住了退路。',
        scoutHide: '屏住呼吸，等它走过去',
        scoutCat: '你脚下一粒碎石滚了出去。地精猛地回头，咧开嘴朝你扑来。',
        scoutFail: '它抽了抽鼻子，忽然把木棒转向你藏身的方向。',
        scoutSuccess: '它在你藏身的阴影前停了一瞬，又拖着木棒走远了。',
        scoutGreat: '你不只躲过了它，还从它掉在地上的皮袋里摸出两枚银币。',
        exploreTitle: '墙角的旧行囊',
        exploreIntro: '墙角堆着被踩烂的干草，半截旧行囊露在外面。有人走得匆忙，留下了一些东西。',
        exploreAction: '翻找旧行囊', exploreLeave: '不碰它',
        exploreLeaveText: '你没有去翻那半截旧行囊。',
        exploreCat: '行囊里弹起一根生锈的捕兽夹，咬住了你的手指。',
        exploreFail: '行囊里只有几块发霉的干粮，什么值钱的东西也没有。',
        exploreSuccess: '你在行囊夹层里摸出几枚铜币和一小块干粮。',
        exploreGreat: '行囊里藏着一小袋银币和一瓶完好的药水。',
        gatherTitle: '采集点',
        gatherIntroActive: '石缝里长着一簇发着微光的矿苔。告示牌上写着：此处可采集雾灯矿苔。',
        gatherIntroIdle: '石缝里的矿苔已经被采过了。告示牌上写着：先到冒险公会接取采集任务。',
        gatherAction: '小心采集矿苔',
        gatherCat: '你用力过猛，矿苔连着石根一起碎了，还惊动了石缝里的什么东西。',
        gatherFail: '你采下的矿苔断成了几截，没法交差。',
        gatherSuccess: '你完整地采下一簇雾灯矿苔，收进了行囊。',
        gatherGreat: '你找到一条长势最好的矿苔，采下了品相极好的一簇。',
        gatherIdleLeave: '离开', gatherIdleLeaveText: '你记下了这里的位置，决定改日再来。',
        rescueTitle: '受伤的冒险者',
        rescueIntroActive: '石柱旁靠着一个受伤的冒险者，肩上缠着渗血的布条。他看见你，勉强抬起手。',
        rescueIntroIdle: '石柱旁留着一摊干涸的血迹，之前在这里休息的人已经不在了。',
        rescueAction: '递上三瓶治疗药水', rescueLeave: '先离开',
        rescueLeaveText: '你记下了这里的位置，准备回镇上带足药水再来。',
        rescueIdleLeave: '继续赶路', rescueIdleLeaveText: '你没有在这里停留。',
        rescueHelpText: '你把三瓶治疗药水递给他。他喝下药水，脸色好了一些，郑重向你道谢。'
      }
    },
    {
      stage: 2,
      name: '黑水盗洞',
      family: 'bandit',
      familyLabel: '盗匪',
      normalTier: 3,
      eliteTier: 4,
      bossTier: 5,
      campName: '暗格营地',
      resourceName: '黑水盐晶',
      healItem: 'greater_healing_potion',
      scale: { gold: 3, xp: 3, hp: 2.5 },
      thresholds: { common: [11, 17, 23], trap: [10, 16, 22], explore: [9, 15, 21] },
      enemyNames: {
        scout: '盗匪斥候', brute: '盗匪刀手', archer: '盗匪弓手',
        mimic: '守财箱怪', elite: '盗匪术士', boss: '黑水盗首'
      },
      enemyIntros: {
        scout: '他贴着潮湿的岩壁摸过来，靴底几乎没有声音。',
        brute: '他掂着缺口的大刀，手腕上缠着磨烂的皮条。',
        archer: '他半跪在货箱后，弩箭已经搭上了弦。',
        mimic: '箱盖咧开一条缝，里面是交错的尖牙。',
        elite: '他披着绣银线的旧袍子，指尖夹着一枚烧黑的铜钱。',
        boss: '他坐在粮袋堆成的高座上，腰间的弯刀比别人的长出一截。'
      },
      floors: [
        { title: '第四层 · 黑水栈道', intro: '栈道贴着潮湿的岩壁向里延伸，脚下的木板被水泡得发黑，远处有火光在晃。' },
        { title: '第五层 · 被洗劫的货栈', intro: '货箱和破碎的木桶堆在两侧，地上散着商队留下的布条。' },
        { title: '第六层 · 盗火营', intro: '空气里有一股松脂和烤肉的味道。前面就是盗匪们扎营的地方。' }
      ],
      questRewards: {
        gather: { xp: 80, gold: 80 },
        hunt: { xp: 140, gold: 60, gearBonus: 3 },
        rescue: { xp: 240, gold: 180 },
        trial: { xp: 400, gold: 260, gearBonus: 4 }
      },
      texts: {
        chestTitle: '货栈里的钱箱',
        chestIntro: '倒塌的货架下压着一只包铁钱箱，锁扣上有几道被撬过的划痕。',
        chestOpen: '撬开钱箱', chestLeave: '离开钱箱',
        chestLeaveText: '你绕过散落的货箱，把那只钱箱留在倒塌的货架下。',
        chestCat: '钱箱盖猛地弹起，里面露出一圈细密的尖牙。',
        chestFail: '箱内喷出一股刺鼻的迷烟，呛得你直流眼泪。',
        chestSuccess: '暗格弹开，里面滚出几枚成色不错的银币。',
        chestGreat: '钱箱里除了银币，还有一小瓶用蜡封好的药水。',
        trapTitle: '松动的栈板',
        trapIntro: '栈道中间的木板颜色比两旁新，钉头被磨得发亮，底下传来空洞的回响。',
        trapAction: '用剑尖试探栈板', trapAvoid: '贴着栈道边缘绕过去',
        trapAvoidText: '你扶着潮湿的岩壁，一点一点挪过了那块栈板。',
        trapCat: '栈板翻转，你整个人向下一沉，卡在木刺之间。',
        trapFail: '你慢了一步，脚踝被翘起的铁钉划开一道口子。',
        trapSuccess: '栈板弹起又落下，你侧身站稳，在缝隙里摸到几枚旧铜币。',
        trapGreat: '你看穿了机关，从卡簧里拆下一枚银币。',
        socialTitle: '受伤的商队护卫',
        socialIntro: '一个披着湿斗篷的护卫靠着货箱，手臂上的伤口还在流血。他警惕地盯着你。',
        socialAction: '上前搭话', socialLeave: '绕开他',
        socialLeaveText: '你按着剑柄从另一侧走了过去。',
        socialCat: '你的话让他更加警惕，他低声骂了一句，你只好留下几枚银币赔罪。',
        socialFail: '他勉强回应了几句，却不愿透露更多。',
        socialSuccess: '他放松了些，告诉你前面有盗匪出没，还递来一瓶药水。',
        socialGreat: '他笑了一声，塞给你一小袋银币和一瓶药水。',
        altarTitle: '盗火祭坛',
        altarIntro: '石台上供着一盏不会熄灭的盗火，周围刻着歪歪扭扭的符文。',
        altarAction: '辨认祭坛上的符文', altarLeave: '离开祭坛',
        altarLeaveText: '你不想惊动这团火，绕过祭坛继续深入。',
        altarCat: '你碰到一处错误的符文，火焰猛地窜高，热浪扑在你脸上。',
        altarFail: '符文在你眼里只是乱刻的痕迹，你还吸进了几口呛人的烟。',
        altarSuccess: '你看懂了几组重复的记号，顺着它们摸到一枚嵌在石台里的银币。',
        altarGreat: '你读出了盗贼留下的暗记，也找到了藏在暗格里的银币和药水。',
        scoutTitle: '暗处的脚步声',
        scoutIntro: '潮湿的阴影里传来鞋底蹭过碎石的声音，一个盗匪正贴着墙根靠近。',
        scoutStrike: '先发制人', scoutStrikeText: '你抢先拔剑冲了出去，堵住了他的退路。',
        scoutHide: '屏住呼吸，等他走过去',
        scoutCat: '你的脚下一粒碎石滚了出去，盗匪猛地抽出短刀。',
        scoutFail: '他停下脚步，把目光转向你藏身的方向。',
        scoutSuccess: '他在阴影前停了一瞬，又贴着墙根走远了。',
        scoutGreat: '他不只走远了，还留下一个从腰间掉下的钱袋。',
        exploreTitle: '散落的货箱',
        exploreIntro: '被砸开的货箱散了一地，几件没被抢走的东西压在碎木下面。',
        exploreAction: '翻找碎木', exploreLeave: '不碰这些货箱',
        exploreLeaveText: '你绕过那些碎木，继续往里走。',
        exploreCat: '一块翘起的铁皮划破了你的手背，碎木下什么有用的东西也没有。',
        exploreFail: '你翻了半天，只找到几块发霉的干粮。',
        exploreSuccess: '你在碎木下翻出几枚银币和一小瓶药水。',
        exploreGreat: '你从最底下的暗格里摸出一小袋银币和一瓶完好的药水。',
        gatherTitle: '采集点',
        gatherIntroActive: '岩壁上结着一层灰白色的矿盐，阳光照不到的地方泛着微光。告示牌上写着：此处可采集黑水盐晶。',
        gatherIntroIdle: '岩壁上的矿盐已经被人采过了。告示牌上写着：先到冒险公会接取采集任务。',
        gatherAction: '采集黑水盐晶',
        gatherCat: '你一镐下去，盐晶碎成了粉末，还惊动了石缝里的什么东西。',
        gatherFail: '你撬下的盐晶碎得太厉害，没法交差。',
        gatherSuccess: '你小心地敲下一块完整的黑水盐晶，收进了行囊。',
        gatherGreat: '你找到一条矿盐脉络，采到了品相极好的黑水盐晶。',
        gatherIdleLeave: '离开', gatherIdleLeaveText: '你记下了这里的位置，决定改日再来。',
        rescueTitle: '受伤的商队护卫',
        rescueIntroActive: '一个被绑在柱子上的商队护卫低着头，听见脚步声才艰难地抬起脸。',
        rescueIntroIdle: '柱子上只剩一截断绳和干涸的血迹。',
        rescueAction: '割断绳索并递上三瓶治疗药水', rescueLeave: '先离开',
        rescueLeaveText: '你记下了这里的位置，准备回镇上带足药水再来。',
        rescueIdleLeave: '继续赶路', rescueIdleLeaveText: '你没有在这里停留。',
        rescueHelpText: '你割断绳索，把三瓶治疗药水递给他。他喝下药水，脸色好了一些，郑重向你道谢。'
      }
    },
    {
      stage: 3,
      name: '赤牙兽寨',
      family: 'orc',
      familyLabel: '兽人',
      normalTier: 5,
      eliteTier: 6,
      bossTier: 7,
      campName: '兽皮营地',
      resourceName: '赤牙矿草',
      healItem: 'superior_healing_potion',
      scale: { gold: 8, xp: 8, hp: 5 },
      thresholds: { common: [17, 25, 33], trap: [16, 24, 32], explore: [15, 23, 31] },
      enemyNames: {
        scout: '兽人斥候', brute: '兽人狂战士', archer: '兽人猎手',
        mimic: '骨牙宝箱', elite: '兽人祭司', boss: '赤牙兽人酋长'
      },
      enemyIntros: {
        scout: '他伏在石栏后，鼻息粗重，手里攥着一柄短矛。',
        brute: '他捶了捶胸口，骨制护腕发出沉闷的响声。',
        archer: '他站在高处，粗糙的长弓已经拉满。',
        mimic: '箱体上钉着一圈兽牙，缝隙里透出腥臭的热气。',
        elite: '他戴着插满羽毛的骨冠，脚下画着暗红色的图腾。',
        boss: '他披着整张兽皮，肩上的獠牙甲片比人的小臂还长。'
      },
      floors: [
        { title: '第七层 · 赤牙前哨', intro: '石墙上挂着一排兽骨，空气里满是烟火和牲畜的气味。前哨的守卫在暗处来回走动。' },
        { title: '第八层 · 骨角祭坛', intro: '地面被炭火烤得发烫，巨大兽骨的影子在墙上来回晃动。' },
        { title: '第九层 · 兽人王帐', intro: '最后一道兽皮帘挂在石门前。帘帐后面传来沉重的呼吸声和金属摩擦声。' }
      ],
      questRewards: {
        gather: { xp: 180, gold: 180 },
        hunt: { xp: 300, gold: 120, gearBonus: 4 },
        rescue: { xp: 500, gold: 400 },
        trial: { xp: 800, gold: 600, gearBonus: 5 }
      },
      texts: {
        chestTitle: '兽皮战利品箱',
        chestIntro: '兽皮帐篷的角落里放着一只钉满骨钉的战利品箱，箱盖上留着几道爪痕。',
        chestOpen: '撬开战利品箱', chestLeave: '离开战利品箱',
        chestLeaveText: '你绕过那只箱子，把兽皮帐篷里的东西留在身后。',
        chestCat: '箱盖猛地掀开，里面窜出一团腥热的气息和一圈尖牙。',
        chestFail: '箱内喷出一股呛人的骨粉，你咳得眼泪都出来了。',
        chestSuccess: '箱子里有几枚磨得发亮的银币和一卷旧布。',
        chestGreat: '箱底压着一小袋银币和一瓶用兽皮封好的药水。',
        trapTitle: '骨刺翻板',
        trapIntro: '石阶前的地面颜色发白，几根骨刺从砖缝里露出尖端。',
        trapAction: '小心试探地面', trapAvoid: '贴着墙根绕过去',
        trapAvoidText: '你贴着墙根慢慢挪过那段石阶，没有触发机关。',
        trapCat: '骨刺猛地从地面弹起，刺穿了你的靴子。',
        trapFail: '你慢了半步，小腿被一根骨刺划开一道血口。',
        trapSuccess: '你避开翻板，从石缝里摸到几枚旧铜币。',
        trapGreat: '你看穿机关，还从卡簧里拆下一枚银币。',
        socialTitle: '受伤的探险者',
        socialIntro: '一个披着破斗篷的探险者蹲在石壁旁，手臂上缠着染血的布条。他警惕地看着你。',
        socialAction: '上前搭话', socialLeave: '绕开他',
        socialLeaveText: '你按着武器从另一侧走过去，没有惊动他。',
        socialCat: '你的话让他更加紧张，他猛地站起来，手里的短刀抵住了你的胸口。你花了几个银币才把话说圆。',
        socialFail: '他勉强回应了几句，却不愿透露更多。',
        socialSuccess: '他放松了些，告诉你前面有兽人巡逻，还递来一瓶药水。',
        socialGreat: '他笑了一声，塞给你一小袋银币和一瓶药水。',
        altarTitle: '赤牙祭坛',
        altarIntro: '石台上堆着熄灭的炭火，兽骨围成的圈里刻着粗粝的图腾。',
        altarAction: '辨认祭坛上的图腾', altarLeave: '离开祭坛',
        altarLeaveText: '你不想惊动祭坛上的东西，绕过炭火继续往里走。',
        altarCat: '你碰到了一处错误的图腾，炭火猛地复燃，热浪扑在你脸上。',
        altarFail: '图腾在你眼里只是杂乱的刻痕，你还吸进了几口火星和烟灰。',
        altarSuccess: '你看懂了几组重复的记号，顺着它们摸到一枚嵌在石台里的银币。',
        altarGreat: '你读出了兽人留下的记号，还找到了藏在石缝里的小袋银币和药水。',
        scoutTitle: '阴影里的呼吸',
        scoutIntro: '石柱后传来压抑的呼吸声，一个兽人正贴着墙根靠近。',
        scoutStrike: '先发制人', scoutStrikeText: '你抢先冲了出去，在他反应过来之前堵住了退路。',
        scoutHide: '屏住呼吸，等他走过去',
        scoutCat: '你脚下的一粒碎石滚了出去，兽人猛地转过头。',
        scoutFail: '他停下脚步，把目光转向你藏身的方向。',
        scoutSuccess: '他在石柱前停了一瞬，又迈着沉重的步子走远了。',
        scoutGreat: '他不只走远了，还留下一个从腰间掉下的钱袋。',
        exploreTitle: '被遗弃的补给车',
        exploreIntro: '一辆断轴的木车歪在路边，车上的麻袋被划开，露出里面的干粮和布匹。',
        exploreAction: '翻找补给车', exploreLeave: '不碰这些补给',
        exploreLeaveText: '你绕过那辆断轴的木车，继续往深处走。',
        exploreCat: '车板下弹起一根生锈的捕兽夹，咬住了你的手指。',
        exploreFail: '你翻了半天，只找到几块发霉的干粮。',
        exploreSuccess: '你在麻袋底下翻出几枚银币和一小块干粮。',
        exploreGreat: '你从夹层里摸出一小袋银币和一瓶完好的药水。',
        gatherTitle: '采集点',
        gatherIntroActive: '石缝里长着一簇暗红色的矿草。告示牌上写着：此处可采集赤牙矿草。',
        gatherIntroIdle: '石缝里的矿草已经被采过了。告示牌上写着：先到冒险公会接取采集任务。',
        gatherAction: '小心采集矿草',
        gatherCat: '你用力过猛，矿草连着石根一起断了，还惊动了石缝里的什么东西。',
        gatherFail: '你采下的矿草断成了几截，没法交差。',
        gatherSuccess: '你完整地采下一簇赤牙矿草，收进了行囊。',
        gatherGreat: '你找到一条长势最好的矿脉，采下了品相极好的一簇。',
        gatherIdleLeave: '离开', gatherIdleLeaveText: '你记下了这里的位置，决定改日再来。',
        rescueTitle: '被困的斥候',
        rescueIntroActive: '一个斥候被藤蔓和兽筋缠在石柱上，肩上的伤口还在渗血。他听见脚步声，艰难地抬起脸。',
        rescueIntroIdle: '石柱上只剩一截断绳和干涸的血迹。',
        rescueAction: '割断绳索并递上三瓶治疗药水', rescueLeave: '先离开',
        rescueLeaveText: '你记下了这里的位置，准备回镇上带足药水再来。',
        rescueIdleLeave: '继续赶路', rescueIdleLeaveText: '你没有在这里停留。',
        rescueHelpText: '你割断兽筋，把三瓶治疗药水递给他。他喝下药水，脸色好了一些，郑重向你道谢。'
      }
    }
  ];

  const ENEMIES = {};
  const EVENTS = {};
  const DUNGEONS = {};
  const GUILD_QUESTS = {};
  const STAGE_BASE_XP = [0, 30, 90, 180];
  const STAGE_BASE_GOLD = [0, 5, 18, 45];

  function scaled(base, factor) {
    return Math.max(1, Math.floor(base * factor));
  }

  STAGE_CONFIGS.forEach(function (cfg) {
    const S = cfg.stage;
    const idPrefix = 's' + S;
    const evPrefix = 'S' + S + '_EV_';
    const t = cfg.normalTier;
    const scaleGold = function (n) { return scaled(n, cfg.scale.gold); };
    const scaleXp = function (n) { return scaled(n, cfg.scale.xp); };
    const scaleHp = function (n) { return -scaled(n, cfg.scale.hp); };

    /* ------------------------------ 敌人 ------------------------------ */
    function makeEnemy(kind, name, intro, rank, attrs, corrections) {
      const id = idPrefix + '_' + kind;
      const end = attrs.end;
      const hpFactor = rank === 'boss' ? 1.2 : (rank === 'elite' ? 1.15 : 1);
      const xpFactor = rank === 'boss' ? 5 : (rank === 'elite' ? 1.7 : 1);
      const goldFactor = rank === 'boss' ? 7 : (rank === 'elite' ? 2 : 1);
      const baseGold = STAGE_BASE_GOLD[S] * goldFactor;
      ENEMIES[id] = {
        id: id,
        name: name,
        stage: S,
        family: kind === 'mimic' ? 'mimic' : cfg.family,
        rank: rank,
        attrs: attrs,
        corrections: corrections,
        hp: Math.max(1, Math.floor((end.tier * 10 + end.points) * 3 * hpFactor)),
        xp: Math.round(STAGE_BASE_XP[S] * xpFactor),
        gold: [Math.max(1, Math.round(baseGold * 0.7)), Math.max(1, Math.round(baseGold * 1.3))],
        moodOnWin: rank === 'boss' ? 12 : (rank === 'elite' ? 8 : 5),
        intro: intro
      };
      return id;
    }

    const scout = makeEnemy('scout', cfg.enemyNames.scout, cfg.enemyIntros.scout, 'normal', {
      str: { tier: t, points: 3 }, int: { tier: t, points: 1 }, agi: { tier: t, points: 5 },
      end: { tier: t, points: 2 }, cha: { tier: 1, points: 1 }, luck: { tier: 1, points: 1 }
    }, { agi: 1.5 });
    const bruteTier = t + (S > 1 ? 1 : 0);
    const brute = makeEnemy('brute', cfg.enemyNames.brute, cfg.enemyIntros.brute, 'normal', {
      str: { tier: bruteTier, points: 5 }, int: { tier: t, points: 1 }, agi: { tier: t, points: 1 },
      end: { tier: bruteTier, points: 3 }, cha: { tier: 1, points: 1 }, luck: { tier: 1, points: 1 }
    }, { str: 2 });
    const archer = makeEnemy('archer', cfg.enemyNames.archer, cfg.enemyIntros.archer, 'normal', {
      str: { tier: t, points: 2 }, int: { tier: t, points: 2 }, agi: { tier: t, points: 6 },
      end: { tier: t, points: 1 }, cha: { tier: 1, points: 1 }, luck: { tier: 1, points: 1 }
    }, { agi: 1.5 });
    const mimic = makeEnemy('mimic', cfg.enemyNames.mimic, cfg.enemyIntros.mimic, 'normal', {
      str: { tier: t, points: 4 }, int: { tier: t, points: 1 }, agi: { tier: t, points: 2 },
      end: { tier: t, points: 3 }, cha: { tier: 1, points: 1 }, luck: { tier: 1, points: 1 }
    }, { str: 2 });
    const eliteTier = cfg.eliteTier;
    const elite = makeEnemy('elite', cfg.enemyNames.elite, cfg.enemyIntros.elite, 'elite', {
      str: { tier: eliteTier, points: 4 }, int: { tier: eliteTier, points: 2 }, agi: { tier: eliteTier, points: 3 },
      end: { tier: eliteTier, points: 4 }, cha: { tier: 1, points: 1 }, luck: { tier: 1, points: 1 }
    }, { str: 1.5, end: 1.5 });
    const bossTier = cfg.bossTier;
    const boss = makeEnemy('boss', cfg.enemyNames.boss, cfg.enemyIntros.boss, 'boss', {
      str: { tier: bossTier, points: 5 }, int: { tier: bossTier, points: 2 }, agi: { tier: bossTier, points: 2 },
      end: { tier: bossTier, points: 2 }, cha: { tier: 1, points: 1 }, luck: { tier: 1, points: 1 }
    }, { str: 2, agi: 1.5, end: 1.5 });

    /* ------------------------------ 事件 ------------------------------ */
    const tx = cfg.texts;
    const common = cfg.thresholds.common;
    const trap = cfg.thresholds.trap;
    const ex = cfg.thresholds.explore;

    EVENTS[evPrefix + 'CHEST'] = {
      id: evPrefix + 'CHEST', stage: S, category: 'event', force: true,
      title: tx.chestTitle, intro: tx.chestIntro,
      options: [
        {
          id: 'open', label: tx.chestOpen, tone: '冒险',
          roll: { attr: 'luck', thresholds: common },
          outcomes: {
            catastrophic: { text: tx.chestCat, combat: mimic },
            failure: { text: tx.chestFail, effects: { hp: scaleHp(6) } },
            success: { text: tx.chestSuccess, effects: { gold: scaleGold(10), xp: scaleXp(8) } },
            great: { text: tx.chestGreat, effects: { gold: scaleGold(18), xp: scaleXp(12), items: [{ id: cfg.healItem, qty: 1 }] } }
          }
        },
        {
          id: 'leave', label: tx.chestLeave, tone: '回避',
          outcomes: { always: { text: tx.chestLeaveText } }
        }
      ]
    };

    EVENTS[evPrefix + 'TRAP'] = {
      id: evPrefix + 'TRAP', stage: S, category: 'trap', force: true,
      title: tx.trapTitle, intro: tx.trapIntro,
      options: [
        {
          id: 'probe', label: tx.trapAction, tone: '冒险',
          roll: { attr: 'agi', thresholds: trap },
          outcomes: {
            catastrophic: { text: tx.trapCat, effects: { hp: scaleHp(14) } },
            failure: { text: tx.trapFail, effects: { hp: scaleHp(7) } },
            success: { text: tx.trapSuccess, effects: { gold: scaleGold(4), xp: scaleXp(4) } },
            great: { text: tx.trapGreat, effects: { gold: scaleGold(8), xp: scaleXp(6) } }
          }
        },
        {
          id: 'avoid', label: tx.trapAvoid, tone: '回避',
          outcomes: { always: { text: tx.trapAvoidText } }
        }
      ]
    };

    EVENTS[evPrefix + 'SOCIAL'] = {
      id: evPrefix + 'SOCIAL', stage: S, category: 'event', force: false,
      title: tx.socialTitle, intro: tx.socialIntro,
      options: [
        {
          id: 'talk', label: tx.socialAction, tone: '交谈',
          roll: { attr: 'cha', thresholds: common },
          outcomes: {
            catastrophic: { text: tx.socialCat, effects: { gold: -scaleGold(5) } },
            failure: { text: tx.socialFail, effects: { xp: scaleXp(4) } },
            success: { text: tx.socialSuccess, effects: { items: [{ id: cfg.healItem, qty: 1 }], xp: scaleXp(6) } },
            great: { text: tx.socialGreat, effects: { gold: scaleGold(10), items: [{ id: cfg.healItem, qty: 1 }], xp: scaleXp(10) } }
          }
        },
        {
          id: 'avoid', label: tx.socialLeave, tone: '回避',
          outcomes: { always: { text: tx.socialLeaveText } }
        }
      ]
    };

    EVENTS[evPrefix + 'ALTAR'] = {
      id: evPrefix + 'ALTAR', stage: S, category: 'event', force: true,
      title: tx.altarTitle, intro: tx.altarIntro,
      options: [
        {
          id: 'read', label: tx.altarAction, tone: '冒险',
          roll: { attr: 'int', thresholds: common },
          outcomes: {
            catastrophic: { text: tx.altarCat, effects: { hp: scaleHp(10) } },
            failure: { text: tx.altarFail, effects: { hp: scaleHp(4) } },
            success: { text: tx.altarSuccess, effects: { gold: scaleGold(8), xp: scaleXp(6) } },
            great: { text: tx.altarGreat, effects: { gold: scaleGold(15), xp: scaleXp(10), items: [{ id: cfg.healItem, qty: 1 }] } }
          }
        },
        {
          id: 'leave', label: tx.altarLeave, tone: '回避',
          outcomes: { always: { text: tx.altarLeaveText } }
        }
      ]
    };

    EVENTS[evPrefix + 'SCOUT'] = {
      id: evPrefix + 'SCOUT', stage: S, category: 'event', force: true,
      title: tx.scoutTitle, intro: tx.scoutIntro,
      options: [
        {
          id: 'strike', label: tx.scoutStrike, tone: '冒险',
          outcomes: { always: { text: tx.scoutStrikeText, combat: scout } }
        },
        {
          id: 'hide', label: tx.scoutHide, tone: '回避',
          roll: { attr: 'agi', thresholds: trap },
          outcomes: {
            catastrophic: { text: tx.scoutCat, combat: scout },
            failure: { text: tx.scoutFail, combat: scout },
            success: { text: tx.scoutSuccess, effects: { xp: scaleXp(5) } },
            great: { text: tx.scoutGreat, effects: { gold: scaleGold(3), xp: scaleXp(8) } }
          }
        }
      ]
    };

    EVENTS[evPrefix + 'EXPLORE'] = {
      id: evPrefix + 'EXPLORE', stage: S, category: 'explore', force: false,
      title: tx.exploreTitle, intro: tx.exploreIntro,
      options: [
        {
          id: 'search', label: tx.exploreAction, tone: '探索',
          roll: { attr: 'luck', thresholds: ex },
          outcomes: {
            catastrophic: { text: tx.exploreCat, effects: { hp: scaleHp(4) } },
            failure: { text: tx.exploreFail },
            success: { text: tx.exploreSuccess, effects: { gold: scaleGold(5), xp: scaleXp(4) } },
            great: { text: tx.exploreGreat, effects: { gold: scaleGold(10), xp: scaleXp(6), items: [{ id: cfg.healItem, qty: 1 }] } }
          }
        },
        {
          id: 'leave', label: tx.exploreLeave, tone: '回避',
          outcomes: { always: { text: tx.exploreLeaveText } }
        }
      ]
    };

    EVENTS[evPrefix + 'GATHER'] = {
      id: evPrefix + 'GATHER', stage: S, category: 'gather', force: false,
      title: tx.gatherTitle, intro: tx.gatherIntroActive,
      questType: 'gather', resourceName: cfg.resourceName,
      options: [
        {
          id: 'mine', label: tx.gatherAction, tone: '采集',
          roll: { attr: 'luck', thresholds: common },
          outcomes: {
            catastrophic: { text: tx.gatherCat },
            failure: { text: tx.gatherFail },
            success: { text: tx.gatherSuccess },
            great: { text: tx.gatherGreat }
          }
        }
      ]
    };

    EVENTS[evPrefix + 'GATHER_IDLE'] = {
      id: evPrefix + 'GATHER_IDLE', stage: S, category: 'gather', force: false,
      title: tx.gatherTitle, intro: tx.gatherIntroIdle,
      options: [
        { id: 'leave', label: tx.gatherIdleLeave, tone: '回避', outcomes: { always: { text: tx.gatherIdleLeaveText } } }
      ]
    };

    EVENTS[evPrefix + 'RESCUE'] = {
      id: evPrefix + 'RESCUE', stage: S, category: 'rescue', force: false,
      title: tx.rescueTitle, intro: tx.rescueIntroActive,
      questType: 'rescue',
      options: [
        {
          id: 'give', label: tx.rescueAction, tone: '帮助',
          requires: [{ id: 'healing_potion', qty: 3 }],
          outcomes: { always: { text: tx.rescueHelpText } }
        },
        {
          id: 'leave', label: tx.rescueLeave, tone: '回避',
          outcomes: { always: { text: tx.rescueLeaveText } }
        }
      ]
    };

    EVENTS[evPrefix + 'RESCUE_IDLE'] = {
      id: evPrefix + 'RESCUE_IDLE', stage: S, category: 'rescue', force: false,
      title: tx.rescueTitle, intro: tx.rescueIntroIdle,
      options: [
        { id: 'leave', label: tx.rescueIdleLeave, tone: '回避', outcomes: { always: { text: tx.rescueIdleLeaveText } } }
      ]
    };

    /* ------------------------------ 公会任务 ------------------------------ */
    const hunt = {
      id: idPrefix + '_hunt', stage: S, type: 'hunt', title: '讨伐任务',
      description: '讨伐 5 只' + cfg.familyLabel + '。可以反复回城、重新进入地下城来累计。',
      target: 5, family: cfg.family,
      reward: cfg.questRewards.hunt
    };
    const gatherQuest = {
      id: idPrefix + '_gather', stage: S, type: 'gather', title: '冒险采集',
      description: cfg.name + '第一层的采集点可以采集' + cfg.resourceName + '。幸运判定成功即可完成。',
      target: 1, reward: cfg.questRewards.gather
    };
    const rescue = {
      id: idPrefix + '_rescue', stage: S, type: 'rescue', title: '救援任务',
      description: cfg.name + '第二层有一名受伤的冒险者。带 3 瓶治疗药水去救他。',
      target: 1, requires: [{ id: 'healing_potion', qty: 3 }],
      reward: cfg.questRewards.rescue
    };
    const trial = {
      id: idPrefix + '_trial', stage: S, type: 'trial', title: '试炼任务',
      description: '完成其他三个任务后解锁。讨伐' + cfg.name + '第三层的' + cfg.enemyNames.boss + '。',
      target: 1, bossId: boss,
      reward: cfg.questRewards.trial
    };
    const quests = [gatherQuest, hunt, rescue, trial];
    GUILD_QUESTS[S] = quests;

    DUNGEONS[S] = {
      stage: S,
      name: cfg.name,
      family: cfg.family,
      familyLabel: cfg.familyLabel,
      starRequired: S,
      campName: cfg.campName,
      resourceName: cfg.resourceName,
      bossId: boss,
      bossName: cfg.enemyNames.boss,
      eliteId: elite,
      mimicId: mimic,
      enemyPool: [scout, brute, archer],
      eventPool: [evPrefix + 'CHEST', evPrefix + 'SOCIAL', evPrefix + 'ALTAR', evPrefix + 'SCOUT'],
      trapId: evPrefix + 'TRAP',
      exploreId: evPrefix + 'EXPLORE',
      gatherId: evPrefix + 'GATHER',
      gatherIdleId: evPrefix + 'GATHER_IDLE',
      rescueId: evPrefix + 'RESCUE',
      rescueIdleId: evPrefix + 'RESCUE_IDLE',
      floors: cfg.floors,
      quests: quests
    };
  });

  /* ------------------------------------------------------------------ *
   * 等级表（上限 100）与常量
   * ------------------------------------------------------------------ */
  const XP_TABLE = [0];
  for (let levelIndex = 1; levelIndex < 100; levelIndex += 1) {
    XP_TABLE.push(XP_TABLE[levelIndex - 1] + 5 * (levelIndex + 1));
  }
  const CHECK_CHARMS = { catastrophic: -2, failure: -1, success: 1, great: 2 };

  /* ------------------------------------------------------------------ *
   * 战士技能树（试玩反馈03）
   * 一星：2 个主动槽 + 1 个被动槽；每升一星，主动、被动各 +1 槽。
   * 主动技能按等级给出冷却；被动技能为常驻数值效果。
   * ------------------------------------------------------------------ */
  const SKILL_COLUMNS = [
    { key: 'attack', label: '攻击', hint: '主动技能' },
    { key: 'defense', label: '防御', hint: '主动技能' },
    { key: 'passive', label: '技巧', hint: '被动技能' }
  ];
  const MAX_SKILL_LEVEL = 5;
  const SKILLS = {
    slash: {
      id: 'slash', name: '挥砍', type: 'active', column: 'attack', star: 1,
      cooldown: [1, 1, 1, 1, 1],
      coeff: [0.5, 0.625, 0.75, 0.875, 1.0],
      description: '最基础的斩击。命中并造成伤害后，伤害再乘技能系数。'
    },
    charge: {
      id: 'charge', name: '冲撞', type: 'active', column: 'attack', star: 1,
      cooldown: [2, 2, 2, 2, 2],
      coeff: [0.4, 0.5, 0.6, 0.7, 0.8],
      stunTurns: 1,
      description: '撞向敌人。命中并造成伤害后，敌人下一回合眩晕空过。'
    },
    quick_slash: {
      id: 'quick_slash', name: '快速斩击', type: 'active', column: 'attack', star: 2,
      cooldown: [1, 1, 1, 1, 1],
      coeff: [0.2, 0.275, 0.35, 0.425, 0.5],
      repeat: true,
      maxHits: 4,
      description: '连续追斩：命中且造成伤害就继续判定，直到未命中、伤害为 0，或连续命中并造成 4 次伤害后停止。'
    },
    deadly_strike: {
      id: 'deadly_strike', name: '致命一击', type: 'active', column: 'attack', star: 2,
      cooldown: [3, 3, 3, 3, 3],
      coeff: [1.1, 1.2, 1.3, 1.4, 1.5],
      doubleRolls: true,
      description: '蓄力重击：命中与伤害各掷两次取高；暴击仍只掷一次。'
    },
    insight: {
      id: 'insight', name: '看破', type: 'active', column: 'attack', star: 3,
      cooldown: [4, 3, 2, 1, 0],
      reveal: true,
      description: '看穿敌人本回合准备使用的招式。'
    },
    counter_stance: {
      id: 'counter_stance', name: '反击姿态', type: 'active', column: 'attack', star: 3,
      cooldown: [6, 5, 4, 3, 2],
      values: [2, 3, 4, 5, 6],
      description: '进入反击姿态。持续期间使用招架，会必定挡下攻击并反击一次。'
    },
    parry: {
      id: 'parry', name: '招架', type: 'active', column: 'defense', star: 1,
      cooldown: [2, 2, 1, 1, 0],
      description: '守备本回合：作为守方时以耐力代替敏捷作命中判定，以力量代替耐力作减伤判定。'
    },
    emergency_heal: {
      id: 'emergency_heal', name: '紧急疗伤', type: 'active', column: 'defense', star: 2,
      cooldown: [10, 10, 10, 10, 10],
      healPct: [0.6, 0.7, 0.8, 0.9, 1.0],
      description: '立刻回复最大 HP 的一定比例。'
    },
    taunt: {
      id: 'taunt', name: '嘲讽', type: 'active', column: 'defense', star: 2,
      cooldown: [5, 4, 3, 2, 1],
      debuffTurns: 3,
      description: '与对手进行智力判定。若对手点数大于你，则使其随机一项属性补正失效 3 回合。'
    },
    immovable: {
      id: 'immovable', name: '不动如山', type: 'active', column: 'defense', star: 3,
      cooldown: [9, 8, 7, 6, 5],
      invulnerableTurns: 3,
      description: '接下来三个回合不会受到伤害。'
    },
    tough: {
      id: 'tough', name: '强健', type: 'passive', column: 'passive', star: 1,
      values: [5, 6, 7, 8, 9],
      description: '每次受到伤害时，固定减少对应点数的伤害。'
    },
    veteran: {
      id: 'veteran', name: '身经百战', type: 'passive', column: 'passive', star: 2,
      values: [1, 2, 3, 4, 5],
      description: '每次攻击命中判定成功，就临时增加对应点数的敏捷；战斗结束后清零。'
    },
    bloodthirst: {
      id: 'bloodthirst', name: '战意盎然', type: 'passive', column: 'passive', star: 2,
      values: [5, 6, 7, 8, 9],
      description: '每次攻击造成伤害后，回复对应点数的生命值。'
    },
    weapon_master: {
      id: 'weapon_master', name: '武器大师', type: 'passive', column: 'passive', star: 3,
      values: [1, 2, 3, 4, 5],
      description: '每件已装备的装备，其原有属性额外增加对应点数；装备越多，加成越多。'
    },
    sword_saint: {
      id: 'sword_saint', name: '剑圣', type: 'passive', column: 'passive', star: 3,
      values: [5, 6, 7, 8, 9],
      critMultiplier: 3,
      description: '敏捷增加对应点数，暴击伤害变为 3 倍。'
    }
  };
  const TRAINING = {
    name: '训练场',
    instructorName: '训练场教官',
    practiceCost: 50,
    skillResetCost: 100,
    attrResetCost: 100,
    winCharm: 1,
    winXp: 5
  };
  const CONSTANTS = {
    INN_COST: 5,
    INN_MOOD_DELTA: 10,
    CAMP_MOOD_DELTA: 10,
    CAMP_AMBUSH_DIE_MAX: 2,
    STARTING_NAME: '艾文',
    STARTING_PERSONALITY: '勇敢',
    SHOP_CHARM_DISCOUNT_PER_POINT: 0.05,
    SELL_PRICE_RATIO: 0.5,
    MAX_LEVEL: 100,
    MAX_ATTR_TIER: 9,
    MAX_ATTR_POINTS: 10,
    MAX_GEAR_BONUS: 10,
    STAGE_COUNT: 3,
    MAX_SKILL_LEVEL: 5
  };

  return {
    ATTRIBUTES, MOOD_BANDS, ZONES, EQUIP_SLOTS, GEAR_SLOT_LABELS, STAR_LABELS, CLASSES, ITEMS,
    GEAR_CATALOG, GEAR_BY_BONUS, RANKS, ENEMIES, EVENTS, DUNGEONS, GUILD_QUESTS,
    POTION_TIERS, XP_TABLE, CHECK_CHARMS, CONSTANTS,
    SKILL_COLUMNS, MAX_SKILL_LEVEL, SKILLS, TRAINING
  };
});
