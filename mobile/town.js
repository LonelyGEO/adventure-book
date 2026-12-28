/* 灰灯镇的窄屏工具栏。操作仍交给原游戏，分组选择只在本次到访期间保留。 */
(function () {
  'use strict';

  const narrow = window.matchMedia('(max-width: 1080px)');
  let screen = '';
  let group = null;
  let reading = false;
  let restore;

  function makeButton(label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn town-switch';
    button.textContent = label;
    return button;
  }

  function render(story) {
    if (screen !== story.dataset.screen) {
      group = null;
      reading = false;
    }
    screen = story.dataset.screen;
    if (story.querySelector('.town-strip')) return;
    restore = null;
    if (!narrow.matches || !['shop', 'guild', 'smith'].includes(screen)) return;

    const guild = screen === 'guild';
    const smith = screen === 'smith';
    const actions = story.querySelector('.action-row');
    const first = story.querySelector(guild ? '.guild-stage-list' : '.shop-block');
    if (!first || !actions) return;

    // 用原副标题展开场景文字。同屏交易、接任务、选材料时保留阅读状态。
    const subtitle = story.querySelector('.scene-sub');
    const prose = story.querySelector('.prose');
    const intro = document.createElement('details');
    const summary = document.createElement('summary');
    intro.className = 'town-intro';
    summary.textContent = subtitle.textContent;
    subtitle.replaceWith(intro);
    intro.append(summary, prose);
    intro.open = reading;
    intro.addEventListener('toggle', function () {
      if (intro.isConnected) reading = intro.open;
    });

    const strip = document.createElement('div');
    strip.className = 'town-strip';
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', guild ? '选择委托地区' : smith ? '铁匠铺操作' : '买卖物品');
    first.before(strip);

    // 滚动限于故事页，留出工具栏的高度，避免盖住首件商品或合成结果。
    function reveal(element, onlyUp) {
      const delta = element.getBoundingClientRect().top - story.getBoundingClientRect().top - strip.offsetHeight - 10;
      if (!onlyUp || delta < 0) story.scrollTop += delta;
    }

    const grouped = [];
    let repeat;
    if (smith) {
      const preview = story.querySelector('.forge-preview');
      const selected = story.querySelector('.forge-item.is-selected');
      let label = selected ? '已选 1 / 2' : '未选装备';
      if (preview) label = preview.classList.contains('is-ok') ? '查看合成' : '查看原因';
      const review = makeButton(label);
      review.disabled = !selected;
      review.addEventListener('click', function () {
        const target = preview || selected;
        reveal(target);
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      });
      strip.append(review, actions.querySelector('[data-action="forge-clear"]'));
      if (!preview && selected && selected.querySelector('.shop-qty')) {
        repeat = selected.querySelector('[data-action="forge-toggle"]');
        repeat.textContent = '再选一件';
      }
    } else {
      const panels = Array.from(story.querySelectorAll(guild ? '.guild-stage' : '.shop-block'));
      if (group === null) {
        group = 0;
        if (guild) {
          // 有任务时优先显示所在地区，否则默认显示最新解锁的地区。
          const active = panels.findIndex(function (panel) { return panel.querySelector('.is-ready, .is-active'); });
          const unlocked = panels.filter(function (panel) { return !panel.classList.contains('is-locked'); });
          group = active >= 0 ? active : Math.max(0, panels.indexOf(unlocked.pop()));
        }
      }
      function select(index) {
        group = index;
        grouped.forEach(function (entry, i) {
          entry.button.setAttribute('aria-pressed', String(i === index));
          entry.panel.classList.toggle('town-inactive', i !== index);
        });
      }
      panels.forEach(function (panel, index) {
        const label = guild ? panel.querySelector('h3').textContent : ['购买商品', '出售行囊'][index];
        const button = makeButton(label);
        button.addEventListener('click', function () {
          select(index);
          reveal(panel, true);
        });
        strip.append(button);
        grouped.push({ button, panel });
      });
      select(Math.min(group, panels.length - 1));
    }

    // 直接复用按钮，避免增加重复的回镇、清空或交易入口。
    strip.append(actions.querySelector('[data-action="leave-subscreen"]'));
    restore = function () {
      intro.replaceWith(subtitle);
      story.querySelector('.scene-body').prepend(prose);
      grouped.forEach(function (entry) { entry.panel.classList.remove('town-inactive'); });
      if (repeat) repeat.textContent = '重选';
      strip.querySelectorAll('[data-action]').forEach(function (button) { actions.append(button); });
      strip.remove();
    };
  }

  function onResize() {
    if (restore) restore();
    render(document.getElementById('story-panel'));
  }
  if (narrow.addEventListener) narrow.addEventListener('change', onResize);
  else narrow.addListener(onResize);

  window.AdventureTown = { render };
})();
