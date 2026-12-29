/* 保留原技能卡和操作，小屏按类别、星级翻页。选中页只在本次打开期间保留。 */
(function () {
  'use strict';

  const columns = window.AdventureData.SKILL_COLUMNS;
  const symbols = {
    attack: 'M4 20l5-5m-4-4 8 8M8 14l10-11 3 0 0 4-11 10',
    defense: 'M12 2 4 5v6c0 5 4 9 8 11 4-2 8-6 8-11V5zM12 6v11',
    passive: 'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z',
    slots: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
  };
  let group;
  let star;

  function element(tag, name, label) {
    const node = document.createElement(tag);
    node.className = name;
    if (label) node.textContent = label;
    return node;
  }

  function choices(label) {
    const row = element('div', 'skill-choices');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', label);
    return row;
  }

  function render(root, same) {
    const body = root.querySelector('.modal-body');
    const tree = body.querySelector('.skill-tree');
    const cells = Array.from(tree.querySelectorAll('.skill-tree-cell'));
    const stars = Array.from(tree.querySelectorAll('.skill-tree-star'));
    if (!columns.length || !stars.length || cells.length !== stars.length * columns.length) return;
    if (!same) {
      group = columns[0].key;
      star = 1;
    }
    const meta = body.querySelector('.skill-head-line span').dataset;
    const head = root.querySelector('.modal-head');
    const sub = element('span', 'skill-profile', window.AdventureData.STAR_LABELS[meta.star] + ' · Lv.' + meta.level);
    const points = element('span', 'skill-points', '技能点 ' + meta.points);
    head.querySelector('.modal-title').before(sub);
    head.querySelector('.modal-close').before(points);

    const controls = element('div', 'skill-controls');
    const groups = choices('技能分类');
    const ranks = choices('技能星级');
    controls.append(groups, ranks);
    body.before(controls);
    const slots = body.querySelector('.skill-slots');
    const counts = element('span', 'skill-counts', slots.querySelector('.skill-slots-head span').textContent);
    controls.append(counts);
    const note = slots.querySelector('.skill-slot-note');
    if (meta.editable === 'true') {
      note.classList.add('skill-desktop-note');
      note.after(element('p', 'skill-slot-note skill-touch-note', '卸下后，到攻击、防御或技巧页选择已学的技能，点「装备」填入空槽。'));
    }
    slots.querySelectorAll('button').forEach(function (button) {
      button.setAttribute('aria-label', '卸下' + button.parentElement.firstChild.textContent.trim());
    });

    function select() {
      const current = columns.findIndex(function (item) { return item.key === group; });
      const showSlots = group === 'slots';
      body.classList.toggle('show-skill-slots', showSlots);
      ranks.hidden = showSlots;
      counts.hidden = !showSlots;
      for (const button of groups.children) {
        button.setAttribute('aria-pressed', String(button.dataset.skillGroup === group));
      }
      for (const button of ranks.children) {
        button.setAttribute('aria-pressed', String(Number(button.dataset.skillStar) === star));
      }
      cells.forEach(function (cell, i) {
        cell.classList.toggle('is-skill-page', !showSlots && i === (star - 1) * columns.length + current);
      });
      body.scrollTop = 0;
    }

    columns.concat({ key: 'slots', label: '技能槽' }).forEach(function (item) {
      const button = element('button', 'skill-tab', item.label);
      button.type = 'button';
      button.dataset.skillGroup = item.key;
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('aria-hidden', 'true');
      icon.setAttribute('viewBox', '0 0 24 24');
      const path = document.createElementNS(icon.namespaceURI, 'path');
      path.setAttribute('d', symbols[item.key]);
      icon.append(path);
      button.prepend(icon);
      button.addEventListener('click', function () { group = item.key; select(); });
      groups.append(button);
    });
    stars.forEach(function (label, i) {
      const button = element('button', 'skill-rank', label.textContent);
      button.type = 'button';
      button.dataset.skillStar = i + 1;
      if (i + 1 > Number(meta.star)) {
        button.classList.add('skill-preview');
        button.setAttribute('aria-label', label.textContent + '，未解锁，可预览');
      }
      button.addEventListener('click', function () { star = i + 1; select(); });
      ranks.append(button);
    });
    cells.forEach(function (cell, i) {
      const column = columns[i % columns.length];
      cell.querySelectorAll('h4').forEach(function (title) {
        title.dataset.kind = column.hint;
      });
    });
    body.classList.add('skill-pages');
    root.querySelector('.modal').classList.add('skill-book');
    select();
  }

  window.AdventureSkills = { render };
})();
