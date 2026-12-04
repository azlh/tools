/* ==========================================================================
   ui.js — 候选窗、虚拟键盘、状态栏、侧栏
   ========================================================================== */

(function () {
  'use strict';

  /* 平输键位：按声母 / 韵母在平输里的分工重排，不是 QWERTY */
  var KEY_ROWS = [
    ['b', 'p', 'd', 't', 'f', 'm', 'g', 'k', 'h'],
    ['a', 'o', 'e', 'i', 'u', 'y', 'n', 'l'],
    ['z', 'c', 's', 'j', 'q', 'x', 'r', 'w', 'v']
  ];

  var FN_KEYS = [
    { key: 'Escape', label: 'Esc', cls: 'key--fn' },
    { key: ',', label: '，', cls: 'key--fn key--punct' },
    { key: '.', label: '。', cls: 'key--fn key--punct' },
    { key: "'", label: '’', cls: 'key--fn key--punct' },
    { key: 'Backspace', label: '退格', cls: 'key--fn' },
    { key: ' ', label: '空格', cls: 'key--wide key--accent' },
    { key: 'Enter', label: '回车', cls: 'key--fn' }
  ];

  var candEl = null;
  var parts = null;
  var keyMap = Object.create(null);

  /* ------------------------------------------------------------- 键盘 */

  function buildKeyboard(root, onKey) {
    root.innerHTML = '';
    keyMap = Object.create(null);

    function makeKey(key, label, cls) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'key' + (cls ? ' ' + cls : '');
      btn.textContent = label;
      btn.dataset.key = key;
      btn.setAttribute('aria-label', key === ' ' ? '空格' : label);

      btn.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        btn.classList.add('is-down');
      });
      var up = function () { btn.classList.remove('is-down'); };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointerleave', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        onKey({ key: key, virtual: true });
      });

      keyMap[key] = btn;
      return btn;
    }

    KEY_ROWS.forEach(function (row) {
      var line = document.createElement('div');
      line.className = 'kb-row';
      row.forEach(function (k) { line.appendChild(makeKey(k, k)); });
      root.appendChild(line);
    });

    var fnRow = document.createElement('div');
    fnRow.className = 'kb-row';
    FN_KEYS.forEach(function (k) {
      fnRow.appendChild(makeKey(k.key, k.label, k.cls));
    });
    root.appendChild(fnRow);
  }

  function flashKey(key) {
    var el = keyMap[key];
    if (!el) return;
    el.classList.add('is-down');
    setTimeout(function () { el.classList.remove('is-down'); }, 90);
  }

  /* ---------------------------------------------------------- 候选窗 */

  function ensureCand(el) {
    if (parts && candEl === el) return parts;
    candEl = el;
    el.innerHTML =
      '<div class="cand-top">' +
        '<span class="cand-preedit"></span>' +
        '<span class="cand-note"></span>' +
        '<span class="cand-fix" hidden></span>' +
      '</div>' +
      '<ol class="cand-list"></ol>' +
      '<div class="cand-foot">' +
        '<span class="aux"></span>' +
        '<span class="pg"></span>' +
      '</div>';

    parts = {
      preedit: el.querySelector('.cand-preedit'),
      note: el.querySelector('.cand-note'),
      fix: el.querySelector('.cand-fix'),
      list: el.querySelector('.cand-list'),
      aux: el.querySelector('.aux'),
      pg: el.querySelector('.pg')
    };
    return parts;
  }

  /**
   * @param {HTMLElement} el
   * @param {object} view
   *   visible, preedit, note, noteWarn, list, page, pageSize, active,
   *   emptyText, pinyinLabel
   */
  function renderCandidates(el, view) {
    var p = ensureCand(el);

    if (!view.visible) {
      el.hidden = true;
      return;
    }

    el.hidden = false;
    p.preedit.textContent = view.preedit || '';
    p.note.textContent = view.note || '';
    p.note.classList.toggle('is-warn', !!view.noteWarn);

    if (view.fix) {
      p.fix.hidden = false;
      p.fix.innerHTML = '';
      p.fix.appendChild(document.createTextNode(view.fix.from + ' → '));
      var b = document.createElement('b');
      b.textContent = view.fix.to;
      p.fix.appendChild(b);
      p.fix.appendChild(document.createTextNode(' · Tab'));
    } else {
      p.fix.hidden = true;
      p.fix.textContent = '';
    }

    var start = view.page * view.pageSize;
    var slice = view.list.slice(start, start + view.pageSize);

    p.list.innerHTML = '';

    if (!slice.length) {
      var li = document.createElement('li');
      li.className = 'cand-item cand-item--empty';
      li.textContent = view.emptyText || '没有候选';
      p.list.appendChild(li);
      p.aux.textContent = '';
      p.pg.textContent = '';
      return;
    }

    slice.forEach(function (item, i) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cand-item' + (i === view.active ? ' is-active' : '');
      btn.dataset.index = String(start + i);

      var idx = document.createElement('span');
      idx.className = 'idx';
      idx.textContent = i === 9 ? '0' : String(i + 1);

      var txt = document.createElement('span');
      txt.className = 'cand-text';
      txt.textContent = item.text;

      btn.appendChild(idx);
      btn.appendChild(txt);
      li.appendChild(btn);
      p.list.appendChild(li);
    });

    var current = view.list[start + view.active] || slice[0];
    var kindLabel = { word: '词', sentence: '句', short: '简拼', prefix: '补全', char: '字' }[current.kind] || '';
    p.aux.innerHTML = '';
    var py = document.createElement('span');
    py.className = 'py';
    py.textContent = current.py || '';
    p.aux.appendChild(py);
    if (kindLabel) {
      var tag = document.createElement('span');
      tag.textContent = ' · ' + kindLabel;
      p.aux.appendChild(tag);
    }

    var pages = Math.max(1, Math.ceil(view.list.length / view.pageSize));
    p.pg.textContent = (view.page + 1) + '/' + pages;
  }

  /* -------------------------------------------------------- 候选窗定位 */

  function caretRect(editor) {
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    var range = sel.getRangeAt(0);
    if (!editor.contains(range.startContainer)) return null;
    var rect = range.getBoundingClientRect();
    if (rect && (rect.height > 0 || rect.width > 0)) return rect;
    var box = editor.getBoundingClientRect();
    return { left: box.left + 20, right: box.left + 20, top: box.top + 28, bottom: box.top + 28, height: 20 };
  }

  function placeCandidates(el, editor, shell) {
    if (el.hidden) return;
    var rect = caretRect(editor);
    var box = shell.getBoundingClientRect();
    if (!rect) rect = { left: box.left + 30, right: box.left + 30, top: box.top + 40, bottom: box.top + 40, height: 20 };

    var w = el.offsetWidth;
    var h = el.offsetHeight;
    var vw = document.documentElement.clientWidth;
    var vh = window.innerHeight;

    var left = rect.left - box.left;
    var pageLeft = box.left + left;
    if (pageLeft + w > vw - 10) left = vw - 10 - w - box.left;
    if (box.left + left < 10) left = 10 - box.left;

    var top = rect.bottom - box.top + 8;
    var above = rect.bottom + 10 + h > vh && rect.top - h - 10 > 0;
    if (above) top = rect.top - box.top - h - 9;

    el.dataset.placement = above ? 'above' : 'below';
    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(Math.max(4, top)) + 'px';
  }

  /* -------------------------------------------------- 平输正字拆解 */

  function renderDecode(el, tokens) {
    if (!el) return;
    el.innerHTML = '';

    if (!tokens || !tokens.length) {
      var empty = document.createElement('span');
      empty.className = 'decode-empty';
      empty.textContent = '打一个编码，这里会拆开给你看。';
      el.appendChild(empty);
      return;
    }

    tokens.forEach(function (t) {
      var row = document.createElement('div');

      var head = document.createElement('span');
      head.className = 'dc-tok';
      head.textContent = t.code;

      var body = document.createElement('span');
      body.className = 'dc-py';

      var d = t.detail;
      var lead = t.short ? '省写 ' + t.full + ' · ' : '';
      var txt;
      if (!d) txt = ' 未收录';
      else if (d.apical) txt = lead + t.py + '（整体认读）';
      else if (d.zero) txt = lead + d.finCode + '=' + d.fin + '（零声母）→ ' + t.py;
      else txt = lead + d.iniCode + '=' + d.ini + ' ＋ ' + d.finCode + '=' + d.fin + ' → ' + t.py;

      body.textContent = ' ' + txt;
      row.appendChild(head);
      row.appendChild(body);
      el.appendChild(row);
    });

    if (tokens.length > 1) {
      var sum = document.createElement('div');
      sum.className = 'dc-py';
      sum.textContent = '→ ' + tokens.map(function (t) { return t.py; }).join(' ');
      el.appendChild(sum);
    }
  }

  /* -------------------------------------------- 汉字 → 平输（正字对照倒查） */

  function renderHanzi(el, rows, raw) {
    if (!el) return;
    el.innerHTML = '';

    if (!rows || !rows.length) {
      var none = document.createElement('span');
      none.className = 'decode-empty';
      none.textContent = '「' + (raw || '') + '」不在词库里，换一个字试试。';
      el.appendChild(none);
      return;
    }

    rows.forEach(function (r) {
      if (r.unknown) {
        var miss = document.createElement('div');
        miss.className = 'dc-row';
        var t0 = document.createElement('span');
        t0.className = 'dc-ch';
        t0.textContent = r.ch;
        var e0 = document.createElement('span');
        e0.className = 'dc-py';
        e0.textContent = ' 词库未收录';
        miss.appendChild(t0);
        miss.appendChild(e0);
        el.appendChild(miss);
        return;
      }

      var row = document.createElement('div');
      row.className = 'dc-row';

      var ch = document.createElement('span');
      ch.className = 'dc-ch';
      ch.textContent = r.ch;

      var body = document.createElement('span');
      body.className = 'dc-py';

      var d = r.detail;
      var txt;
      if (!d) txt = ' ' + r.py;
      else if (d.apical) txt = r.code + ' · ' + r.py + '（整体认读）';
      else if (d.zero) txt = r.code + ' · ' + d.finCode + '=' + d.fin + '（零声母）→ ' + r.py;
      else txt = r.code + ' · ' + d.iniCode + '=' + d.ini + ' ＋ ' + d.finCode + '=' + d.fin + ' → ' + r.py;

      body.textContent = ' ' + txt;
      row.appendChild(ch);
      row.appendChild(body);
      el.appendChild(row);
    });
  }

  /* ------------------------------------------------------------ 侧栏 */

  function renderStats(stats) {
    document.getElementById('st-chars').textContent = stats.chars.toLocaleString('en-US');
    document.getElementById('st-keys').textContent = stats.keys.toLocaleString('en-US');
    document.getElementById('st-picks').textContent = stats.picks.toLocaleString('en-US');
    document.getElementById('st-first').textContent =
      stats.picks > 0 ? Math.round((stats.firstPicks / stats.picks) * 100) + '%' : '—';
  }

  function renderHistory(list, onPick) {
    var box = document.getElementById('history');
    box.innerHTML = '';
    if (!list.length) {
      var empty = document.createElement('span');
      empty.className = 'history-empty';
      empty.textContent = '还没有上过屏。';
      box.appendChild(empty);
      return;
    }
    list.forEach(function (text) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'history-chip';
      chip.textContent = text;
      chip.title = '点击插入「' + text + '」';
      chip.addEventListener('click', function () { onPick(text); });
      box.appendChild(chip);
    });
  }

  window.CinputUI = {
    buildKeyboard: buildKeyboard,
    flashKey: flashKey,
    renderCandidates: renderCandidates,
    placeCandidates: placeCandidates,
    caretRect: caretRect,
    renderStats: renderStats,
    renderHistory: renderHistory,
    renderDecode: renderDecode,
    renderHanzi: renderHanzi
  };
})();


