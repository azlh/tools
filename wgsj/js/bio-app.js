/* 微观世界 · 生物版逻辑
   两个独立的 canvas 展示框（分子 / 细胞），共用一套 Viewer 引擎。
*/
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var SANS = '"Noto Sans SC","PingFang SC","Microsoft YaHei",system-ui,sans-serif';
  var MONO = 'ui-monospace,SFMono-Regular,Menlo,monospace';

  var BCOL = { A: '#c2410c', T: '#2f6fed', G: '#7d5bb8', C: '#2f8f6a', U: '#b45309' };
  var BZH = { A: 'A 腺嘌呤', T: 'T 胸腺嘧啶', G: 'G 鸟嘌呤', C: 'C 胞嘧啶', U: 'U 尿嘧啶' };

  /* ================= 绘图小工具 ================= */
  function label(c, txt, x, y, o) {
    o = o || {};
    c.font = (o.w || 600) + ' ' + (o.size || 12) + 'px ' + (o.mono ? MONO : SANS);
    c.fillStyle = o.color || '#3b4757';
    c.textAlign = o.align || 'center';
    c.textBaseline = o.base || 'middle';
    c.fillText(txt, x, y);
  }
  function wrap(c, txt, x, y, maxW, lh, o) {
    o = o || {};
    c.font = (o.w || 600) + ' ' + (o.size || 13) + 'px ' + (o.mono ? MONO : SANS);
    c.fillStyle = o.color || '#3b4757';
    c.textAlign = o.align || 'center';
    c.textBaseline = 'middle';
    var chars = String(txt).split(''), line = '', lines = [];
    for (var i = 0; i < chars.length; i++) {
      var t = line + chars[i];
      if (c.measureText(t).width > maxW && line) { lines.push(line); line = chars[i]; }
      else line = t;
    }
    if (line) lines.push(line);
    var y0 = o.mid ? y - (lines.length - 1) * lh / 2 : y;
    for (var k = 0; k < lines.length; k++) c.fillText(lines[k], x, y0 + k * lh);
    return lines.length * lh;
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
  function blob(c, pts) {
    c.beginPath();
    var n = pts.length;
    var m0 = [(pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2];
    c.moveTo(m0[0], m0[1]);
    for (var i = 0; i < n; i++) {
      var p = pts[i], q = pts[(i + 1) % n];
      c.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    c.closePath();
  }
  function ngon(c, cx, cy, r, sides, rot) {
    rot = rot || -Math.PI / 2;
    c.beginPath();
    for (var i = 0; i < sides; i++) {
      var a = rot + i * 2 * Math.PI / sides;
      var x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      i ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.closePath();
    return { cx: cx, cy: cy, r: r, rot: rot };
  }
  function dot(c, x, y, r, fill, stroke) {
    c.beginPath(); c.arc(x, y, r, 0, 6.2832);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1.6; c.stroke(); }
  }

  /* ================= Viewer 引擎 ================= */
  function Viewer(cfg) {
    var cv = cfg.canvas, c = cv.getContext('2d');
    var tip = cfg.tip, infoEl = cfg.info, crumbEl = cfg.crumbs, barEl = cfg.bar;
    var st = cfg.state, views = cfg.views, onCrumb = cfg.onCrumb;
    var hits = [], W = 0, H = 0;

    function add(h) { hits.push(h); }
    function paint() {
      if (!W || !H) return;
      c.clearRect(0, 0, W, H);
      hits = [];
      var v = views[st.view];
      if (v && v.draw) v.draw(c, W, H, st, add);
    }
    function fit() {
      var r = cv.getBoundingClientRect();
      if (!r.width) return;
      var d = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(r.width * d);
      cv.height = Math.round(r.height * d);
      c.setTransform(d, 0, 0, d, 0, 0);
      W = r.width; H = r.height;
      paint();
    }
    function pick(x, y) {
      for (var i = hits.length - 1; i >= 0; i--) {
        var h = hits[i];
        if (h.r != null) {
          var dx = x - h.x, dy = y - h.y;
          if (dx * dx + dy * dy <= h.r * h.r) return h;
        } else if (h.w != null) {
          if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
        }
      }
      return null;
    }
    function showTip(h, x, y) {
      if (!h) { tip.hidden = true; cv.style.cursor = 'default'; return; }
      tip.textContent = h.tip || '';
      tip.hidden = false;
      var tw = tip.offsetWidth, th = tip.offsetHeight;
      var lx = Math.min(Math.max(4, x + 14), W - tw - 4);
      var ly = Math.min(Math.max(4, y + 16), H - th - 4);
      tip.style.left = lx + 'px'; tip.style.top = ly + 'px';
      cv.style.cursor = h.go ? 'pointer' : 'default';
    }
    cv.addEventListener('mousemove', function (e) {
      var r = cv.getBoundingClientRect();
      var x = e.clientX - r.left, y = e.clientY - r.top;
      showTip(pick(x, y), x, y);
    });
    cv.addEventListener('mouseleave', function () { tip.hidden = true; });
    cv.addEventListener('click', function (e) {
      var r = cv.getBoundingClientRect();
      var h = pick(e.clientX - r.left, e.clientY - r.top);
      if (h && h.go) { tip.hidden = true; h.go(); }
    });

    var api = {
      paint: paint,
      fit: fit,
      setView: function (v, opts) {
        if (!views[v]) return;
        st.view = v;
        opts = opts || {};
        for (var k in opts) st[k] = opts[k];
        paint(); render(); if (barEl && views[v].bar) barEl.innerHTML = views[v].bar(st);
      },
      info: infoEl,
      render: render
    };

    function render() {
      var v = views[st.view];
      if (!v) return;
      if (infoEl && v.info) infoEl.innerHTML = v.info(st);
      if (crumbEl && v.crumbs) {
        crumbEl.innerHTML = '';
        v.crumbs(st).forEach(function (cr) {
          var b = document.createElement('button');
          b.type = 'button';
          b.textContent = cr[1];
          if (cr[0] === st.view) b.setAttribute('aria-current', 'true');
          if (!cr[2]) b.disabled = true;
          else b.addEventListener('click', function () { cr[2](); });
          crumbEl.appendChild(b);
        });
      }
    }

    window.addEventListener('resize', fit);
    requestAnimationFrame(function () { fit(); });
    return api;
  }

  /* 让画布按固定节奏重绘（螺旋、电子都在动） */
  var tickers = [];
  (function loop() {
    for (var i = 0; i < tickers.length; i++) tickers[i]();
    requestAnimationFrame(loop);
  })();

  /* ================= 通用：元素 / 原子 ================= */
  var CAT_OF = { H: 1, C: 6, N: 7, O: 8, P: 15, S: 16, F: 9, Cl: 17, Br: 35, I: 53 };
  function elBySym(s) {
    for (var k in ELEMENTS) if (ELEMENTS[k].sym === s) return ELEMENTS[k];
    return null;
  }
  function drawAtomShape(c, W, H, sym, add, opts) {
    opts = opts || {};
    var el = elBySym(sym) || elBySym('C');
    var shells = shellsOf(el.z);
    var cx = W * 0.44, cy = H * 0.5;
    var Rmax = Math.min(W * 0.4, H * 0.44);
    var nucR = 17;
    var n = shells.length;

    c.save();
    c.beginPath(); c.arc(cx, cy, nucR + 12, 0, 6.2832);
    var g = c.createRadialGradient(cx, cy, 2, cx, cy, nucR + 12);
    g.addColorStop(0, 'rgba(193,65,44,.30)'); g.addColorStop(1, 'rgba(193,65,44,0)');
    c.fillStyle = g; c.fill();
    c.restore();
    dot(c, cx, cy, nucR, '#c2410c', 'rgba(150,40,25,.5)');
    label(c, sym, cx, cy + 1, { color: '#fff', size: 15, w: 800 });
    add({ x: cx, y: cy, r: nucR + 6, tip: sym + ' 原子核 · ' + el.z + ' 个质子 + ' + Math.max(0, Math.round(el.mass) - el.z) + ' 个中子' });

    for (var i = 0; i < n; i++) {
      var r = nucR + 12 + (i + 1) * (Rmax - nucR - 12) / n;
      c.beginPath(); c.arc(cx, cy, r, 0, 6.2832);
      c.strokeStyle = 'rgba(120,152,205,.5)'; c.lineWidth = 1.2; c.stroke();
      label(c, SHELL_NAME[i] + ' ' + shells[i], cx + Math.cos(Math.PI * 0.75) * r, cy + Math.sin(Math.PI * 0.75) * r,
        { size: 10, color: 'rgba(108,124,150,.95)', align: 'right' });
      var cnt = shells[i], phase = opts.t != null ? opts.t : Date.now() / 1000;
      for (var k = 0; k < cnt; k++) {
        var a = phase * 0.5 + k * 6.2832 / cnt + i * 0.7;
        dot(c, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 4.2, '#2f6fed');
      }
    }
    /* 右侧价电子说明 */
    var vx = W - 22;
    label(c, '价电子 ' + el.ve, vx, H * 0.5 - 22, { align: 'right', size: 12, color: '#6d7787' });
    label(c, el.zh + ' ' + el.sym, vx, H * 0.5, { align: 'right', size: 16, w: 800, color: '#1a2230' });
    label(c, '相对原子质量 ' + el.mass, vx, H * 0.5 + 22, { align: 'right', size: 11.5, color: '#6d7787' });
    return el;
  }
  function atomInfoHTML(sym) {
    var el = elBySym(sym) || elBySym('C');
    var shells = shellsOf(el.z);
    return '<h4>' + el.zh + ' ' + el.sym + '<em>' + el.en + '</em></h4>' +
      kv('原子序数', el.z) + kv('相对原子质量', el.mass) +
      kv('电子层排布', SHELL_NAME.slice(0, shells.length).map(function (s, i) { return s + shells[i]; }).join(' / ')) +
      kv('价电子', el.ve + ' 个') +
      kv('常见化合价', el.val || '—') +
      '<p class="note">' + (el.desc || '') + '</p>' +
      '<p class="note">生物体里的有机物主要由 C、H、O、N 四种原子搭起来，再加少量 P、S。碳之所以特殊，是因为它能连成四个键，还能互相成链成环。</p>';
  }
  function kv(k, v) {
    return '<div class="kv"><span>' + k + '</span><b>' + v + '</b></div>';
  }

  /* ================= 一、有机物 ================= */
  var orgState = { view: 'formula', item: ORG_ITEMS[0], groupIdx: 0, el: 'C' };
  var orgV;

  function atomsOf(it) {
    var text = (it.f || '') + ' ' + (it.s || '') + ' ' + (it.g || '');
    var out = [];
    var table = ['Cl', 'Br', 'C', 'H', 'O', 'N', 'S', 'P', 'F', 'I'];
    table.forEach(function (s) {
      if (s.length === 2) { if (text.indexOf(s) > -1 && out.indexOf(s) < 0) out.push(s); }
    });
    ['C', 'H', 'O', 'N', 'S', 'P'].forEach(function (s) {
      if (text.indexOf(s) > -1 && out.indexOf(s) < 0) out.push(s);
    });
    return out.length ? out : ['C', 'H'];
  }
  function groupsOf(it) {
    return String(it.g || '').split(/[、+＋]/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  var orgViews = {
    formula: {
      draw: function (c, W, H, st, add) {
        var it = st.item;
        var cx = W / 2;
        /* 顶部小标签 */
        label(c, it.gname + ' · ' + it.n, cx, 26, { size: 12, color: '#6d7787' });
        /* 结构简式大字 */
        var boxW = Math.min(W - 60, 660);
        var fs = 30;
        while (fs > 16) {
          c.font = '700 ' + fs + 'px ' + MONO;
          if (c.measureText(it.s).width <= boxW && it.s.length < 34) break;
          fs -= 1;
        }
        var h = wrap(c, it.s, cx, H * 0.34, boxW, fs * 1.5, { size: fs, w: 700, mono: true, color: '#1a2230', mid: true });
        /* 通式 */
        if (it.f) label(c, '通式  ' + it.f, cx, H * 0.34 + h / 2 + 26, { size: 13, mono: true, color: '#2f8f6a', w: 700 });
        /* 官能团 chips */
        var gs = groupsOf(it), y = H * 0.66;
        label(c, '点开看官能团', cx, y - 30, { size: 11.5, color: '#9aa4b2' });
        var chW = [], chShown = [], total = 0, gap = 10;
        gs.forEach(function (g2) {
          c.font = '600 12.5px ' + SANS;
          var shown = g2.length > 18 ? g2.slice(0, 17) + '…' : g2;
          var w = Math.min(c.measureText(shown).width + 26, W - 80);
          chW.push(w); total += w + gap;
          chShown.push(shown);
        });
        total -= gap;
        var x = cx - total / 2;
        gs.forEach(function (g2, i) {
          var w = chW[i];
          rr(c, x, y - 13, w, 27, 13);
          c.fillStyle = '#f2faf6'; c.fill();
          c.strokeStyle = '#7fc9ab'; c.lineWidth = 1.4; c.stroke();
          label(c, chShown[i], x + w / 2, y + 1, { size: 12.5, color: '#1d6b4e' });
          (function (idx, X, WW) {
            add({ x: X, y: y - 13, w: WW, h: 27, tip: g2 + '｜点击进入这一层', go: function () { orgV.setView('group', { groupIdx: idx }); } });
          })(i, x, w);
          x += w + gap;
        });
        /* 底部提示 */
        label(c, '分子 → 官能团 → 原子，可以一层层点下去', cx, H - 24, { size: 11.5, color: '#b3bcc8' });
      },
      info: function (st) {
        var it = st.item;
        return '<h4>' + it.n + '<em>' + it.gname + '</em></h4>' +
          '<p>' + it.d + '</p>' +
          kv('通式', it.f || '—') +
          kv('结构', it.s) +
          kv('官能团', it.g) +
          kv('代表物', it.ex) +
          '<p class="note"><b>性质：</b>' + it.p + '</p>' +
          '<p class="note">点画布上的绿色标签，能看到官能团长什么样、由哪些原子组成。</p>';
      },
      crumbs: function (st) {
        return [['formula', st.item.n, null], ['group', '官能团', function () { orgV.setView('group', { groupIdx: 0 }); }], ['atom', '原子', null]];
      },
      bar: function (st) {
        return '悬停看提示：绿色标签是官能团，点进去能看到它的原子组成。';
      }
    },
    group: {
      draw: function (c, W, H, st, add) {
        var it = st.item, gs = groupsOf(it);
        var gi = Math.min(st.groupIdx || 0, gs.length - 1);
        var gname = gs[gi];
        var none = /没有官能团|无官能团/.test(gname);
        label(c, it.n + (none ? ' · 碳骨架' : ' 的官能团'), W / 2, 30, { size: 12, color: '#6d7787' });
        var h = wrap(c, none ? '没有官能团' : gname, W / 2, H * 0.3, Math.min(W - 70, 620), 30, { size: 21, w: 800, color: '#1d6b4e', mid: true });
        label(c, none ? '性质全来自碳骨架：只有 C—C 单键和 C—H 键' : '来自：' + it.g,
          W / 2, H * 0.3 + h / 2 + 22, { size: 12, color: '#6d7787' });

        /* 原子球 */
        var els = atomsOf(it);
        var cy = H * 0.68, gap = Math.min(120, (W - 120) / Math.max(els.length, 1));
        var x0 = W / 2 - (els.length - 1) * gap / 2;
        label(c, '这个官能团里的原子（点开看电子层）', W / 2, cy - 62, { size: 11.5, color: '#9aa4b2' });
        els.forEach(function (s, i) {
          var x = x0 + i * gap;
          dot(c, x, cy, 24, '#fff', '#c8d6e5');
          dot(c, x, cy, 21, 'rgba(47,143,106,.10)');
          label(c, s, x, cy + 1, { size: 15, w: 800, color: '#1d6b4e' });
          (function (sym, X) {
            add({ x: X, y: cy, r: 28, tip: sym + ' 原子｜点开看电子层', go: function () { orgV.setView('atom', { el: sym }); } });
          })(s, x);
        });
      },
      info: function (st) {
        var it = st.item, gs = groupsOf(it);
        var gname = gs[Math.min(st.groupIdx || 0, gs.length - 1)];
        return '<h4>官能团<em>' + it.n + '</em></h4>' +
          '<p><b>' + gname + '</b> —— 决定这类分子“性格”的那一小块。</p>' +
          '<p>有机化学有个很有用的经验：<b>看官能团就能猜到性质</b>。同一个官能团挂在不同骨架上，反应大同小异；换了官能团，性质就全变了。</p>' +
          kv('所属分子', it.n) +
          kv('官能团原文', it.g) +
          kv('涉及元素', atomsOf(it).join('、')) +
          '<p class="note">点画布上的原子球，可以看这个原子的电子层和价电子。</p>';
      },
      crumbs: function (st) {
        return [['formula', st.item.n, function () { orgV.setView('formula'); }],
        ['group', '官能团', null], ['atom', '原子', null]];
      },
      bar: function () { return '点原子球，能看到它的电子层排布。'; }
    },
    atom: {
      draw: function (c, W, H, st, add) {
        drawAtomShape(c, W, H, st.el || 'C', add);
      },
      info: function (st) { return atomInfoHTML(st.el || 'C'); },
      crumbs: function (st) {
        return [['formula', st.item.n, function () { orgV.setView('formula'); }],
        ['group', '官能团', function () { orgV.setView('group', { groupIdx: 0 }); }],
        ['atom', (st.el || 'C') + ' 原子', null]];
      },
      bar: function () { return '这是原子的电子层。生物分子里的碳、氢、氧、氮，外层电子决定了它们怎么成键。'; }
    }
  };

  /* 分类树 */
  function buildTree() {
    var wrapEl = $('#orgTree');
    ORG_GROUPS.forEach(function (g, gi) {
      var sec = document.createElement('section');
      sec.className = 'tgroup';
      sec.dataset.open = gi === 0 ? '1' : '0';
      sec.dataset.id = g.id;

      var head = document.createElement('button');
      head.type = 'button';
      head.className = 'thead';
      head.innerHTML = '<span class="dot" style="background:' + g.color + '"></span>' +
        '<b>' + g.name + '</b><i>' + g.items.length + '</i><em>' + g.note + '</em><span class="caret">▾</span>';
      head.addEventListener('click', function () {
        sec.dataset.open = sec.dataset.open === '1' ? '0' : '1';
      });
      sec.appendChild(head);

      var box = document.createElement('div');
      box.className = 'titems';
      g.items.forEach(function (it) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.textContent = it.n;
        b.dataset.key = (it.n + ' ' + it.gname + ' ' + (it.ex || '') + ' ' + (it.g || '')).toLowerCase();
        b.addEventListener('click', function () { selectItem(it, b); });
        box.appendChild(b);
      });
      sec.appendChild(box);
      wrapEl.appendChild(sec);
    });
  }

  function selectItem(it, btn) {
    orgState.item = it; orgState.groupIdx = 0;
    var all = document.querySelectorAll('#orgTree .chip');
    for (var i = 0; i < all.length; i++) all[i].classList.remove('on');
    if (btn) btn.classList.add('on');
    $('#orgHint').textContent = it.gname + ' · ' + it.n + ' —— 资料在下面，模型在更下面。';
    renderOrgInfo(it);
    orgV.setView('formula');
  }

  function renderOrgInfo(it) {
    var g = { '烃类': '#f3c63f', '烃的衍生物': '#fbd9a0', '天然与生命分子': '#9ad0c2', '环骨架': '#f6a13c', '复合与杂类': '#c9b6e8' };
    $('#orgInfo').innerHTML =
      '<div class="org-head">' +
      '<span class="org-badge" style="background:' + it.color + ';color:' + it.ink + '">' + it.n + '</span>' +
      '<span class="org-formula">' + (it.f || it.s) + '</span>' +
      '<span class="org-sub">属于 <b>' + it.gname + '</b></span>' +
      '</div>' +
      '<div class="info-grid-bio">' +
      fi('通式', it.f || '—') + fi('结构简式', it.s) + fi('官能团／特征', it.g) + fi('代表物', it.ex) +
      '<dl class="fi wide"><dt>性质</dt><dd>' + it.p + '</dd></dl>' +
      '<dl class="fi wide"><dt>简介</dt><dd>' + it.d + '</dd></dl>' +
      '</div>';
    function fi(k, v) { return '<dl class="fi"><dt>' + k + '</dt><dd>' + v + '</dd></dl>'; }
  }

  /* ================= 二、从 DNA 到蛋白质 ================= */
  var bioState = { view: 'cell', el: 'C', base: 'A', node: 'cell' };

  function nodeCard(id) {
    var nd = NODES[id];
    var box = $('#nodeCard');
    if (!nd) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML =
      '<div class="nc-head"><b>' + nd.n + '</b><em>' + nd.en + '</em>' +
      (nd.view ? '<button class="btn" type="button" data-view="' + nd.view + '">在展示框里看 →</button>' : '') +
      '</div>' +
      '<p class="lead">' + nd.one + '</p>' +
      '<div class="nc-facts">' + nd.facts.map(function (f) {
        return '<dl><dt>' + f[0] + '</dt><dd>' + f[1] + '</dd></dl>';
      }).join('') + '</div>' +
      '<p class="note">' + nd.d + '</p>';
    var btn = box.querySelector('[data-view]');
    if (btn) btn.addEventListener('click', function () {
      var v = btn.dataset.view;
      bioV.setView(v, { node: id, base: id === 'base' || id === 'purine' ? (id === 'purine' ? 'A' : 'C') : bioState.base });
      $('#bioScenePanel').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  function buildFlow() {
    var host = $('#flow');
    FLOW_LANES.forEach(function (lane, li) {
      var d = document.createElement('div');
      d.className = 'lane';
      var head = document.createElement('div');
      head.className = 'lane-head';
      head.innerHTML = '<b>' + (li + 1) + '. ' + lane.name + '</b><i>' + lane.hint + '</i>';
      d.appendChild(head);
      var body = document.createElement('div');
      body.className = 'lane-body';
      lane.ids.forEach(function (id, i) {
        if (i) {
          var ar = document.createElement('span');
          ar.className = 'arrow' + (lane.sep ? ' soft' : (id === 'protein' || id === 'mrna' ? ' strong' : ''));
          ar.textContent = lane.sep || '→';
          body.appendChild(ar);
        }
        var nd = NODES[id];
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'fchip';
        b.dataset.id = id;
        b.innerHTML = nd.n;
        b.addEventListener('click', function () { pickNode(id, b); });
        body.appendChild(b);
      });
      d.appendChild(body);
      host.appendChild(d);
    });
  }

  function pickNode(id, btn) {
    var all = document.querySelectorAll('.fchip');
    for (var i = 0; i < all.length; i++) all[i].classList.toggle('on', all[i].dataset.id === id);
    nodeCard(id);
  }

  /* 碱基零件行 + 表 */
  function buildParts() {
    var parts = [
      ['磷酸', '—PO₄，带负电', '让核酸链带上电、溶于水'],
      ['五碳糖', 'DNA 是脱氧核糖，RNA 是核糖', '支撑碱基，决定链的方向 5′→3′'],
      ['碱基', 'A / G / C / T / U', '遗传字母，配对靠氢键'],
      ['核苷酸', '磷酸 + 糖 + 碱基', '核酸的基本单位'],
      ['核苷', '糖 + 碱基（去掉磷酸）', '很多抗病毒药是它的类似物'],
      ['核酸', '核苷酸连成链', 'DNA 存底稿，RNA 抄副本']
    ];
    $('#partRow').innerHTML = parts.map(function (p) {
      return '<div class="part"><b>' + p[0] + '</b><span class="eq">' + p[1] + '</span><span>' + p[2] + '</span></div>';
    }).join('');
  }

  function buildBaseTable() {
    var t = $('#baseTable');
    t.innerHTML = '<thead><tr><th>符号</th><th>中文</th><th>英文</th><th>类型</th><th>分子式</th><th>配对</th><th>氢键</th><th>DNA</th><th>RNA</th></tr></thead><tbody>' +
      BASES.map(function (b) {
        return '<tr data-s="' + b.s + '" style="cursor:pointer">' +
          '<td class="sym" style="color:' + BCOL[b.s] + '">' + b.s + '</td>' +
          '<td>' + b.zh + '</td><td>' + b.en + '</td>' +
          '<td><span class="tag ' + b.ring + '">' + b.type + '</span></td>' +
          '<td style="font-family:ui-monospace,Menlo,monospace">' + b.formula + '</td>' +
          '<td>' + b.pair + '</td><td>' + b.hb + '</td>' +
          '<td>' + (b.inDNA ? '✓' : '—') + '</td><td>' + (b.inRNA ? '✓' : '—') + '</td></tr>';
      }).join('') + '</tbody>';
    t.addEventListener('click', function (e) {
      var tr = e.target.closest('tr[data-s]');
      if (!tr) return;
      bioV.setView('base', { base: tr.dataset.s, node: 'base' });
      $('#bioScenePanel').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  function buildCodons() {
    var keys = Object.keys(CODON_TABLE);
    $('#codonGrid').innerHTML = keys.sort().map(function (k) {
      var v = CODON_TABLE[k];
      var stop = v[0] === '*';
      return '<i class="' + (stop ? 'stop' : '') + '"><b>' + v[0] + '</b>' + k + '</i>';
    }).join('');
  }

  /* ================= 三、细胞逐层展示框 ================= */
  function crumbCellChain(cur) {
    var L = [['cell', '细胞'], ['nucleus', '细胞核'], ['chromosome', '染色体'],
    ['dna', 'DNA'], ['gene', '基因'], ['base', '碱基'], ['atom', '原子']];
    var idx = 0;
    for (var i = 0; i < L.length; i++) if (L[i][0] === cur) idx = i;
    return L.slice(0, idx + 1).map(function (c, i) {
      return [c[0], c[1], i === idx ? null : function () { bioV.setView(c[0]); }];
    });
  }

  function drawCell(c, W, H, st, add) {
    var cx = W * 0.42, cy = H * 0.5;
    var R = Math.min(W * 0.3, H * 0.4);
    /* 细胞膜：不规则闭合曲线 */
    var pts = [];
    for (var i = 0; i < 16; i++) {
      var a = i / 16 * 6.2832;
      var rr2 = R * (1 + 0.055 * Math.sin(i * 2.3) + 0.035 * Math.cos(i * 3.1));
      pts.push([cx + Math.cos(a) * rr2 * 1.28, cy + Math.sin(a) * rr2 * 0.96]);
    }
    blob(c, pts);
    c.fillStyle = '#eef7f3'; c.fill();
    c.strokeStyle = '#5cb894'; c.lineWidth = 3; c.stroke();
    /* 双层膜暗示 */
    blob(c, pts);
    c.strokeStyle = 'rgba(92,184,148,.45)'; c.lineWidth = 1; c.stroke();

    /* 内质网 */
    c.strokeStyle = 'rgba(120,170,220,.55)'; c.lineWidth = 2;
    for (var e = 0; e < 3; e++) {
      c.beginPath();
      for (var x = -1; x <= 1; x += 0.02) {
        var px = cx + R * 0.55 + x * R * 0.5;
        var py = cy - R * 0.15 + e * 22 + Math.sin(x * 4 + e) * 12;
        x === -1 ? c.moveTo(px, py) : c.lineTo(px, py);
      }
      c.stroke();
    }
    /* 核糖体小点 */
    for (var k = 0; k < 7; k++) {
      dot(c, cx + R * 0.5 + (k % 4) * 22 - 20, cy - R * 0.02 + Math.floor(k / 4) * 26, 3.4, '#7d5bb8');
    }
    /* 线粒体 */
    [[0.62, 0.55, -0.4], [0.68, -0.35, 0.5], [-0.62, 0.5, 0.8]].forEach(function (m) {
      c.save();
      c.translate(cx + m[0] * R, cy + m[1] * R);
      c.rotate(m[2]);
      c.beginPath(); c.ellipse(0, 0, 36, 17, 0, 0, 6.2832);
      c.fillStyle = 'rgba(224,83,63,.13)'; c.fill();
      c.strokeStyle = 'rgba(224,83,63,.6)'; c.lineWidth = 2; c.stroke();
      c.beginPath();
      for (var t = -1; t <= 1; t += 0.12) { c.lineTo(t * 30, Math.sin(t * 7) * 8); }
      c.strokeStyle = 'rgba(224,83,63,.5)'; c.lineWidth = 1.4; c.stroke();
      c.restore();
    });

    /* 细胞核 */
    var nx = cx - R * 0.24, ny = cy - R * 0.06, nr = R * 0.36;
    c.beginPath(); c.arc(nx, ny, nr, 0, 6.2832);
    c.fillStyle = 'rgba(180,198,235,.35)'; c.fill();
    c.strokeStyle = '#8fa6d8'; c.lineWidth = 3; c.stroke();
    c.beginPath(); c.arc(nx, ny, nr - 6, 0, 6.2832);
    c.strokeStyle = 'rgba(143,166,216,.55)'; c.lineWidth = 1; c.stroke();
    /* 染色质 */
    c.strokeStyle = 'rgba(125,91,184,.7)'; c.lineWidth = 2;
    for (var s = 0; s < 3; s++) {
      c.beginPath();
      for (var u = -1; u <= 1; u += 0.05) {
        c.lineTo(nx + u * nr * 0.6, ny + s * 14 - 14 + Math.sin(u * 7 + s) * 7);
      }
      c.stroke();
    }
    dot(c, nx + nr * 0.34, ny - nr * 0.3, nr * 0.26, 'rgba(125,91,184,.22)', 'rgba(125,91,184,.5)');

    label(c, '细胞膜', cx + R * 1.08, cy - R * 0.82, { size: 11.5, color: '#4f9c7d' });
    label(c, '线粒体', cx + R * 0.62, cy + R * 0.78, { size: 11, color: '#c2410c' });
    label(c, '核糖体', cx + R * 0.52, cy - R * 0.16, { size: 11, color: '#7d5bb8' });
    label(c, '细胞核', nx, ny + nr + 16, { size: 12, color: '#4a72c4', w: 700 });

    add({ x: nx, y: ny, r: nr, tip: '细胞核 · 46 条染色体都在这里｜点击进入', go: function () { bioV.setView('nucleus'); } });
    add({ x: cx + R * 0.5, y: cy + 6, r: 44, tip: '核糖体 · 蛋白质在这里被装配｜点击进入', go: function () { bioV.setView('ribosome'); } });

    label(c, '真核细胞 · 直径约 10–30 μm', W * 0.86, H - 26, { size: 11.5, color: '#9aa4b2', align: 'right' });
  }

  function drawNucleus(c, W, H, st, add) {
    var cx = W * 0.44, cy = H * 0.5;
    var R = Math.min(W * 0.3, H * 0.38);
    /* 双层核膜 */
    c.beginPath(); c.arc(cx, cy, R, 0, 6.2832);
    c.fillStyle = 'rgba(180,198,235,.28)'; c.fill();
    c.strokeStyle = '#8fa6d8'; c.lineWidth = 4; c.stroke();
    c.beginPath(); c.arc(cx, cy, R - 8, 0, 6.2832);
    c.strokeStyle = 'rgba(143,166,216,.75)'; c.lineWidth = 1.6; c.stroke();
    /* 核孔 */
    for (var i = 0; i < 14; i++) {
      var a = i / 14 * 6.2832;
      var px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R;
      c.beginPath(); c.arc(px, py, 5, 0, 6.2832);
      c.fillStyle = '#fff'; c.fill();
      c.strokeStyle = '#8fa6d8'; c.lineWidth = 2; c.stroke();
    }
    /* 染色质：一团缠绕的线 */
    var threads = [[-0.52, -0.3, 1], [-0.05, -0.42, -1], [-0.3, 0.1, 1], [0.28, -0.05, -1], [0.05, 0.36, 1], [0.48, 0.28, -1]];
    threads.forEach(function (t, i) {
      c.beginPath();
      for (var u = 0; u <= 1; u += 0.02) {
        var x = cx + (t[0] + u * 0.4 * t[2]) * R;
        var y = cy + t[1] * R + Math.sin(u * 8 + i * 1.7) * R * 0.09;
        u ? c.lineTo(x, y) : c.moveTo(x, y);
      }
      c.strokeStyle = 'rgba(125,91,184,' + (0.42 + (i % 3) * 0.12) + ')';
      c.lineWidth = 2.6; c.lineCap = 'round'; c.stroke();
    });
    /* 核仁 */
    var nux = cx - R * 0.34, nuy = cy + R * 0.4;
    dot(c, nux, nuy, R * 0.15, 'rgba(125,91,184,.22)', 'rgba(125,91,184,.5)');
    label(c, '核仁', nux, nuy + 1, { size: 10, color: '#5b3f96' });
    label(c, '核膜（双层，带核孔）', cx, cy - R - 20, { size: 11.5, color: '#4a72c4' });
    label(c, '染色质', cx + R * 0.46, cy + R * 0.42, { size: 11.5, color: '#7d5bb8' });

    add({ x: cx, y: cy, r: R * 0.92, tip: '染色质 · 解开就是一根 DNA｜点击进入', go: function () { bioV.setView('chromosome'); } });
    label(c, '细胞核 · 直径约 6 μm', W * 0.86, H - 26, { size: 11.5, color: '#9aa4b2', align: 'right' });
  }

  function drawChromosome(c, W, H, st, add) {
    var cx = W * 0.44, cy = H * 0.5;
    var len = Math.min(W * 0.2, H * 0.37), bw = len * 0.5;
    var th = Math.max(17, Math.min(25, len * 0.17));

    function quad(t, x0, y0, x1, y1, x2, y2) {
      var u = 1 - t;
      return [u * u * x0 + 2 * u * t * x1 + t * t * x2,
      u * u * y0 + 2 * u * t * y1 + t * t * y2];
    }

    /* 四条臂，各自从中心出发，向外侧微微弯 */
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (a) {
      var ex = cx + a[0] * bw, ey = cy + a[1] * len;
      var gx = cx + a[0] * bw * 0.9, gy = cy + a[1] * len * 0.46;
      [['rgba(125,91,184,.34)', th], ['rgba(125,91,184,.26)', th - 9]].forEach(function (s) {
        c.beginPath(); c.moveTo(cx, cy); c.quadraticCurveTo(gx, gy, ex, ey);
        c.lineWidth = s[1]; c.lineCap = 'round'; c.strokeStyle = s[0]; c.stroke();
      });
      /* 横带 */
      for (var k = 0.32; k < 0.95; k += 0.23) {
        var p = quad(k, cx, cy, gx, gy, ex, ey);
        var p2 = quad(Math.min(1, k + 0.02), cx, cy, gx, gy, ex, ey);
        var ang = Math.atan2(p2[1] - p[1], p2[0] - p[0]) + Math.PI / 2;
        var half = th * 0.5;
        c.beginPath();
        c.moveTo(p[0] - Math.cos(ang) * half, p[1] - Math.sin(ang) * half);
        c.lineTo(p[0] + Math.cos(ang) * half, p[1] + Math.sin(ang) * half);
        c.strokeStyle = 'rgba(88,58,150,.3)'; c.lineWidth = 5; c.lineCap = 'butt'; c.stroke();
      }
    });

    /* 着丝点 */
    dot(c, cx, cy, th * 0.34, '#7d5bb8');
    label(c, '着丝点', cx, cy + th * 0.34 + 24, { size: 10.5, color: '#5b3f96' });
    c.beginPath(); c.moveTo(cx, cy + th * 0.34 + 4); c.lineTo(cx, cy + th * 0.34 + 13);
    c.strokeStyle = 'rgba(125,91,184,.5)'; c.lineWidth = 1.2; c.stroke();

    label(c, '一条染色体 = 一根 DNA 分子 + 组蛋白', cx, cy + len + 40, { size: 12.5, color: '#3b4757' });
    label(c, '人的细胞里共有 46 条（23 对）', cx, cy + len + 64, { size: 11.5, color: '#9aa4b2' });

    add({ x: cx, y: cy, r: len + 40, tip: '染色体 · 点进去看 DNA 双螺旋', go: function () { bioV.setView('dna'); } });
    label(c, '解开约 5 cm，被压缩 1 万倍', W * 0.86, H - 26, { size: 11.5, color: '#9aa4b2', align: 'right' });
  }

  function drawDna(c, W, H, st, add) {
    var cx = W * 0.44, top = H * 0.1, bot = H * 0.9;
    var amp = Math.min(W * 0.13, 82);
    var turns = 5.5, span = bot - top;
    var t0 = Date.now() / 1500;
    var seq = 'ATGCGATTACAGGCTAGCTAACGTT';
    function phaseAt(y) { return (y - top) / span * turns * 6.2832 + t0; }

    /* 碱基对：先画，像在两条链的后面 */
    for (var i = 0; i < 34; i++) {
      var y = top + span * (i / 33);
      var ph = phaseAt(y), s = Math.sin(ph), depth = Math.abs(Math.cos(ph));
      var b = seq[i % seq.length];
      var x1 = cx + s * amp, x2 = cx - s * amp;
      c.beginPath(); c.moveTo(x1, y); c.lineTo(x2, y);
      c.strokeStyle = BCOL[b];
      c.globalAlpha = 0.3 + 0.55 * depth;
      c.lineWidth = 2 + 2 * depth;
      c.stroke();
      c.globalAlpha = 1;
    }

    /* 两条主链：按 cos 判断前后，前面的粗一点深一点 */
    [0, Math.PI].forEach(function (off) {
      for (var y2 = top; y2 < bot; y2 += 4) {
        var ya = y2, yb = Math.min(bot, y2 + 4);
        var pa = phaseAt(ya) + off, pb = phaseAt(yb) + off;
        var front = Math.cos(pa) > 0;
        c.beginPath();
        c.moveTo(cx + Math.sin(pa) * amp, ya);
        c.lineTo(cx + Math.sin(pb) * amp, yb);
        c.strokeStyle = front ? 'rgba(47,111,237,.95)' : 'rgba(126,152,200,.5)';
        c.lineWidth = front ? 5.4 : 3;
        c.lineCap = 'round';
        c.stroke();
      }
    });

    /* 端标记 */
    var eTop = phaseAt(top), eBot = phaseAt(bot);
    label(c, '5′', cx - amp - 18, top + 4, { size: 11, color: '#4a72c4' });
    label(c, '3′', cx - amp - 18, bot - 4, { size: 11, color: '#4a72c4' });

    var lx = W * 0.86;
    label(c, '一条链 = 磷酸 + 糖 交替', lx, H * 0.3, { size: 12, color: '#3b4757', align: 'right' });
    label(c, '中间的横档 = 一对碱基', lx, H * 0.36, { size: 12, color: '#3b4757', align: 'right' });
    label(c, 'A=T 两个氢键 · G≡C 三个氢键', lx, H * 0.42, { size: 12, color: '#6d7787', align: 'right' });
    label(c, '双螺旋直径 2 nm · 一圈 10 个碱基对', lx, H * 0.48, { size: 12, color: '#6d7787', align: 'right' });
    label(c, '人的一个细胞里约 30 亿个碱基对', lx, H - 26, { size: 11.5, color: '#9aa4b2', align: 'right' });

    add({ x: cx - amp, y: top, w: amp * 2, h: span, tip: 'DNA · 点进来看一段基因', go: function () { bioV.setView('gene'); } });
  }

  function drawGene(c, W, H, st, add) {
    var x0 = W * 0.08, x1 = W * 0.92, cy = H * 0.5;
    var gx0 = x0 + (x1 - x0) * 0.26, gx1 = x0 + (x1 - x0) * 0.72;
    /* 骨架 */
    [cy - 26, cy + 26].forEach(function (yy) {
      c.beginPath(); c.moveTo(x0, yy); c.lineTo(x1, yy);
      c.strokeStyle = '#8fa6d8'; c.lineWidth = 4; c.lineCap = 'round'; c.stroke();
    });
    /* 碱基横档 */
    var seq = 'TACGGATCCTAGGCAT';
    for (var x = x0 + 8, i = 0; x < x1 - 6; x += 15, i++) {
      var b = seq[i % seq.length];
      c.beginPath(); c.moveTo(x, cy - 24); c.lineTo(x, cy + 24);
      c.strokeStyle = BCOL[b] + 'cc'; c.lineWidth = 3; c.stroke();
      label(c, b, x, cy, { size: 9, color: '#fff', w: 700 });
    }
    /* 基因区 */
    rr(c, gx0, cy - 52, gx1 - gx0, 104, 10);
    c.fillStyle = 'rgba(47,143,106,.10)'; c.fill();
    c.strokeStyle = '#2f8f6a'; c.lineWidth = 2; c.setLineDash([6, 5]); c.stroke(); c.setLineDash([]);
    label(c, '基因（一段有起止信号的 DNA）', (gx0 + gx1) / 2, cy - 66, { size: 12.5, color: '#1d6b4e', w: 700 });
    label(c, '启动子', gx0 - 6, cy - 42, { size: 10.5, color: '#c2410c', align: 'right' });
    label(c, '终止信号', gx1 + 6, cy + 48, { size: 10.5, color: '#c2410c', align: 'left' });
    label(c, '基因只占全部 DNA 的约 2%', W * 0.86, H - 26, { size: 11.5, color: '#9aa4b2', align: 'right' });

    add({ x: gx0, y: cy - 52, w: gx1 - gx0, h: 104, tip: '基因 · 点进去看碱基长什么样', go: function () { bioV.setView('base'); } });
    add({ x: x0, y: cy - 40, w: (gx0 - x0), h: 80, tip: '基因之间的间隔区（很多是调控序列）', go: null });
  }

  function drawNucleotide(c, W, H, st, add) {
    var cy = H * 0.5, cx = W * 0.5;
    /* 磷酸 */
    var px = cx - 190, py = cy;
    dot(c, px, py, 30, 'rgba(47,143,106,.14)', '#2f8f6a');
    label(c, 'P', px, py, { size: 18, w: 800, color: '#1d6b4e' });
    label(c, '磷酸', px, py + 48, { size: 11.5, color: '#4f9c7d' });
    /* 五碳糖 */
    var sx = cx - 40;
    ngon(c, sx, py, 42, 5, -Math.PI / 2);
    c.fillStyle = 'rgba(47,111,237,.10)'; c.fill();
    c.strokeStyle = '#4a72c4'; c.lineWidth = 2.4; c.stroke();
    label(c, '糖', sx, py, { size: 15, w: 800, color: '#274a86' });
    label(c, '五碳糖', sx, py + 58, { size: 11.5, color: '#4a72c4' });
    /* 碱基 */
    var bx = cx + 120;
    ngon(c, bx, py, 44, 6, 0);
    c.fillStyle = 'rgba(125,91,184,.14)'; c.fill();
    c.strokeStyle = '#7d5bb8'; c.lineWidth = 2.4; c.stroke();
    label(c, st.base || 'A', bx, py, { size: 18, w: 800, color: '#5b3f96' });
    label(c, '碱基', bx, py + 58, { size: 11.5, color: '#7d5bb8' });
    /* 键 */
    [[px + 30, py, sx - 42, py], [sx + 42, py, bx - 44, py]].forEach(function (l) {
      c.beginPath(); c.moveTo(l[0], l[1]); c.lineTo(l[2], l[3]);
      c.strokeStyle = '#c8d6e5'; c.lineWidth = 3; c.stroke();
    });
    label(c, '核苷酸 = 磷酸 + 五碳糖 + 碱基', cx, 44, { size: 13.5, w: 700, color: '#3b4757' });
    label(c, 'DNA 里是脱氧核糖，RNA 里是核糖', cx, 68, { size: 11.5, color: '#9aa4b2' });
    label(c, '去掉磷酸 → 核苷', cx, H - 40, { size: 11.5, color: '#9aa4b2' });

    add({ x: px, y: py, r: 34, tip: '磷酸基团｜带负电', go: function () { bioV.setView('atom', { el: 'P' }); } });
    add({ x: sx, y: py, r: 46, tip: '五碳糖｜点开看碳原子', go: function () { bioV.setView('atom', { el: 'C' }); } });
    add({ x: bx, y: py, r: 46, tip: BZH[st.base || 'A'] + '｜点开看碱基的环', go: function () { bioV.setView('base', { base: st.base || 'A' }); } });
  }

  function drawBase(c, W, H, st, add) {
    var b = st.base || 'A';
    var meta = BASES.filter(function (x) { return x.s === b; })[0] || BASES[0];
    var cx = W * 0.4, cy = H * 0.46;
    var purine = meta.ring === 'purine';

    label(c, meta.s + ' · ' + meta.zh, cx, 34, { size: 14, w: 800, color: BCOL[b] });
    label(c, meta.type + ' · ' + meta.formula, cx, 56, { size: 11.5, color: '#6d7787' });

    /* 环骨架 */
    c.lineWidth = 2.6; c.strokeStyle = BCOL[b]; c.lineJoin = 'round';
    function V(x0, y0, r, deg) {
      var a = deg * Math.PI / 180;
      return [x0 + Math.cos(a) * r, y0 + Math.sin(a) * r];
    }
    function nAt(p) {
      dot(c, p[0], p[1], 11, '#fff', BCOL[b]);
      label(c, 'N', p[0], p[1] + 1, { size: 10, w: 800, color: BCOL[b] });
    }
    if (purine) {
      var r6 = 56, r5 = 44;
      var hx = cx - 44, hy = cy;
      ngon(c, hx, hy, r6, 6, Math.PI / 6); c.stroke();
      /* 五元环：左边一条竖边贴在六元环右竖边上 */
      var cx5 = hx + r6 * Math.cos(Math.PI / 6) + r5 * 0.809;
      ngon(c, cx5, hy, r5, 5, Math.PI * 0.8); c.stroke();
      nAt(V(hx, hy, r6, 150)); nAt(V(hx, hy, r6, 210));
      nAt(V(cx5, hy, r5, 288)); nAt(V(cx5, hy, r5, 72));
      label(c, '六元环', hx, hy - 1, { size: 10.5, color: 'rgba(90,90,110,.5)' });
      label(c, '五元环', cx5, hy + 1, { size: 10.5, color: 'rgba(90,90,110,.5)' });
      if (b === 'A') label(c, '—NH₂', hx - 58, hy + 6, { size: 12, color: BCOL[b], align: 'right' });
      if (b === 'G') {
        label(c, '=O', hx - 52, hy - 46, { size: 12.5, color: BCOL[b], align: 'right' });
        label(c, '—NH₂', hx - 56, hy + 40, { size: 12.5, color: BCOL[b], align: 'right' });
      }
    } else {
      ngon(c, cx, cy, 58, 6, Math.PI / 6); c.stroke();
      nAt(V(cx, cy, 58, 150)); nAt(V(cx, cy, 58, 210));
      label(c, '六元环', cx, cy - 1, { size: 10.5, color: 'rgba(90,90,110,.5)' });
      if (b === 'C') {
        label(c, '=O', cx + 64, cy - 26, { size: 12.5, color: BCOL[b], align: 'left' });
        label(c, '—NH₂', cx + 64, cy + 16, { size: 12.5, color: BCOL[b], align: 'left' });
      }
      if (b === 'T') label(c, '—CH₃', cx + 64, cy + 18, { size: 12.5, color: BCOL[b], align: 'left' });
      if (b === 'U') label(c, '比 T 少一个甲基', cx + 64, cy + 18, { size: 11, color: '#9aa4b2', align: 'left' });
    }
    /* 配对信息 */
    var mx = W * 0.78;
    label(c, '与 ' + meta.pair + ' 配对', mx, H * 0.34, { size: 13, w: 700, color: '#3b4757', align: 'left' });
    label(c, meta.hb + ' 个氢键', mx, H * 0.34 + 22, { size: 12, color: '#6d7787', align: 'left' });
    label(c, meta.ring === 'purine' ? '嘌呤：双环，个头大' : '嘧啶：单环，个头小', mx, H * 0.34 + 46, { size: 11.5, color: '#9aa4b2', align: 'left' });
    label(c, '点原子看电子层', mx, H * 0.34 + 74, { size: 11.5, color: '#2f8f6a', align: 'left' });

    /* 原子球 */
    var els = meta.ring === 'purine' ? ['C', 'N', 'O', 'H'] : ['C', 'N', 'O', 'H'];
    var gy = H * 0.74, gap = 66, x0 = cx - (els.length - 1) * gap / 2;
    els.forEach(function (s, i) {
      var x = x0 + i * gap;
      dot(c, x, gy, 21, '#fff', '#c8d6e5');
      label(c, s, x, gy + 1, { size: 14, w: 800, color: '#3b4757' });
      (function (sym, X) {
        add({ x: X, y: gy, r: 25, tip: sym + ' 原子｜点开看电子层', go: function () { bioV.setView('atom', { el: sym }); } });
      })(s, x);
    });
    add({ x: cx - 100, y: cy - 90, w: 200, h: 180, tip: meta.zh + ' 的环状骨架', go: null });
  }

  function drawMrna(c, W, H, st, add) {
    var cy = H * 0.46, x0 = W * 0.06, x1 = W * 0.94;
    var codons = ['AUG', 'UUU', 'GGC', 'ACG', 'UAA'];
    var cw = (x1 - x0) / codons.length;
    /* 主链 */
    c.beginPath(); c.moveTo(x0, cy - 34); c.lineTo(x1, cy - 34);
    c.strokeStyle = '#4a72c4'; c.lineWidth = 3; c.stroke();
    codons.forEach(function (cd, i) {
      var x = x0 + i * cw;
      rr(c, x + 6, cy - 34, cw - 12, 68, 9);
      c.fillStyle = i === 0 ? 'rgba(47,143,106,.14)' : 'rgba(47,111,237,.07)';
      c.fill();
      c.strokeStyle = i === 0 ? '#2f8f6a' : '#a9bbd8'; c.lineWidth = 1.4; c.stroke();
      label(c, cd, x + cw / 2, cy - 8, { size: 17, w: 800, mono: true, color: '#1a2230' });
      var info = CODON_TABLE[cd];
      label(c, (info[1] || ''), x + cw / 2, cy + 16, { size: 11, color: info[0] === '*' ? '#c2410c' : '#6d7787' });
      (function (seq, X, WW) {
        add({ x: X, y: cy - 34, w: WW, h: 68, tip: '密码子 ' + seq + ' → ' + CODON_TABLE[seq][1] + '｜点击看解释', go: function () { bioV.setView('mrna', { node: 'codon' }); pickNode('codon'); } });
      })(cd, x, cw);
    });
    label(c, '5′', x0 - 2, cy - 48, { size: 11, color: '#6d7787', align: 'left' });
    label(c, '3′', x1 + 2, cy - 48, { size: 11, color: '#6d7787', align: 'right' });
    label(c, 'mRNA：每 3 个碱基一组，叫一个密码子', W / 2, H - 56, { size: 12.5, color: '#3b4757' });
    label(c, 'AUG 是起始信号，UAA / UAG / UGA 是终止信号', W / 2, H - 34, { size: 11.5, color: '#9aa4b2' });
  }

  function drawTrna(c, W, H, st, add) {
    var cx = W * 0.44, cy = H * 0.5;
    /* 三叶草：三个环 + 一条茎 */
    c.strokeStyle = '#4a72c4'; c.lineWidth = 3; c.lineJoin = 'round';
    var loops = [[-82, -54, 40], [0, -82, 44], [82, -54, 40]];
    /* 主干 */
    c.beginPath(); c.moveTo(cx - 54, cy + 12); c.lineTo(cx, cy + 114); c.lineTo(cx + 54, cy + 12); c.stroke();
    loops.forEach(function (l, i) {
      c.beginPath(); c.arc(cx + l[0], cy + l[1], l[2], 0, 6.2832);
      c.fillStyle = 'rgba(47,111,237,.07)'; c.fill();
      c.strokeStyle = '#4a72c4'; c.lineWidth = 3; c.stroke();
      label(c, ['D 环', '反密码子环', 'T 环'][i], cx + l[0], cy + l[1] + 1, { size: 10.5, color: '#4a72c4' });
    });
    /* 氨基酸 */
    rr(c, cx - 48, cy - 170, 96, 30, 9);
    c.fillStyle = 'rgba(194,65,12,.12)'; c.fill();
    c.strokeStyle = '#c2410c'; c.lineWidth = 2; c.stroke();
    label(c, '氨基酸', cx, cy - 155, { size: 11.5, w: 700, color: '#c2410c' });
    c.beginPath(); c.moveTo(cx, cy - 140); c.lineTo(cx, cy - 127);
    c.strokeStyle = '#c2410c'; c.lineWidth = 2.4; c.stroke();
    /* 反密码子 */
    rr(c, cx - 50, cy + 72, 100, 34, 8);
    c.fillStyle = '#fff'; c.fill();
    c.strokeStyle = '#2f8f6a'; c.lineWidth = 2; c.stroke();
    label(c, 'UAC', cx, cy + 89, { size: 16, w: 800, mono: true, color: '#1d6b4e' });
    label(c, '反密码子', cx, cy + 124, { size: 11, color: '#6d7787' });

    var lx = W * 0.8;
    label(c, '一头认密码子，一头带氨基酸', lx, H * 0.3, { size: 12, color: '#3b4757', align: 'right' });
    label(c, '形状像三叶草，实际折成 L 形', lx, H * 0.36, { size: 11.5, color: '#9aa4b2', align: 'right' });
    label(c, '约 76–90 个碱基', lx, H * 0.42, { size: 11.5, color: '#9aa4b2', align: 'right' });

    add({ x: cx, y: cy + 89, r: 48, tip: '反密码子 UAC → 认 mRNA 上的 AUG｜点击看密码子', go: function () { bioV.setView('mrna', { node: 'codon' }); pickNode('codon'); } });
    add({ x: cx, y: cy - 155, r: 50, tip: 'tRNA 携带的氨基酸（这里装的是甲硫氨酸）', go: function () { bioV.setView('protein'); pickNode('amino'); } });
  }

  function drawRibosome(c, W, H, st, add) {
    var cx = W * 0.44, cy = H * 0.5;
    var bigCy = cy - 52, bigRy = 60, bigRx = 112;
    var smallCy = cy + 64, smallRy = 34, smallRx = 96;

    /* 大亚基 */
    c.beginPath(); c.ellipse(cx, bigCy, bigRx, bigRy, 0, 0, 6.2832);
    c.fillStyle = 'rgba(125,91,184,.16)'; c.fill();
    c.strokeStyle = '#7d5bb8'; c.lineWidth = 2.4; c.stroke();
    label(c, '大亚基（rRNA + 蛋白）', cx - 40, bigCy - 6, { size: 11.5, color: '#5b3f96' });
    label(c, '形成肽键的催化中心在这里', cx - 40, bigCy + 14, { size: 10.5, color: 'rgba(91,63,150,.7)' });

    /* 小亚基 */
    c.beginPath(); c.ellipse(cx, smallCy, smallRx, smallRy, 0, 0, 6.2832);
    c.fillStyle = 'rgba(47,111,237,.10)'; c.fill();
    c.strokeStyle = '#4a72c4'; c.lineWidth = 2.4; c.stroke();
    label(c, '小亚基', cx, smallCy + 1, { size: 11, color: '#274a86' });

    /* mRNA：一条带子，从两个亚基之间的缝里穿过去 */
    var my = cy + 18, mh = 20;
    rr(c, cx - 214, my - mh / 2, 428, mh, 9);
    c.fillStyle = '#e9effb'; c.fill();
    c.strokeStyle = '#9db4d8'; c.lineWidth = 1.2; c.stroke();
    var seq = ['AUG', 'UUU', 'GGC'];
    seq.forEach(function (s, i) {
      label(c, s, cx - 44 + i * 60, my + 1, { size: 11, w: 700, mono: true, color: '#274a86' });
    });
    label(c, 'mRNA 5′→3′', cx + 220, my, { size: 11, color: '#4a72c4', align: 'left' });

    /* 进来的 tRNA：反密码子对在 AUG 上 */
    var tx = cx + 78;
    c.beginPath(); c.moveTo(tx, my - 10); c.lineTo(tx, bigCy + 24);
    c.strokeStyle = '#2f8f6a'; c.lineWidth = 3; c.stroke();
    rr(c, tx - 26, bigCy - 4, 52, 28, 8);
    c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#2f8f6a'; c.lineWidth = 1.6; c.stroke();
    label(c, 'tRNA', tx, bigCy + 10, { size: 11, color: '#1d6b4e' });

    /* 正在变长的肽链 */
    var px = cx - 168, py = bigCy - 70;
    for (var i = 0; i < 5; i++) {
      dot(c, px + i * 21, py + Math.sin(i * 1.3) * 7, 8.5, 'rgba(194,65,12,.18)', '#c2410c');
    }
    c.beginPath(); c.moveTo(px + 84, py); c.quadraticCurveTo(cx - 96, bigCy - 44, tx - 22, bigCy - 4);
    c.strokeStyle = 'rgba(194,65,12,.4)'; c.lineWidth = 2; c.setLineDash([4, 4]); c.stroke(); c.setLineDash([]);
    label(c, '正在变长的多肽链', px + 44, py - 24, { size: 11, color: '#c2410c' });

    label(c, '核糖体：一台会走的装配机器，每秒装 2–20 个氨基酸', W / 2, H - 26, { size: 12, color: '#6d7787' });

    add({ x: cx, y: bigCy, r: 74, tip: '核糖体大亚基 · 形成肽键的催化中心在这里', go: function () { pickNode('peptide'); bioV.setView('protein', { node: 'peptide' }); } });
    add({ x: px + 44, y: py, r: 46, tip: '多肽链｜点进去看蛋白质', go: function () { pickNode('polypeptide'); bioV.setView('protein', { node: 'polypeptide' }); } });
  }

  function drawProtein(c, W, H, st, add) {
    var cx = W * 0.42, cy = H * 0.5;
    /* 一条折叠成团的链 */
    var R = Math.min(W * 0.23, H * 0.32);
    var anchors = [];
    for (var i = 0; i < 14; i++) {
      var t = i / 13;
      var a = t * Math.PI * 2 * 1.55 + 0.5;
      var rad = R * (0.96 - 0.52 * t) * (1 + 0.07 * Math.sin(a * 3));
      anchors.push([cx + Math.cos(a) * rad * 1.06, cy + Math.sin(a) * rad * 0.84]);
    }
    c.beginPath();
    c.moveTo(anchors[0][0], anchors[0][1]);
    for (var k = 0; k < anchors.length - 1; k++) {
      var p0 = anchors[k - 1] || anchors[k], p1 = anchors[k], p2 = anchors[k + 1], p3 = anchors[k + 2] || p2;
      c.bezierCurveTo(
        p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
        p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
        p2[0], p2[1]
      );
    }
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.strokeStyle = 'rgba(194,65,12,.28)'; c.lineWidth = 13; c.stroke();
    c.strokeStyle = '#c2410c'; c.lineWidth = 5; c.stroke();
    /* 氨基酸节点 */
    anchors.forEach(function (p) { dot(c, p[0], p[1], 5.5, '#fff', '#c2410c'); });

    /* 结构域 */

    var lx = W * 0.94;
    label(c, '一级结构：氨基酸的顺序', lx, H * 0.24, { size: 11.5, color: '#6d7787', align: 'right' });
    label(c, '二级结构：α 螺旋 / β 折叠', lx, H * 0.3, { size: 11.5, color: '#6d7787', align: 'right' });
    label(c, '三级结构：整条链的三维形状', lx, H * 0.36, { size: 11.5, color: '#6d7787', align: 'right' });
    label(c, '四级结构：几条链拼成一体（如血红蛋白）', lx, H * 0.42, { size: 11.5, color: '#6d7787', align: 'right' });
    label(c, '形状决定功能：折叠错了，蛋白就废了', lx, H * 0.5, { size: 11.5, color: '#c2410c', align: 'right' });

    add({ x: cx, y: cy, r: Math.min(W * 0.26, H * 0.32), tip: '折叠好的蛋白质｜点进去看酶', go: function () { bioV.setView('enzyme'); pickNode('enzyme'); } });
  }

  function drawEnzyme(c, W, H, st, add) {
    var cx = W * 0.42, cy = H * 0.5;
    var R = Math.min(W * 0.17, H * 0.3);
    var mouth = 0.42;

    /* 酶：一个球，右边挖出一个圆口袋 */
    c.beginPath(); c.arc(cx, cy, R, 0, 6.2832);
    c.fillStyle = 'rgba(194,65,12,.12)'; c.fill();
    c.strokeStyle = '#c2410c'; c.lineWidth = 2.6; c.stroke();

    var px0 = cx + R * 1.03, py0 = cy, pr0 = R * 0.36;
    c.save();
    c.globalCompositeOperation = 'destination-out';
    c.beginPath(); c.arc(px0, py0, pr0, 0, 6.2832); c.fill();
    c.restore();
    c.save();
    c.beginPath(); c.arc(cx, cy, R - 1.2, 0, 6.2832); c.clip();
    c.beginPath(); c.arc(px0, py0, pr0, 0, 6.2832);
    c.strokeStyle = '#c2410c'; c.lineWidth = 2.6; c.stroke();
    c.restore();

    label(c, '酶', cx - R * 0.44, cy - R * 0.08, { size: 16, w: 800, color: '#c2410c' });
    label(c, '活性位点（口袋）', px0 - pr0 - 14, py0 + pr0 + 26, { size: 11, color: '#8a5a3c', align: 'right' });

    /* 底物：从右上进来，正好卡进口袋 */
    var sx = cx + R * 1.16, sy = cy - R * 0.92;
    ngon(c, sx, sy, 24, 6, 0);
    c.fillStyle = 'rgba(47,111,237,.14)'; c.fill();
    c.strokeStyle = '#2f6fed'; c.lineWidth = 2; c.stroke();
    label(c, '底物', sx, sy - 36, { size: 11, color: '#2f6fed' });
    c.beginPath(); c.moveTo(sx - 10, sy + 24); c.quadraticCurveTo(px0 + pr0 * 0.4, cy - R * 0.5, px0 - pr0 * 0.2, py0 - 6);
    c.strokeStyle = 'rgba(47,111,237,.45)'; c.lineWidth = 2; c.setLineDash([4, 4]); c.stroke(); c.setLineDash([]);

    /* 产物：从右下出去 */
    var qx = cx + R * 1.2, qy = cy + R * 0.82;
    [0, 1].forEach(function (i) {
      dot(c, qx + i * 34 - 17, qy, 11, 'rgba(47,143,106,.16)', '#2f8f6a');
    });
    label(c, '产物', qx + 1, qy + 32, { size: 11, color: '#1d6b4e' });
    c.beginPath(); c.moveTo(px0 - pr0 * 0.2, py0 + 8); c.quadraticCurveTo(px0 + 10, cy + R * 0.5, qx - 22, qy - 16);
    c.strokeStyle = 'rgba(47,143,106,.45)'; c.lineWidth = 2; c.setLineDash([4, 4]); c.stroke(); c.setLineDash([]);

    label(c, '酶把反应的“门槛”降低，自己不消耗', cx, H - 50, { size: 12.5, color: '#3b4757' });
    label(c, '温度太高、pH 太偏，活性位点变形 → 酶失活', cx, H - 28, { size: 11.5, color: '#c2410c' });

    add({ x: px0 - pr0 * 0.3, y: py0, r: 26, tip: '活性位点｜只有形状对得上的底物才进得来', go: null });
    add({ x: sx, y: sy, r: 30, tip: '底物｜它要在这里被切开或拼起来', go: function () { pickNode('amino'); bioV.setView('protein', { node: 'amino' }); } });
  }

  /* 各视图的侧栏 */
  function nodeAside(id, extra) {
    var nd = NODES[id];
    if (!nd) return '';
    return '<h4>' + nd.n + '<em>' + nd.en + '</em></h4>' +
      '<p>' + nd.one + '</p>' +
      nd.facts.map(function (f) { return kv(f[0], f[1]); }).join('') +
      '<p class="note">' + nd.d + '</p>' + (extra || '');
  }
  function linksRow(items) {
    return '<p class="note">' + items.map(function (x) {
      return '<button class="btn" type="button" data-go="' + x[0] + '" style="margin:2px 4px 2px 0;padding:2px 9px;font-size:11.5px">' + x[1] + '</button>';
    }).join('') + '</p>';
  }

  var cellViews = {
    cell: {
      draw: drawCell,
      info: function (st) { return nodeAside('cell', '<p class="note">点核糖体可以直接跳到“翻译车间”。</p>'); },
      crumbs: function () { return crumbCellChain('cell'); },
      bar: function () { return '点细胞核进去，能看到 46 条染色体。'; }
    },
    nucleus: {
      draw: drawNucleus,
      info: function (st) { return nodeAside('nucleus', linksRow([['chromosome', '染色体 →'], ['dna', 'DNA →']])); },
      crumbs: function () { return crumbCellChain('nucleus'); },
      bar: function () { return '点染色质，继续缩小到染色体。'; }
    },
    chromosome: {
      draw: drawChromosome,
      info: function (st) { return nodeAside('chromosome', linksRow([['dna', 'DNA 双螺旋 →']])); },
      crumbs: function () { return crumbCellChain('chromosome'); },
      bar: function () { return '一条染色体只有一根 DNA，解开有 5 厘米长。'; }
    },
    dna: {
      draw: drawDna,
      info: function (st) { return nodeAside('dna', linksRow([['gene', '基因 →'], ['nucleotide', '核苷酸零件 →']])); },
      crumbs: function () { return crumbCellChain('dna'); },
      bar: function () { return '双螺旋在动：两条链反向，中间是碱基对。'; }
    },
    gene: {
      draw: drawGene,
      info: function (st) { return nodeAside('gene', linksRow([['base', '碱基 →']])); },
      crumbs: function () { return crumbCellChain('gene'); },
      bar: function () { return '点虚线框里的基因，进入碱基层。'; }
    },
    nucleotide: {
      draw: drawNucleotide,
      info: function (st) {
        return nodeAside('nucleotide', linksRow([['base', '碱基 →'], ['atom', '原子 →']])) +
          '<p class="note">点三块零件，可以分别看磷酸、糖、碱基。</p>';
      },
      crumbs: function () { return [['nucleotide', '核苷酸', null], ['base', '碱基', function () { bioV.setView('base'); }], ['atom', '原子', null]]; },
      bar: function () { return '核苷酸 = 磷酸 + 五碳糖 + 碱基。'; }
    },
    base: {
      draw: drawBase,
      info: function (st) {
        var b = BASES.filter(function (x) { return x.s === (st.base || 'A'); })[0] || BASES[0];
        return '<h4>' + b.s + ' ' + b.zh + '<em>' + b.en + '</em></h4>' +
          '<p>' + (b.ring === 'purine' ? '嘌呤：六元环 + 五元环稠合，个头大。' : '嘧啶：只有六元环，个头小。') + '</p>' +
          kv('类型', b.type) + kv('分子式', b.formula) + kv('配对', b.pair) +
          kv('氢键', b.hb + ' 个') + kv('在 DNA 中', b.inDNA ? '有' : '没有') + kv('在 RNA 中', b.inRNA ? '有' : '没有') +
          '<p class="note">碱基就是遗传字母。三个字母一组就是一个密码子，20 种氨基酸靠 64 个密码子编码。</p>' +
          '<p class="note">' + BASES.map(function (x) {
            return '<button class="btn" type="button" data-base="' + x.s + '" style="margin:2px 4px 2px 0;padding:2px 8px;font-size:11.5px">' + x.s + ' ' + x.zh + '</button>';
          }).join('') + '</p>' +
          linksRow([['atom', '看原子 →']]);
      },
      crumbs: function () { return crumbCellChain('base'); },
      bar: function () { return '环上的 N 是氮原子；下面四颗球可以点进原子层。'; }
    },
    atom: {
      draw: function (c, W, H, st, add) { drawAtomShape(c, W, H, st.el || 'C', add); },
      info: function (st) { return atomInfoHTML(st.el || 'C'); },
      crumbs: function () { return crumbCellChain('atom'); },
      bar: function () { return '到这里就到头了：再往下是原子核和电子，可以回化学版继续钻。'; }
    },
    mrna: {
      draw: drawMrna,
      info: function (st) {
        return nodeAside(st.node === 'codon' ? 'codon' : 'mrna', linksRow([['trna', 'tRNA →'], ['ribosome', '核糖体 →']]));
      },
      crumbs: function () { return [['mrna', 'mRNA', null], ['trna', 'tRNA', function () { bioV.setView('trna'); }], ['ribosome', '核糖体', function () { bioV.setView('ribosome'); }]]; },
      bar: function () { return '点任意一个密码子，看它编码哪个氨基酸。'; }
    },
    trna: {
      draw: drawTrna,
      info: function (st) { return nodeAside('trna', linksRow([['ribosome', '核糖体 →'], ['codon', '密码子 →']])); },
      crumbs: function () { return [['mrna', 'mRNA', function () { bioV.setView('mrna'); }], ['trna', 'tRNA', null], ['ribosome', '核糖体', function () { bioV.setView('ribosome'); }]]; },
      bar: function () { return '一头是反密码子，一头是氨基酸——钥匙和货。'; }
    },
    ribosome: {
      draw: drawRibosome,
      info: function (st) { return nodeAside('rrna', linksRow([['protein', '蛋白质 →'], ['mrna', 'mRNA →']]) + '<p class="note">形成肽键的催化中心是 rRNA，不是蛋白质——核糖体本质上是一种核酶。</p>'); },
      crumbs: function () { return [['mrna', 'mRNA', function () { bioV.setView('mrna'); }], ['ribosome', '核糖体', null], ['protein', '蛋白质', function () { bioV.setView('protein'); }]]; },
      bar: function () { return '点左边那条正在变长的链，进入蛋白质。'; }
    },
    protein: {
      draw: drawProtein,
      info: function (st) { return nodeAside(st.node === 'folding' ? 'folding' : (st.node === 'amino' ? 'amino' : 'protein'), linksRow([['enzyme', '酶 →']])); },
      crumbs: function () { return [['ribosome', '核糖体', function () { bioV.setView('ribosome'); }], ['protein', '蛋白质', null], ['enzyme', '酶', function () { bioV.setView('enzyme'); }]]; },
      bar: function () { return '一条链自己折叠成三维形状，形状决定功能。'; }
    },
    enzyme: {
      draw: drawEnzyme,
      info: function (st) { return nodeAside('enzyme', linksRow([['protein', '蛋白质 →']])); },
      crumbs: function () { return [['protein', '蛋白质', function () { bioV.setView('protein'); }], ['enzyme', '酶', null]]; },
      bar: function () { return '活性位点的形状必须和底物严丝合缝。'; }
    }
  };

  /* ================= 启动 ================= */
  var bioV;

  function boot() {
    buildTree();
    buildFlow();
    buildParts();
    buildBaseTable();
    buildCodons();

    orgV = Viewer({
      canvas: $('#oscene'), tip: $('#otip'), info: $('#oinfo'), crumbs: $('#ocrumbs'), bar: $('#otip2'),
      state: orgState, views: orgViews
    });
    bioV = Viewer({
      canvas: $('#bscene'), tip: $('#btip'), info: $('#binfo'), crumbs: $('#bcrumbs'), bar: $('#btip2'),
      state: bioState, views: cellViews
    });
    tickers.push(function () {
      if (orgState.view === 'atom') orgV.paint();
      if (bioState.view === 'dna' || bioState.view === 'atom') bioV.paint();
    });

    /* 侧栏里的按钮（切层 / 换碱基） */
    document.addEventListener('click', function (e) {
      var go = e.target.closest('[data-go]');
      if (go) { var v = go.dataset.go; bioV.setView(v); return; }
      var bs = e.target.closest('[data-base]');
      if (bs) { bioV.setView('base', { base: bs.dataset.base }); return; }
    });

    /* 默认选中第一个有机物 + 默认术语 */
    var firstChip = $('#orgTree .chip');
    if (firstChip) selectItem(ORG_ITEMS[0], firstChip);
    pickNode('gene');
    bioV.setView('cell');

    /* 搜索 */
    var q = $('#q');
    if (q) q.addEventListener('input', function () {
      var v = q.value.trim().toLowerCase();
      var hit = 0, lastGroup = null;
      document.querySelectorAll('#orgTree .tgroup').forEach(function (sec) {
        var shown = 0;
        sec.querySelectorAll('.chip').forEach(function (b) {
          var ok = !v || b.dataset.key.indexOf(v) > -1;
          b.classList.toggle('hide', !ok);
          if (ok) { shown++; hit++; }
        });
        sec.style.display = shown ? '' : 'none';
        if (v && shown) { sec.dataset.open = '1'; lastGroup = sec; }
        if (!v) sec.dataset.open = sec.dataset.id === ORG_GROUPS[0].id ? '1' : '0';
      });
      var cnt = $('#qCount');
      if (cnt) cnt.textContent = v ? hit + ' 项' : '';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* 调试钩子（也方便以后在控制台直接切层） */
  window.__wgsjBio = {
    get bio() { return bioV; },
    get org() { return orgV; },
    pickNode: function (id) { pickNode(id); },
    organic: function (name) {
      var chips = document.querySelectorAll('#orgTree .chip');
      for (var i = 0; i < chips.length; i++) if (chips[i].textContent === name) { chips[i].click(); return true; }
      return false;
    }
  };
})();