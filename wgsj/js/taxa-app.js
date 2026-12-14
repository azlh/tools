/* 生物分类页逻辑：分类树 + 搜索 + 详情卡 */
(function () {
  'use strict';

  var RAW = [TAXA_MICRO, TAXA_PLANTS, TAXA_ANIMALS];
  var all = [], byId = {}, nid = 0;

  function walk(n, parent, depth) {
    n._id = 'n' + (nid++);
    n._p = parent ? parent._id : null;
    n._d = depth;
    n._e = n.e || (parent ? parent._e : '');
    all.push(n);
    byId[n._id] = n;
    if (n.c) n.c.forEach(function (ch) { walk(ch, n, depth + 1); });
  }
  RAW.forEach(function (r) { walk(r, null, 0); });

  /* 每支的总数（含自己） */
  for (var i = all.length - 1; i >= 0; i--) {
    var n = all[i], t = 1;
    if (n.c) n.c.forEach(function (ch) { t += ch._all; });
    n._all = t;
  }

  var treeEl = document.getElementById('tree');
  var detailEl = document.getElementById('detail');
  var statEl = document.getElementById('stats');
  var legendEl = document.getElementById('legend');
  var qEl = document.getElementById('q');

  var isOpen = {}, selected = null, snap = null;

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function build(n) {
    var box = document.createElement('div');
    box.className = 'tnode';
    var row = document.createElement('div');
    row.className = 'trow';
    row.style.setProperty('--d', n._d);
    row.dataset.id = n._id;
    row.innerHTML =
      '<span class="caret' + (n.c ? '' : ' leaf') + '">▸</span>' +
      '<span class="temoji">' + (n.e || '') + '</span>' +
      '<span class="tname">' + esc(n.n) + '</span>' +
      (n.r ? '<span class="trank">' + esc(n.r) + '</span>' : '') +
      (n.c ? '<span class="tcount">' + n.c.length + '</span>' : '');
    box.appendChild(row);
    n._row = row;
    n._box = box;
    n._caret = row.firstChild;
    if (n.c) {
      var kids = document.createElement('div');
      kids.className = 'tkids';
      n.c.forEach(function (ch) { kids.appendChild(build(ch)); });
      box.appendChild(kids);
      n._kids = kids;
    }
    return box;
  }

  function render() {
    var frag = document.createDocumentFragment();
    RAW.forEach(function (r) { frag.appendChild(build(r)); });
    treeEl.appendChild(frag);
  }

  function setOpen(n, v) {
    if (!n.c) return;
    isOpen[n._id] = v;
    n._kids.classList.toggle('open', v);
    n._caret.classList.toggle('open', v);
  }

  function openPath(n) {
    var p = byId[n._p] || null;
    while (p) { setOpen(p, true); p = byId[p._p] || null; }
  }

  function scrollToRow(n) {
    var r = n._row.getBoundingClientRect();
    var t = treeEl.getBoundingClientRect();
    if (r.top < t.top + 4) treeEl.scrollTop += r.top - t.top - 10;
    else if (r.bottom > t.bottom - 4) treeEl.scrollTop += r.bottom - t.bottom + 10;
  }

  function pathOf(n) {
    var arr = [];
    var p = n;
    while (p) { arr.unshift(p); p = byId[p._p] || null; }
    return arr;
  }

  /* ---------- 详情 ---------- */
  function show(n, anim) {
    selected = n._id;
    all.forEach(function (x) { x._row && x._row.classList.remove('sel'); });
    n._row.classList.add('sel');

    var path = pathOf(n), emoji = n._e || '';
    var parents = path.slice(0, -1);

    var html =
      '<div class="d-emoji' + (emoji ? '' : ' plain') + '" id="dEmoji"><span>' + (emoji || '✦') + '</span></div>' +
      '<div class="d-name">' + esc(n.n) + (n.r ? '<span class="d-rank">' + esc(n.r) + '</span>' : '') + '</div>';

    if (parents.length) {
      html += '<div class="d-path">' + parents.map(function (p, i) {
        return (i ? '<i>›</i>' : '') + '<b data-go="' + p._id + '">' + esc(p.n) + '</b>';
      }).join('') + '</div>';
    }

    if (n.d) html += '<p class="d-desc">' + esc(n.d) + '</p>';
    else if (parents.length) {
      html += '<p class="d-desc">属于' + esc(parents[parents.length - 1].n) + '，是其中的一个' + (n.r || '类群') + '。</p>';
    }

    html += '<div class="d-meta">' +
      (n.c ? '<span>直接下级 <b>' + n.c.length + '</b></span>' : '') +
      '<span>全族 <b>' + n._all + '</b> 个类群</span>' +
      '<span>第 <b>' + (n._d + 1) + '</b> 层</span>' +
      (n.r ? '<span>层级 <b>' + esc(n.r) + '</b></span>' : '') +
      '</div>';

    if (n.c && n.c.length) {
      html += '<div class="d-sub"><h4>下级（点一下跳过去）</h4><div class="d-kids">' +
        n.c.map(function (ch) {
          return '<span class="kid" data-go="' + ch._id + '">' + (ch.e ? ch.e + ' ' : '') + esc(ch.n) + '</span>';
        }).join('') + '</div></div>';
    } else if (n._p !== null) {
      html += '<div class="d-sub"><h4>位置</h4><div class="d-kids">' +
        '<span class="kid" data-go="' + n._p + '">← 回到 ' + esc((byId[n._p] || {}).n || '上一级') + '</span></div></div>';
    }

    detailEl.innerHTML = html;
    if (anim !== false) {
      var e = document.getElementById('dEmoji');
      if (e) { e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); }
    }
  }

  /* ---------- 交互 ---------- */
  treeEl.addEventListener('click', function (ev) {
    var row = ev.target.closest('.trow');
    if (!row) return;
    var n = byId[row.dataset.id];
    if (!n) return;
    if (n.c) setOpen(n, !isOpen[n._id]);
    show(n);
  });

  detailEl.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-go]');
    if (!t) return;
    var n = byId[t.dataset.go];
    if (!n) return;
    openPath(n); setOpen(n, true);
    show(n);
    scrollToRow(n);
  });

  /* ---------- 统计 & 图例 ---------- */
  function stats() {
    var rankOrder = ['界', '门', '亚门', '纲', '亚纲', '目', '科', '属', '种'];
    var cnt = {};
    all.forEach(function (n) { if (n.r) cnt[n.r] = (cnt[n.r] || 0) + 1; });
    var parts = ['<span>共 <b>' + all.length + '</b> 个类群</span>'];
    rankOrder.forEach(function (r) {
      if (cnt[r]) parts.push('<span>' + r + ' <b>' + cnt[r] + '</b></span>');
    });
    statEl.innerHTML = parts.join('');
  }

  legendEl.textContent = '层级：界 › 门 › 纲 › 目 › 科 › 属 › 种　·　带 🌿🍄🐾 的是有代表图标的类群';

  /* ---------- 搜索 ---------- */
  function clearSearch() {
    all.forEach(function (n) {
      n._box.style.display = '';
      n._row.classList.remove('hit');
      if (n._nameEl) n._nameEl.innerHTML = esc(n.n);
    });
  }

  function search(q) {
    q = (q || '').trim();
    if (!q) { clearSearch(); return; }
    var ql = q.toLowerCase();
    var keep = {};
    var matched = [];
    all.forEach(function (n) {
      if (n.n.toLowerCase().indexOf(ql) >= 0) {
        n._hit = true; matched.push(n);
        var p = byId[n._p];
        while (p) { p._keepChild = true; keep[p._id] = true; p = byId[p._p]; }
      } else n._hit = false;
    });
    matched.forEach(function (n) { keep[n._id] = true; });

    all.forEach(function (n) {
      n._box.style.display = keep[n._id] ? '' : 'none';
      n._row.classList.toggle('hit', !!n._hit);
      var nameEl = n._row.querySelector('.tname');
      if (n._hit) {
        var s = esc(n.n), idx = n.n.toLowerCase().indexOf(ql);
        nameEl.innerHTML = esc(n.n.slice(0, idx)) + '<mark>' + esc(n.n.slice(idx, idx + q.length)) + '</mark>' + esc(n.n.slice(idx + q.length));
      } else nameEl.innerHTML = esc(n.n);
    });
    /* 展开命中路径 */
    matched.forEach(function (n) {
      var p = byId[n._p];
      while (p) { setOpen(p, true); p = byId[p._p]; }
    });
    snap = matched;
  }

  qEl.addEventListener('input', function () {
    search(qEl.value);
    var qc = document.getElementById('qCount');
    if (qc) qc.textContent = qEl.value.trim() && snap ? snap.length + ' 条' : '';
    if (!qEl.value.trim()) return;
    if (snap && snap.length) { show(snap[0], false); scrollToRow(snap[0]); }
  });
  qEl.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && snap && snap.length) {
      show(snap[0]);
      scrollToRow(snap[0]);
    }
  });

  /* ---------- 按钮 ---------- */
  document.getElementById('btnAll').addEventListener('click', function () {
    all.forEach(function (n) { if (n.c) setOpen(n, true); });
  });
  document.getElementById('btnNone').addEventListener('click', function () {
    all.forEach(function (n) { if (n.c && n._d > 1) setOpen(n, false); });
  });
  document.getElementById('btnRand').addEventListener('click', function () {
    var pool = all.filter(function (n) { return n.e && !n.c; });
    if (!pool.length) pool = all;
    var pick = pool[Math.floor(Math.random() * pool.length)];
    qEl.value = '';
    var qc = document.getElementById('qCount'); if (qc) qc.textContent = '';
    clearSearch();
    openPath(pick); setOpen(pick, true);
    show(pick);
    scrollToRow(pick);
  });

  /* ---------- 启动 ---------- */
  render();
  stats();
  RAW.forEach(function (r) {
    setOpen(r, true);
    if (r.c) r.c.forEach(function (ch) { setOpen(ch, false); });
  });
  show(all[0] || RAW[0]);

  window.__wgsjTaxa = { all: all, byId: byId, show: function (name) {
    var n = all.filter(function (x) { return x.n === name; })[0];
    if (n) { openPath(n); show(n); scrollToRow(n); }
    return !!n;
  } };
})();