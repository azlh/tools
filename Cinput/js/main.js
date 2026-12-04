/* ==========================================================================
   main.js — 控制器：键盘事件 → 平输编码 → 候选 → 上屏
   ========================================================================== */

(function () {
  'use strict';

  var store = window.CinputStore;
  var engine = window.CinputEngine;
  var UI = window.CinputUI;

  var editor = document.getElementById('editor');
  var shell = document.querySelector('.editor-shell');
  var cand = document.getElementById('cand');
  var benchState = document.getElementById('bench-state');
  var decodeEl = document.getElementById('decode');
  var peek = document.getElementById('peek');

  var state = {
    /* 进页面一律中文态；语言不跨会话记忆，免得下次进来是英文 */
    lang: 'zh',
    punct: store.prefs.punct === 'en' ? 'en' : 'zh',
    buffer: '',
    list: [],
    page: 0,
    active: 0,
    pageSize: 5,
    pingshu: null
  };

  var PUNCT_MAP = {
    ',': '，', '.': '。', '?': '？', '!': '！', ';': '；', ':': '：',
    '(': '（', ')': '）', '[': '【', ']': '】', '~': '～', '\\': '、'
  };

  /* ------------------------------------------------------------- 上屏 */

  function caretIntoEditor() {
    editor.focus();
    var sel = window.getSelection();
    if (!sel.rangeCount || !editor.contains(sel.anchorNode)) {
      var range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }

  function insertText(text) {
    caretIntoEditor();
    var sel = window.getSelection();
    var ok = false;
    try {
      ok = document.execCommand('insertText', false, text);
    } catch (err) {
      ok = false;
    }
    if (!ok) {
      var range = sel.getRangeAt(0);
      range.deleteContents();
      var node = document.createTextNode(text);
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    updateBenchState();
  }

  /* ---------------------------------------------- 正字对照：双向反查 */

  function renderPeek() {
    if (!peek) return;
    var raw = peek.value.trim();

    if (!raw) {
      UI.renderDecode(decodeEl, null);
      return;
    }

    /* 汉字 → 平输 */
    if (/[\u3400-\u9fff]/.test(raw)) {
      var rows = [];
      for (var i = 0; i < raw.length; i++) {
        var ch = raw.charAt(i);
        if (/\s/.test(ch)) continue;
        if (!/[\u3400-\u9fff]/.test(ch)) {
          rows.push({ ch: ch, unknown: true });
          continue;
        }
        var codes = engine.codesOfChar(ch);
        if (!codes.length) {
          rows.push({ ch: ch, unknown: true });
          continue;
        }
        for (var j = 0; j < codes.length; j++) {
          rows.push({ ch: ch, py: codes[j].py, code: codes[j].code, detail: codes[j].detail });
        }
      }
      UI.renderHanzi(decodeEl, rows, raw);
      return;
    }

    /* 平输 → 拆解 */
    var clean = raw.toLowerCase().replace(/[^a-z']/g, '');
    if (!clean) {
      UI.renderDecode(decodeEl, null);
      return;
    }
    UI.renderDecode(decodeEl, engine.queryPingshu(clean).tokens);
  }

  /* 编码态与反查框共用一块显示区：框里有东西就显示框里的 */
  function refreshDecode() {
    if (peek && peek.value.trim()) renderPeek();
    else UI.renderDecode(decodeEl, null);
  }

  /* ------------------------------------------------------------- 保存 */

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function saveText() {
    var btn = document.getElementById('btn-save');
    var text = (editor.innerText || '').replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

    if (!text) {
      flashSave(btn, '空文本');
      return;
    }

    var d = new Date();
    var name = '平输-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) +
      '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + '.txt';

    /* 前面加 BOM，Windows 记事本打开不会乱码 */
    var blob = new Blob(['\ufeff' + text + '\n'], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);

    flashSave(btn, '已保存');
  }

  function flashSave(btn, label) {
    if (!btn) return;
    if (!btn.dataset.idle) btn.dataset.idle = btn.textContent;
    btn.textContent = label;
    btn.classList.add('is-done');
    clearTimeout(btn._t);
    btn._t = setTimeout(function () {
      btn.textContent = btn.dataset.idle;
      btn.classList.remove('is-done');
    }, 1300);
  }

  /* --------------------------------------------------------- 组词状态 */

  function resetComposition() {
    state.buffer = '';
    state.list = [];
    state.page = 0;
    state.active = 0;
    state.pingshu = null;
    editor.classList.remove('is-composing');
    UI.renderCandidates(cand, { visible: false });
    refreshDecode();
    updateBenchState();
  }

  function typeLetter(ch) {
    if (state.buffer.length >= 40) return;
    state.buffer += ch;
    store.countKey(1);
    refresh(true);
  }

  function backspaceBuffer() {
    if (!state.buffer) return;
    state.buffer = state.buffer.slice(0, -1);
    store.countKey(1);
    if (!state.buffer) resetComposition();
    else refresh(true);
  }

  function pageBy(delta) {
    var pages = Math.max(1, Math.ceil(state.list.length / state.pageSize));
    var next = state.page + delta;
    if (next < 0 || next >= pages) return;
    state.page = next;
    state.active = 0;
    renderView();
  }

  function commitIndex(indexInPage) {
    var idx = state.page * state.pageSize + indexInPage;
    var item = state.list[idx];
    if (!item) return;

    insertText(item.text);
    store.countCommit(item.text);
    store.countPick(idx === 0);
    store.learnWord(item.text);
    store.pushHistory(item.text);

    UI.renderStats(store.stats);
    UI.renderHistory(store.history, insertText);

    resetComposition();
  }

  function commitActive() {
    if (!state.list.length) return false;
    commitIndex(state.active);
    return true;
  }

  /* ------------------------------------------------------------- 查询 */

  function refresh(resetCursor) {
    if (state.lang === 'en' || !state.buffer) {
      resetComposition();
      return;
    }

    if (resetCursor) {
      state.page = 0;
      state.active = 0;
    }

    editor.classList.add('is-composing');

    var pr = engine.queryPingshu(state.buffer, store.weightOf.bind(store));
    state.pingshu = pr;
    state.list = pr.list;

    var pages = Math.max(1, Math.ceil(state.list.length / state.pageSize));
    if (state.page >= pages) state.page = pages - 1;
    if (state.active >= state.pageSize) state.active = 0;

    renderView();
  }

  function renderView() {
    var pr = state.pingshu || { tokens: [], hints: [], note: '' };
    var view = {
      visible: true,
      list: state.list,
      page: state.page,
      pageSize: state.pageSize,
      active: state.active,
      preedit: pr.tokens.map(function (t) { return t.code; }).join(' '),
      note: '',
      noteWarn: false,
      fix: null,
      emptyText: '没有候选'
    };

    if (!pr.tokens.length) {
      view.preedit = state.buffer;
      view.note = pr.note || '本时空无此音';
      view.noteWarn = true;
      view.emptyText = '换一串字母试试 · v 之外都有字';
    } else if (pr.tokens.length > 1) {
      view.note = pr.tokens.length + ' 音节 · ' + pr.tokens.map(function (t) { return t.py; }).join(' ');
    } else {
      view.note = pr.tokens[0].py;
    }

    if (pr.hints.length) {
      view.fix = {
        from: pr.hints.map(function (h) { return h.from; }).join(' '),
        to: pr.hints.map(function (h) { return h.to; }).join(' ')
      };
    }

    UI.renderCandidates(cand, view);
    UI.placeCandidates(cand, editor, shell);
    if (pr.tokens.length) UI.renderDecode(decodeEl, pr.tokens);
    else refreshDecode();
    updateBenchState();
  }

  /* ---------------------------------------------------------- 状态显示 */

  function updateBenchState() {
    if (state.buffer) {
      benchState.textContent = '组词中 · ' + state.buffer;
      benchState.classList.add('is-live');
    } else {
      var n = editor.textContent.replace(/\s/g, '').length;
      benchState.textContent = n ? n + ' 字' : '就绪';
      benchState.classList.remove('is-live');
    }
  }

  function setLang(lang) {
    state.lang = lang;
    var btn = document.getElementById('btn-lang');
    btn.textContent = lang === 'zh' ? '中' : '英';
    btn.classList.toggle('is-en', lang === 'en');
    resetComposition();
    editor.focus();
  }

  function setPunct(mode) {
    state.punct = mode;
    store.prefs.punct = mode;
    store.savePrefs();
    document.getElementById('btn-punct').textContent = mode === 'zh' ? '，。' : ',.';
  }

  /* ------------------------------------------------------------- 按键 */

  function handleKey(e) {
    var k = e.key;

    if (e.virtual) UI.flashKey(k);

    /* Shift 一律交还系统：这里不再绑中英切换，只用状态栏那个按钮 */
    if (k === 'Shift') return;

    /* 英文态：全部交给浏览器 */
    if (state.lang === 'en') return;

    if (/^[a-zA-Z']$/.test(k)) {
      if (e.preventDefault) e.preventDefault();
      typeLetter(k.toLowerCase());
      return;
    }

    if (k === ' ') {
      if (state.buffer && commitActive()) {
        if (e.preventDefault) e.preventDefault();
        return;
      }
      return;
    }

    if (k === 'Backspace') {
      if (state.buffer) {
        if (e.preventDefault) e.preventDefault();
        backspaceBuffer();
      }
      return;
    }

    if (k === 'Escape') {
      if (state.buffer) {
        if (e.preventDefault) e.preventDefault();
        resetComposition();
      }
      return;
    }

    /* Tab：把省写换成完整正字 */
    if (k === 'Tab') {
      if (state.pingshu && state.pingshu.hints.length) {
        if (e.preventDefault) e.preventDefault();
        state.buffer = state.pingshu.tokens.map(function (t) { return t.full; }).join('');
        store.countKey(1);
        refresh(true);
      }
      return;
    }

    if (k === 'Enter') {
      if (state.buffer) {
        if (e.preventDefault) e.preventDefault();
        if (!commitActive()) {
          insertText(state.buffer);
          resetComposition();
        }
      }
      return;
    }

    if (/^[1-9]$/.test(k) && state.buffer) {
      var i = parseInt(k, 10) - 1;
      if (state.page * state.pageSize + i < state.list.length) {
        if (e.preventDefault) e.preventDefault();
        commitIndex(i);
        return;
      }
    }

    if (k === ',' || k === '.' || k === '[' || k === ']') {
      if (state.buffer) {
        if (e.preventDefault) e.preventDefault();
        pageBy(k === ',' || k === '[' ? -1 : 1);
        return;
      }
    }

    /* 中文标点 */
    if (state.punct === 'zh' && PUNCT_MAP[k]) {
      if (e.preventDefault) e.preventDefault();
      insertText(PUNCT_MAP[k]);
      store.countKey(1);
      store.countCommit(PUNCT_MAP[k]);
      return;
    }
  }

  /* ---------------------------------------------------------- 事件绑定 */

  editor.addEventListener('keydown', function (e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    handleKey(e);
  });

  document.addEventListener('keydown', function (e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  });

  /* 正字对照反查框：自己的输入框，不走输入法内核，汉字 / 编码都收 */
  if (peek) {
    peek.addEventListener('input', renderPeek);
    peek.addEventListener('compositionend', function () { renderPeek(); });
    peek.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        renderPeek();
      }
    });
    var peekClear = document.getElementById('peek-clear');
    if (peekClear) {
      peekClear.addEventListener('click', function () {
        peek.value = '';
        renderPeek();
        peek.focus();
      });
    }
  }

  editor.addEventListener('mousedown', function () {
    if (state.buffer) resetComposition();
  });

  editor.addEventListener('input', function () {
    updateBenchState();
    if (!state.buffer) UI.renderHistory(store.history, insertText);
  });

  editor.addEventListener('blur', function () {
    /* 失焦即取消编码，避免留下看不见的组码状态 */
    if (state.buffer) resetComposition();
  });

  editor.addEventListener('focus', function () {
    if (state.buffer) renderView();
  });

  cand.addEventListener('mousedown', function (e) {
    e.preventDefault();
  });

  cand.addEventListener('click', function (e) {
    var btn = e.target.closest('.cand-item');
    if (!btn || btn.classList.contains('cand-item--empty')) return;
    var idx = parseInt(btn.dataset.index, 10);
    var inPage = idx - state.page * state.pageSize;
    if (inPage >= 0 && inPage < state.pageSize) commitIndex(inPage);
  });

  document.getElementById('btn-lang').addEventListener('click', function () {
    setLang(state.lang === 'zh' ? 'en' : 'zh');
  });

  document.getElementById('btn-punct').addEventListener('click', function () {
    setPunct(state.punct === 'zh' ? 'en' : 'zh');
  });

  document.getElementById('btn-clear').addEventListener('click', function () {
    editor.innerHTML = '';
    resetComposition();
    updateBenchState();
    editor.focus();
  });

  document.getElementById('btn-save').addEventListener('click', saveText);

  window.addEventListener('resize', function () {
    if (state.buffer) UI.placeCandidates(cand, editor, shell);
  });

  window.addEventListener('scroll', function () {
    if (state.buffer) UI.placeCandidates(cand, editor, shell);
  }, { passive: true });

  document.addEventListener('selectionchange', function () {
    if (state.buffer && document.activeElement === editor) {
      UI.placeCandidates(cand, editor, shell);
    }
  });

  /* -------------------------------------------------------------- 启动 */

  UI.buildKeyboard(document.getElementById('keyboard'), handleKey);

  var total = engine.stats.chars + engine.stats.words;
  document.getElementById('meta-lex').textContent = total.toLocaleString('en-US');
  document.getElementById('foot-lex').textContent = total.toLocaleString('en-US');

  setLang(state.lang);
  setPunct(state.punct);
  UI.renderStats(store.stats);
  UI.renderHistory(store.history, insertText);
  updateBenchState();

  requestAnimationFrame(function () {
    editor.focus();
  });

  /* 预览 / 截图用：?demo=xuawquaw 直接把编码组在框里 */
  var demo = /[?&]demo=([a-z'%20]+)/i.exec(location.search);
  if (demo) {
    state.buffer = decodeURIComponent(demo[1]).toLowerCase().replace(/[^a-z']/g, '').slice(0, 40);
    if (state.buffer) refresh(true);
  }

  /* 便于调试 */
  window.Cinput = { state: state, store: store, engine: engine };
})();
