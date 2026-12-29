/* Touch viewport, focus, local navigation and scroll preservation for the existing game. */
(function () {
  'use strict';

  const byId = function (name) { return document.getElementById(name); };
  const root = byId('modal-root');
  const narrow = window.matchMedia('(max-width: 1080px)');
  const selector = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]';
  let returnFocus;
  let unwinding = false;
  let previous = null;

  function status(player, maximum, mood) {
    const hp = player.hp + '/' + maximum;
    byId('pocket-hp').textContent = hp;
    byId('pocket-remaining').style.width = Math.max(0, Math.min(100, player.hp / maximum * 100)) + '%';
    byId('pocket-mood').textContent = mood + ' ' + player.mood;
    byId('pocket-gold').textContent = player.gold;
    const skillPoints = byId('pocket-skills');
    skillPoints.textContent = player.unspentSkill;
    skillPoints.hidden = !player.unspentSkill;
    skillPoints.setAttribute('aria-label', '可分配技能点 ' + player.unspentSkill);
    const points = byId('pocket-points');
    points.textContent = player.unspentAttr;
    points.hidden = !player.unspentAttr;
    points.setAttribute('aria-label', '可分配属性点 ' + player.unspentAttr);
    document.querySelector('.pocket-status').setAttribute('aria-label',
      '角色状态，生命 ' + hp + '，心境 ' + mood + ' ' + player.mood + '，金币 ' + player.gold);
  }

  function viewport() {
    if (!root.dataset.modal) return;
    const vv = window.visualViewport;
    const height = vv ? vv.height : window.innerHeight;
    root.style.setProperty('--modal-height', height + 'px');
    root.style.setProperty('--modal-top', (vv ? vv.offsetTop : 0) + 'px');
    root.classList.toggle('is-short', height < 220);
    const input = document.activeElement;
    if (root.contains(input) && input.matches('input,select')) {
      input.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function markDialog() {
    if (!narrow.matches || unwinding || (history.state && history.state.bookDialog)) return;
    // Only a transient dialog gets a history entry. Game actions cannot be undone with Back.
    try { history.pushState({ bookDialog: true }, ''); } catch (_) { /* Local file or embedded browser. */ }
  }

  function focus(element) {
    if (element && element.isConnected && element.getClientRects().length) {
      element.focus({ preventScroll: true });
      return true;
    }
    return false;
  }

  function dialog(type, html) {
    const before = root.dataset.modal;
    if (!before && !type) return;
    const same = before === type;
    const active = document.activeElement;
    const oldBody = root.querySelector('.modal-body');
    const oldDialog = root.querySelector('.modal');
    const items = root.querySelector('.dev-item-list');
    const itemTop = same && items ? items.scrollTop : 0;
    const controls = [];
    let scroll = oldBody ? oldBody.scrollTop : 0;
    let outer = oldDialog ? oldDialog.scrollTop : 0;
    if (!type || !before) {
      if (type) returnFocus = active;
      byId('app').inert = !!type;
      byId('title-screen').inert = !!type;
      document.body.classList.toggle('has-modal', !!type);
    }
    if (!type) {
      root.textContent = '';
      delete root.dataset.modal;
      previous = null;
      if (!focus(returnFocus)) focus(byId('story-panel'));
      returnFocus = null;
      if (history.state && history.state.bookDialog && !unwinding) {
        unwinding = true;
        history.back();
      }
      return;
    }
    if (!same) {
      if (previous && previous.type === type) {
        scroll = previous.scroll;
        outer = previous.outer;
        previous = null;
      } else {
        previous = before ? { type: before, scroll: scroll, outer: outer } : null;
        scroll = 0;
        outer = 0;
      }
    } else if (type === 'dev') {
      root.querySelectorAll('select, input[type="number"]:not(#dev-level-input)').forEach(function (field) {
        controls.push([field.id, field.value]);
      });
    }
    root.dataset.modal = type;
    if (!same) byId('toast-root').textContent = '';
    root.innerHTML = html;
    if (type === 'skills' && window.AdventureSkills) window.AdventureSkills.render(root, same);
    markDialog();
    viewport();
    controls.forEach(function (pair) {
      const field = byId(pair[0]);
      if (field) field.value = pair[1];
    });
    const panel = root.querySelector('.modal');
    panel.tabIndex = -1;
    const body = root.querySelector('.modal-body');
    if (same && active && active.dataset.action) {
      const buttons = Array.from(root.querySelectorAll('button:not(:disabled)'));
      const copy = buttons.find(function (button) {
        return Object.keys(active.dataset).every(function (key) { return button.dataset[key] === active.dataset[key]; });
      });
      if (!focus(copy)) focus(panel);
    } else {
      focus(root.querySelector('[autofocus]') || panel);
    }
    body.scrollTop = scroll;
    panel.scrollTop = outer;
    const nextItems = root.querySelector('.dev-item-list');
    if (nextItems) nextItems.scrollTop = itemTop;
  }

  function jump(index) {
    const target = root.querySelectorAll('.manage-section-title')[index];
    if (!target) return;
    const body = root.querySelector(root.classList.contains('is-short') ? '.modal' : '.modal-body');
    body.scrollTop += target.getBoundingClientRect().top - body.getBoundingClientRect().top - 10;
    target.tabIndex = -1;
    focus(target);
  }

  function bind(closeModal) {
    if (history.state && history.state.bookDialog) {
      try { history.replaceState(null, ''); } catch (_) { /* unavailable */ }
    }
    window.addEventListener('popstate', function (event) {
      if (unwinding) {
        unwinding = false;
        if (root.dataset.modal) markDialog();
      } else if (root.dataset.modal && !(event.state && event.state.bookDialog)) {
        closeModal();
      }
    });
    window.addEventListener('resize', viewport);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', viewport);
      window.visualViewport.addEventListener('scroll', viewport);
    }
    document.addEventListener('keydown', function (event) {
      if (!root.dataset.modal || event.key !== 'Tab') return;
      const controls = Array.from(root.querySelectorAll(selector)).filter(function (el) { return el.getClientRects().length; });
      const index = controls.indexOf(document.activeElement);
      if (index === -1 || (event.shiftKey ? index === 0 : index === controls.length - 1)) {
        event.preventDefault();
        focus(event.shiftKey ? controls[controls.length - 1] : controls[0]);
      }
    });
  }

  window.BookUI = { bind, dialog, status, jump };
})();
