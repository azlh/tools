/* 微观世界 · 主逻辑
   1) 周期表  2) 元素介绍  3) 原子模型展示框（悬停提示 + 逐层下钻）
   4) 基本粒子表 + 四种力  5) 自由装配台（拖拽吸附） */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var CAT_COLOR = {
    noble: '#d9edfb', nonmetal: '#224f8c', metalloid: '#2f8f8a', main: '#f3c63f',
    transition: '#fbeec4', lanth: '#f6a13c', actin: '#ef7c22'
  };
  var CAT_INK = {
    noble: '#14486b', nonmetal: '#eef4ff', metalloid: '#eafaf7', main: '#4a3400',
    transition: '#5d4a12', lanth: '#4a2b00', actin: '#3d1c00'
  };
  var NO_STABLE = function (z) { return z === 43 || z === 61 || z >= 84; };
  var SANS = 'ui-sans-serif,system-ui,"PingFang SC","Microsoft YaHei",sans-serif';

  var state = { z: 1, cat: null, query: '' };
  function current() { return ELEMENTS[state.z - 1]; }

  /* ================= 1. 周期表 ================= */
  var grid = $('#grid');
  var cellOf = {};

  /* 元素符号的字母在英文名里大写：Beryllium + Be → BEryllium；Arsenic + As → ArSenic */
  function enHTML(el) {
    var pool = el.sym.toLowerCase().split('');
    var name = el.en.toLowerCase();
    if (!pool.every(function (l) { return name.indexOf(l) > -1; })) return el.en;
    var out = '';
    for (var i = 0; i < el.en.length; i++) {
      var ch = el.en[i];
      var k = pool.indexOf(ch.toLowerCase());
      if (k > -1) { pool.splice(k, 1); out += '<b>' + ch.toUpperCase() + '</b>'; }
      else out += ch;
    }
    return out;
  }

  function buildTable() {
    var frag = document.createDocumentFragment();
    ELEMENTS.forEach(function (el) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'cell cat-' + el.cat;
      b.style.gridRow = el.row;
      b.style.gridColumn = el.col;
      b.dataset.z = el.z;
      b.title = el.zh + ' ' + el.en + ' · ' + el.sym + ' · ' + el.z;
      b.setAttribute('aria-label', el.z + ' ' + el.zh + ' ' + el.sym);
      b.innerHTML = '<span class="z">' + el.z + '</span><span class="sym">' + el.sym +
        '</span><span class="en' + (el.en.length > 9 ? ' nm-l' : '') + '">' + enHTML(el) + '</span><span class="zh">' + el.zh + '</span>';
      b.addEventListener('click', function () { select(el.z); });
      cellOf[el.z] = b;
      frag.appendChild(b);
    });
    [{ r: 6, t: '57–71<br>镧系' }, { r: 7, t: '89–103<br>锕系' }].forEach(function (p) {
      var d = document.createElement('div');
      d.className = 'ph';
      d.style.gridRow = p.r; d.style.gridColumn = 3;
      d.innerHTML = p.t;
      frag.appendChild(d);
    });
    grid.appendChild(frag);
  }

  function buildLegend() {
    var box = $('#legend');
    var all = document.createElement('button');
    all.type = 'button'; all.className = 'lg'; all.dataset.cat = '';
    all.setAttribute('aria-pressed', 'true');
    all.innerHTML = '<i style="background:conic-gradient(#d9edfb,#224f8c,#2f8f8a,#f3c63f,#fbeec4,#f6a13c,#ef7c22)"></i>全部 118';
    all.addEventListener('click', function () { setCat(null); });
    box.appendChild(all);

    ['noble', 'nonmetal', 'metalloid', 'main', 'transition', 'lanth', 'actin'].forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'lg'; b.dataset.cat = k;
      b.setAttribute('aria-pressed', 'false');
      b.innerHTML = '<i style="background:' + CAT_COLOR[k] + '"></i>' + CATEGORY[k].name +
        '<span style="color:#9aa3b2">' + ELEMENTS.filter(function (e) { return e.cat === k; }).length + '</span>';
      b.addEventListener('click', function () { setCat(state.cat === k ? null : k); });
      box.appendChild(b);
    });
  }

  function setCat(cat) {
    state.cat = cat;
    document.querySelectorAll('.lg').forEach(function (b) {
      b.setAttribute('aria-pressed', String((b.dataset.cat || null) === cat));
    });
    paintFilter();
  }

  function paintFilter() {
    var q = state.query.trim().toLowerCase();
    var hitCount = 0;
    ELEMENTS.forEach(function (el) {
      var cell = cellOf[el.z];
      var catOK = !state.cat || el.cat === state.cat;
      var qOK = !q || el.zh.indexOf(q) > -1 || el.en.toLowerCase().indexOf(q) > -1 ||
        el.sym.toLowerCase() === q || String(el.z) === q || el.py.indexOf(q) > -1;
      cell.classList.toggle('is-dim', !(catOK && qOK));
      cell.classList.toggle('is-hit', !!q && qOK && catOK);
      cell.classList.toggle('is-sel', el.z === state.z);
      if (qOK && catOK && q) hitCount++;
    });
    $('#qCount').textContent = q ? (hitCount ? hitCount + ' 项' : '无') : '';
  }

  /* ================= 2. 元素介绍 ================= */
  function fmtNum(v) {
    if (v === null || v === undefined) return '<span style="color:#9aa3b2;font-weight:500">未知</span>';
    return String(v);
  }

  function renderInfoBar() {
    var el = current();
    var shells = shellsOf(el.z);
    var A = massNumber(el);
    $('#infoHint').textContent = '点击其他元素可以随时切换';

    var rows = [
      ['原子序数', el.z],
      ['符号', el.sym],
      ['英文名', el.en],
      ['中文', el.zh],
      ['中文读音', el.py],
      ['相对原子质量', (NO_STABLE(el.z) ? '[' + el.mass + ']' : el.mass) +
        '<small>' + (NO_STABLE(el.z) ? '最稳定同位素' : 'g/mol') + '</small>'],
      ['价电子', el.ve + '<small>个</small>'],
      ['常见化合价', el.val],
      ['分类', CATEGORY[el.cat].name],
      ['密度', fmtNum(el.density) + (el.density === null ? '' : '<small>×10³kg/m³</small>')],
      ['熔点', fmtNum(el.mp) + (el.mp === null ? '' : '<small>℃</small>')],
      ['沸点', fmtNum(el.bp) + (el.bp === null ? '' : '<small>℃</small>')],
      ['颜色', el.color],
      ['常温状态', el.state],
      ['通电 / 发光色', el.glow],
      ['中子数', (A - el.z) + '<small>最常见同位素 A=' + A + '</small>'],
      ['电子层排布', shells.map(function (n, i) { return SHELL_NAME[i] + n; }).join(' &nbsp;·&nbsp; ')]
    ];

    $('#infoBody').innerHTML =
      '<div class="info-top">' +
      '<div class="info-badge cat-' + el.cat + '" style="background:' + CAT_COLOR[el.cat] + ';color:' + CAT_INK[el.cat] + '">' +
      '<span class="sym">' + el.sym + '</span><span class="z">' + el.z + '</span></div>' +
      '<div class="info-titles"><div class="zh">' + el.zh + '</div>' +
      '<div class="py">读音 ' + el.py + '</div>' +
      '<div class="en">' + enHTML(el) + ' &nbsp;·&nbsp; ' + el.sym + ' &nbsp;·&nbsp; ' + el.z + '</div></div>' +
      '<span class="info-tag" style="border-color:' + CAT_COLOR[el.cat] + ';color:' + CAT_INK[el.cat] +
      ';background:' + CAT_COLOR[el.cat] + '33">' + CATEGORY[el.cat].name + '</span></div>' +
      '<div class="info-grid">' +
      rows.map(function (r) { return '<dl class="fi"><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></dl>'; }).join('') +
      '<dl class="fi wide"><dt>简介</dt><dd>' + el.desc + '</dd></dl></div>';
  }

  /* ================= 3. 原子模型展示框 ================= */
  var cv = $('#scene'), ctx = cv.getContext('2d');
  var wrap = $('#sceneWrap'), tipEl = $('#tipBubble');
  var W = 0, H = 0, tick = 0, hits = [];
  var mouse = { x: 0, y: 0, inside: false };
  var stage = { view: 'atom', shell: 0, nucleon: 'p', quark: 'u', hypo: 0, hover: null };

  function fitCanvas() {
    var r = wrap.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(240, Math.round(r.width));
    H = Math.max(240, Math.round(r.height));
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function addHit(h) { hits.push(h); }

  function ringLabel(text, x, y, align) {
    ctx.font = '600 10px ' + SANS;
    var tw = ctx.measureText(text).width;
    var left = align === 'right' ? x - tw - 6 : x - 3;
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.fillRect(left, y - 8, tw + 8, 15);
    ctx.fillStyle = 'rgba(108,124,150,.95)';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(text, left + 4, y);
  }

  /* ---- 原子：原子核 + 电子层 ---- */
  function drawAtom(el) {
    var shells = shellsOf(el.z);
    var cx = W / 2, cy = H / 2 + 6;
    var Rmax = Math.min(W, H) / 2 - 38;
    var nucR = 15, n = Math.max(shells.length, 1);
    var nn = massNumber(el) - el.z;

    var glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, nucR * 3.4);
    glow.addColorStop(0, 'rgba(224,83,63,.26)');
    glow.addColorStop(1, 'rgba(224,83,63,0)');
    ctx.beginPath(); ctx.arc(cx, cy, nucR * 3.4, 0, Math.PI * 2); ctx.fillStyle = glow; ctx.fill();

    var g = ctx.createRadialGradient(cx - 5, cy - 6, 2, cx, cy, nucR);
    g.addColorStop(0, '#ffa896'); g.addColorStop(1, '#cf452c');
    ctx.beginPath(); ctx.arc(cx, cy, nucR, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(170,55,35,.5)'; ctx.lineWidth = 1; ctx.stroke();
    if (stage.hover && stage.hover.kind === 'nucleus') {
      ctx.beginPath(); ctx.arc(cx, cy, nucR + 7, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(224,83,63,.55)'; ctx.lineWidth = 2; ctx.stroke();
    }
    addHit({
      kind: 'nucleus', x: cx, y: cy, r: nucR + 11,
      tip: '原子核 · ' + el.z + ' 个质子 + ' + nn + ' 个中子｜点击进入'
    });

    for (var i = 0; i < n; i++) {
      var r = nucR + (i + 1) * (Rmax - nucR) / n;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = stage.hover && stage.hover.kind === 'ring' && stage.hover.shell === i
        ? 'rgba(47,111,237,.95)' : 'rgba(120,152,205,.45)';
      ctx.lineWidth = stage.hover && stage.hover.kind === 'ring' && stage.hover.shell === i ? 2.2 : 1.1;
      ctx.stroke();
      ringLabel(SHELL_NAME[i] + ' ' + shells[i],
        cx + Math.cos(Math.PI * 0.75) * r, cy + Math.sin(Math.PI * 0.75) * r, 'right');
      addHit({ kind: 'ring', shell: i, x: cx, y: cy, rad: r, tip: '电子层 ' + SHELL_NAME[i] + ' · ' + shells[i] + ' 个电子｜点击进入' });

      var c = shells[i] || 0;
      var spin = tick * 0.011 / (1 + i * 0.55) + i * 0.8;
      for (var k = 0; k < c; k++) {
        var a = spin + k * Math.PI * 2 / c;
        var x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        var hot = stage.hover && stage.hover.kind === 'electron' && stage.hover.shell === i;
        ctx.beginPath(); ctx.arc(x, y, hot ? 6 : 4.4, 0, Math.PI * 2);
        ctx.fillStyle = '#2f6fed';
        ctx.shadowColor = 'rgba(47,111,237,.6)'; ctx.shadowBlur = hot ? 16 : 9;
        ctx.fill(); ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1; ctx.stroke();
        addHit({ kind: 'electron', shell: i, x: x, y: y, r: 13, tip: '电子 e⁻ · 电荷 −1｜点击进入电子层' });
      }
    }

    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = '600 11px ' + SANS;
    ctx.fillStyle = 'rgba(108,124,150,.95)';
    ctx.fillText(el.zh + ' ' + el.sym + ' · ' + el.z + ' 质子 · ' + nn + ' 中子 · ' + el.z + ' 电子', cx, H - 14);
  }

  /* ---- 电子层 ---- */
  function drawShell(el) {
    var shells = shellsOf(el.z);
    var idx = Math.min(stage.shell, shells.length - 1);
    var cx = W / 2, cy = H / 2 + 6;
    var Rmax = Math.min(W, H) / 2 - 44;
    var nucR = 12, n = Math.max(shells.length, 1);

    var g = ctx.createRadialGradient(cx - 4, cy - 5, 2, cx, cy, nucR);
    g.addColorStop(0, '#ffa896'); g.addColorStop(1, '#cf452c');
    ctx.beginPath(); ctx.arc(cx, cy, nucR, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    addHit({ kind: 'nucleus', x: cx, y: cy, r: nucR + 10, tip: '原子核｜点击进入' });

    for (var i = 0; i < n; i++) {
      var r = nucR + (i + 1) * (Rmax - nucR) / n;
      var active = i === idx;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = active ? 'rgba(47,111,237,.85)' : 'rgba(150,172,205,.55)';
      ctx.lineWidth = active ? 2 : 1;
      ctx.stroke();
      ringLabel(SHELL_NAME[i] + ' ' + shells[i],
        cx + Math.cos(Math.PI * 0.75) * r, cy + Math.sin(Math.PI * 0.75) * r, 'right');
      if (!active) continue;

      var c = shells[i] || 0;
      var spin = tick * 0.012;
      for (var k = 0; k < c; k++) {
        var a = spin + k * Math.PI * 2 / c;
        var x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        var hot = stage.hover && stage.hover.kind === 'electron';
        ctx.beginPath(); ctx.arc(x, y, hot ? 9 : 7, 0, Math.PI * 2);
        ctx.fillStyle = '#2f6fed';
        ctx.shadowColor = 'rgba(47,111,237,.65)'; ctx.shadowBlur = hot ? 22 : 14;
        ctx.fill(); ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.2; ctx.stroke();
        addHit({ kind: 'electron', shell: i, x: x, y: y, r: 16, tip: '电子 e⁻ · 电荷 −1｜点击看电子本身' });
      }
    }

    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = '600 12px ' + SANS;
    ctx.fillStyle = 'rgba(60,72,90,.9)';
    ctx.fillText(SHELL_NAME[idx] + ' 层 · ' + shells[idx] + ' 个电子', cx, H - 16);
  }

  /* ---- 单个电子 ---- */
  function drawElectron() {
    var cx = W / 2, cy = H / 2 - 6;
    var R = Math.min(W, H) * 0.16;
    var hot = stage.hover && stage.hover.kind === 'electron';

    for (var i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(i * Math.PI / 3 + tick * 0.002);
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 1.7, R * 0.55, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(120,152,205,.32)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
    }

    var g = ctx.createRadialGradient(cx - R * .35, cy - R * .4, R * .15, cx, cy, R);
    g.addColorStop(0, '#a9b6ff'); g.addColorStop(1, '#3b4fc2');
    ctx.beginPath(); ctx.arc(cx, cy, hot ? R * 1.05 : R, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(59,79,194,.5)'; ctx.shadowBlur = 26; ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 30px ' + SANS;
    ctx.fillText('e⁻', cx, cy + 1);
    addHit({ kind: 'electron', x: cx, y: cy, r: R + 8, tip: '电子 e⁻ · 电荷 −1 · 自旋 1/2 · 基本粒子' });

    ctx.font = '600 11px ' + SANS; ctx.fillStyle = 'rgba(108,124,150,.95)';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('电子已经是最小的了——目前没有发现它还有内部结构', cx, H - 16);
  }

  /* ---- 原子核 ---- */
  function drawNucleus(el) {
    var p = el.z, nn = Math.max(0, massNumber(el) - el.z), total = p + nn;
    var cx = W / 2, cy = H / 2;
    var Rmax = Math.min(W, H) / 2 - 56;
    var rad = Math.max(4.5, Math.min(20, (Rmax - 10) / (Math.sqrt(Math.max(total, 1)) + 0.6)));
    var ga = Math.PI * (3 - Math.sqrt(5));
    var pi = 0, ni = 0;

    for (var i = 0; i < total; i++) {
      var isP = pi < p && (ni >= nn || pi / p <= ni / nn);
      var rr = rad * Math.sqrt(i + 0.6) * 1.02;
      var a = i * ga;
      var x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      var hv = stage.hover;
      var hot = hv && ((hv.kind === 'proton' && isP && hv.i === (isP ? pi : ni)) ||
        (hv.kind === 'neutron' && !isP && hv.i === ni));

      var grad = ctx.createRadialGradient(x - rad * .35, y - rad * .4, rad * .15, x, y, rad);
      if (isP) { grad.addColorStop(0, '#ff9b88'); grad.addColorStop(1, '#cc4430'); }
      else { grad.addColorStop(0, '#9dbcf5'); grad.addColorStop(1, '#3a5fa8'); }
      ctx.beginPath(); ctx.arc(x, y, hot ? rad * 1.16 : rad, 0, Math.PI * 2);
      ctx.fillStyle = grad; ctx.fill();
      ctx.strokeStyle = hot ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.45)';
      ctx.lineWidth = hot ? 1.8 : 0.8; ctx.stroke();
      if (hot) {
        ctx.beginPath(); ctx.arc(x, y, rad * 1.9, 0, Math.PI * 2);
        ctx.fillStyle = isP ? 'rgba(224,83,63,.14)' : 'rgba(74,114,196,.14)'; ctx.fill();
      }

      addHit({
        kind: isP ? 'proton' : 'neutron', i: isP ? pi : ni, x: x, y: y, r: rad + 4,
        tip: isP ? '质子 p · 电荷 +1｜点击进入' : '中子 n · 电荷 0｜点击进入'
      });
      if (isP) pi++; else ni++;
    }

    var lx = 16, ly = 22;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(lx - 8, ly - 15, 148, 48, 9); else ctx.rect(lx - 8, ly - 15, 148, 48);
    ctx.fillStyle = 'rgba(255,255,255,.84)'; ctx.fill();
    ctx.font = '600 12px ' + SANS; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    [['#cf4a34', '质子 ' + p], ['#41639f', '中子 ' + nn]].forEach(function (row, i) {
      var y = ly + i * 19;
      ctx.beginPath(); ctx.arc(lx + 4, y, 5.5, 0, Math.PI * 2); ctx.fillStyle = row[0]; ctx.fill();
      ctx.fillStyle = '#4a5666'; ctx.fillText(row[1], lx + 17, y + 1);
    });
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = '500 11px ' + SANS; ctx.fillStyle = 'rgba(108,124,150,.95)';
    ctx.fillText('原子核直径约 ' + (2.4 * Math.pow(total, 1 / 3)).toFixed(1) + ' fm（1 fm = 10⁻¹⁵ m）', cx, H - 20);
  }

  /* ---- 核子：质子 / 中子，内部都是三个夸克 ---- */
  function drawNucleon() {
    var isP = stage.nucleon === 'p';
    var qs = isP ? ['u', 'u', 'd'] : ['u', 'd', 'd'];
    var cx = W / 2, cy = H / 2 - 4;
    var R = Math.min(W, H) * 0.31;

    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.setLineDash([7, 7]);
    ctx.strokeStyle = isP ? 'rgba(224,83,63,.4)' : 'rgba(74,114,196,.4)';
    ctx.lineWidth = 1.6; ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = isP ? 'rgba(224,83,63,.05)' : 'rgba(74,114,196,.05)'; ctx.fill();

    var br = Math.max(30, Math.min(46, R * 0.46));
    qs.forEach(function (key, i) {
      var a = -Math.PI / 2 + i * Math.PI * 2 / 3;
      var x = cx + Math.cos(a) * R * 0.6, y = cy + Math.sin(a) * R * 0.6;
      var hv = stage.hover;
      var hot = hv && hv.kind === 'quark' && hv.i === i;
      var g = ctx.createRadialGradient(x - br * .35, y - br * .4, br * .15, x, y, br);
      if (key === 'u') { g.addColorStop(0, '#ff9d8c'); g.addColorStop(1, '#c0392b'); }
      else { g.addColorStop(0, '#9dbcf5'); g.addColorStop(1, '#2f539b'); }
      ctx.beginPath(); ctx.arc(x, y, hot ? br * 1.06 : br, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.shadowColor = 'rgba(20,32,54,.18)'; ctx.shadowBlur = 12; ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '800 ' + Math.round(br * 0.62) + 'px ' + SANS;
      ctx.fillText(key, x, y - br * 0.08);
      ctx.font = '600 10px ' + SANS;
      ctx.fillText(key === 'u' ? '上夸克 +2/3' : '下夸克 −1/3', x, y + br * 0.46);
      addHit({
        kind: 'quark', i: i, key: key, x: x, y: y, r: br + 4,
        tip: (key === 'u' ? '上夸克 u · 电荷 +2/3' : '下夸克 d · 电荷 −1/3') + '｜点击看它由什么构成'
      });
    });

    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = '700 13px ' + SANS; ctx.fillStyle = 'rgba(60,72,90,.92)';
    ctx.fillText((isP ? '质子 p' : '中子 n') + ' · 由 3 个夸克组成 · 总电荷 ' + (isP ? '+1' : '0'), cx, H - 16);
  }

  /* ---- 夸克：几种关于“夸克由什么构成”的假说 ---- */
  var HYPO = [
    { name: '点粒子', full: '点粒子（标准模型主流观点）', text: '夸克没有内部结构，是一个零维的点。对撞机把探针能量推到 TeV 级也没有看到内部，只给出“尺度小于 10⁻¹⁸ 米”的实验上限。这是目前唯一被实验支持的说法。' },
    { name: '前子', full: '前子模型 Preon', text: '夸克由更基本的“前子”组成，只要两三种前子就能拼出 6 种夸克和 6 种轻子，还能顺带解释“为什么刚好有三代”。模型很漂亮，但至今没有任何实验证据。' },
    { name: '弦', full: '弦理论', text: '基本对象不是点，而是一维的“弦”。夸克只是弦的一种振动模式——就像同一根琴弦能弹出不同的音。需要额外的空间维度，尚未被实验验证。' },
    { name: '复合', full: '复合希格斯 / Technicolor', text: '把夸克（乃至希格斯粒子）看成某种新强相互作用的束缚态，用来替代希格斯机制。LHC 没有找到支持证据，多数版本已被实验排除。' }
  ];

  function drawQuark() {
    var q = QUARKS.filter(function (x) { return x.key === stage.quark; })[0] || QUARKS[0];
    var cx = W / 2, cy = H / 2 - 6;
    var R = Math.min(W, H) * 0.14;
    var isUp = q.key === 'u';

    var g = ctx.createRadialGradient(cx - R * .35, cy - R * .4, R * .1, cx, cy, R);
    if (isUp) { g.addColorStop(0, '#ff9d8c'); g.addColorStop(1, '#b23a29'); }
    else { g.addColorStop(0, '#9dbcf5'); g.addColorStop(1, '#2f539b'); }
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 ' + Math.round(R * 0.9) + 'px ' + SANS;
    ctx.fillText(q.sym, cx, cy + 1);

    var ring = Math.min(W, H) * 0.36;
    HYPO.forEach(function (h, i) {
      var a = -Math.PI / 2 + i * Math.PI * 2 / HYPO.length;
      var x = cx + Math.cos(a) * ring, y = cy + Math.sin(a) * ring * 0.86;
      var active = i === stage.hypo;
      var hv = stage.hover;
      var hot = hv && hv.kind === 'hypo' && hv.i === i;
      ctx.beginPath();
      ctx.setLineDash([2, 5]);
      ctx.moveTo(cx + Math.cos(a) * (R + 8), cy + Math.sin(a) * (R + 8) * 0.86);
      ctx.lineTo(x, y);
      ctx.strokeStyle = 'rgba(150,165,190,.45)'; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);

      ctx.beginPath(); ctx.arc(x, y, hot ? 11 : 9, 0, Math.PI * 2);
      ctx.fillStyle = active ? '#2f6fed' : 'rgba(255,255,255,.95)';
      ctx.fill();
      ctx.strokeStyle = active ? '#2f6fed' : 'rgba(160,175,200,.9)'; ctx.lineWidth = 1.4; ctx.stroke();
      if (active) { ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); }

      ctx.font = '600 11px ' + SANS;
      ctx.fillStyle = active ? '#2f6fed' : 'rgba(108,124,150,.95)';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(h.name, x, y + (y < cy ? -20 : 20));

      addHit({ kind: 'hypo', i: i, x: x, y: y, r: 22, tip: h.full + '｜点击看这个假说' });
    });

    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = '500 11px ' + SANS; ctx.fillStyle = 'rgba(108,124,150,.95)';
    ctx.fillText('四种“夸克由什么构成”的假说，只有第一种被实验支持', cx, H - 16);
  }

  function draw() {
    hits = [];
    ctx.clearRect(0, 0, W, H);
    var el = current();
    if (stage.view === 'atom') drawAtom(el);
    else if (stage.view === 'shell') drawShell(el);
    else if (stage.view === 'electron') drawElectron();
    else if (stage.view === 'nucleus') drawNucleus(el);
    else if (stage.view === 'nucleon') drawNucleon();
    else if (stage.view === 'quark') drawQuark();
  }

  function loop() {
    tick += 1;
    if (W > 0) draw();
    requestAnimationFrame(loop);
  }

  /* ---- 命中检测：圆优先，环最后 ---- */
  function pick(mx, my) {
    var best = null, bd = 1e9, i, h, d;
    for (i = 0; i < hits.length; i++) {
      h = hits[i];
      if (h.kind === 'ring') continue;
      d = Math.hypot(mx - h.x, my - h.y);
      if (d <= h.r && d < bd) { bd = d; best = h; }
    }
    if (best) return best;
    for (i = 0; i < hits.length; i++) {
      h = hits[i];
      if (h.kind !== 'ring') continue;
      d = Math.abs(Math.hypot(mx - h.x, my - h.y) - h.rad);
      if (d <= 9 && d < bd) { bd = d; best = h; }
    }
    return best;
  }

  function pointToCanvas(e) {
    var r = cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  cv.addEventListener('mousemove', function (e) {
    var p = pointToCanvas(e);
    mouse.x = p.x; mouse.y = p.y; mouse.inside = true;
    var h = pick(p.x, p.y);
    stage.hover = h;
    cv.style.cursor = h ? 'pointer' : 'default';
    if (h) {
      tipEl.hidden = false;
      tipEl.textContent = h.tip;
      var tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
      tipEl.style.left = Math.min(Math.max(6, p.x + 16), Math.max(6, W - tw - 6)) + 'px';
      tipEl.style.top = Math.min(Math.max(6, p.y + 16), Math.max(6, H - th - 6)) + 'px';
    } else {
      tipEl.hidden = true;
    }
  });

  cv.addEventListener('mouseleave', function () {
    mouse.inside = false;
    stage.hover = null;
    tipEl.hidden = true;
    cv.style.cursor = 'default';
  });

  cv.addEventListener('click', function (e) {
    var p = pointToCanvas(e);
    var h = pick(p.x, p.y);
    if (!h) return;
    if (h.kind === 'nucleus') setView('nucleus');
    else if (h.kind === 'ring') { stage.shell = h.shell; setView('shell'); }
    else if (h.kind === 'electron') { stage.shell = h.shell || 0; setView('electron'); }
    else if (h.kind === 'proton') { stage.nucleon = 'p'; setView('nucleon'); }
    else if (h.kind === 'neutron') { stage.nucleon = 'n'; setView('nucleon'); }
    else if (h.kind === 'quark') { stage.quark = h.key; setView('quark'); }
    else if (h.kind === 'hypo') { stage.hypo = h.i; renderStage(); }
    tipEl.hidden = true;
    stage.hover = null;
  });

  /* ---- 面包屑 ---- */
  function crumbChain() {
    var el = current();
    var base = ['atom', '原子 ' + el.sym];
    if (stage.view === 'atom') return [base];
    if (stage.view === 'shell') return [base, ['shell', '电子层']];
    if (stage.view === 'electron') return [base, ['shell', '电子层'], ['electron', '电子']];
    if (stage.view === 'nucleus') return [base, ['nucleus', '原子核']];
    if (stage.view === 'nucleon') return [base, ['nucleus', '原子核'], ['nucleon', stage.nucleon === 'p' ? '质子' : '中子']];
    return [base, ['nucleus', '原子核'], ['nucleon', stage.nucleon === 'p' ? '质子' : '中子'], ['quark', '夸克']];
  }

  function renderCrumbs() {
    var box = $('#crumbs');
    box.innerHTML = '';
    var chain = crumbChain();
    chain.forEach(function (c, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = c[1];
      b.setAttribute('aria-current', String(c[0] === stage.view));
      b.disabled = c[0] === stage.view;
      b.addEventListener('click', function () { setView(c[0]); });
      box.appendChild(b);
      if (i < chain.length - 1) {
        var s = document.createElement('span');
        s.textContent = '›'; s.style.color = '#b6c0cf';
        box.appendChild(s);
      }
    });
  }

  /* ---- 右侧说明面板 ---- */
  function kv(k, v) { return '<div class="kv"><span>' + k + '</span><b>' + v + '</b></div>'; }

  function stageInfoHTML() {
    var el = current();
    var shells = shellsOf(el.z);
    var A = massNumber(el), nn = Math.max(0, A - el.z);

    if (stage.view === 'atom') {
      return '<h4>' + el.zh + ' ' + el.sym + '<em>原子</em></h4>' +
        kv('质子数', el.z) + kv('中子数', nn) + kv('电子数', el.z) +
        kv('电子层', shells.map(function (n, i) { return SHELL_NAME[i] + n; }).join(' / ')) +
        '<p style="margin-top:10px">电子并不是真的沿圆圈“转圈”，它们是一团团<strong>电子云</strong>。画成固定轨道，只是为了让你看清它。</p>' +
        '<p class="note">把鼠标停在原子核或者任意一个电子上，会告诉你是谁；点一下就能进到下一层。</p>';
    }
    if (stage.view === 'shell') {
      var idx = Math.min(stage.shell, shells.length - 1);
      var caps = [2, 8, 18, 32, 32, 18, 8];
      return '<h4>电子层<em>' + el.sym + '</em></h4>' +
        '<p>电子按能量高低分层居住，从内到外叫 K、L、M、N、O、P、Q 层，最多容纳 2、8、18、32、32、18、8 个电子。</p>' +
        '<div class="shell-list" style="margin-top:10px">' + shells.map(function (c, i) {
          var pct = Math.min(100, c / caps[i] * 100);
          return '<div class="shell-row' + (i === idx ? ' is-on' : '') + '" data-act="shell" data-i="' + i + '">' +
            '<span class="nm">' + SHELL_NAME[i] + '</span>' +
            '<span class="bar"><i style="width:' + pct + '%"></i></span>' +
            '<span class="num">' + c + ' e⁻ / 最多 ' + caps[i] + '</span></div>';
        }).join('') + '</div>' +
        '<p class="note">点上面任意一层，或者点画布里的电子，就能看电子本身。</p>';
    }
    if (stage.view === 'electron') {
      var si = Math.min(stage.shell, shells.length - 1);
      return '<h4>电子 e⁻<em>轻子</em></h4>' +
        kv('电荷', '−1') + kv('自旋', '1/2') + kv('质量', '0.511 MeV/c²') +
        kv('约为质子的', '1/1836') + kv('所在层', SHELL_NAME[si] + ' 层') +
        kv('这一层的电子数', shells[si] + ' 个') +
        '<p style="margin-top:10px">电子是<strong>基本粒子</strong>——没有发现它还有内部结构，不能再往里拆。它不参与强相互作用，所以不会被吸进原子核，只能绕着它转。</p>' +
        kv('参与的力', '电磁力 · 弱力') + kv('类别', '费米子（轻子，第一代）') +
        '<p class="note">同层电子互相排斥，又被原子核吸引，最后形成稳定的电子云。化学键就是这些外层电子的“社交活动”。</p>';
    }
    if (stage.view === 'nucleus') {
      return '<h4>原子核<em>' + el.sym + '</em></h4>' +
        kv('质子', el.z + ' 个') + kv('中子', nn + ' 个') + kv('核子总数', A) +
        kv('核半径', '约 ' + (1.2 * Math.pow(A, 1 / 3)).toFixed(1) + ' fm') +
        '<p style="margin-top:10px">原子核只占原子体积的万亿分之一，却装着几乎全部质量。质子都带正电、彼此猛烈排斥，是中子带来的<strong>强相互作用</strong>把它们按住不放。</p>' +
        '<p class="note">红球是质子，蓝球是中子。把鼠标移上去看提示，点一下就看它里面的夸克——两者其实一样，都只是三个夸克的组合。</p>';
    }
    if (stage.view === 'nucleon') {
      var isP = stage.nucleon === 'p';
      return '<h4>' + (isP ? '质子 p' : '中子 n') + '<em>重子</em></h4>' +
        '<div class="seg" role="group" aria-label="切换核子">' +
        '<button type="button" data-act="nucleon" data-v="p" class="' + (isP ? 'on' : '') + '">质子 p</button>' +
        '<button type="button" data-act="nucleon" data-v="n" class="' + (!isP ? 'on' : '') + '">中子 n</button>' +
        '</div>' +
        kv('组成', isP ? 'u + u + d' : 'u + d + d') +
        kv('电荷', isP ? '+1' : '0') + kv('自旋', '1/2') +
        kv('质量', isP ? '938.27 MeV/c²' : '939.57 MeV/c²') +
        '<p style="margin-top:10px">' + (isP
          ? '两个上夸克（+2/3）加一个下夸克（−1/3），电荷正好 +1。'
          : '一个上夸克加两个下夸克，电荷 2/3 − 1/3 − 1/3 = 0。中子比质子重一点点，所以自由中子约 15 分钟后会衰变成质子、电子和反中微子。') + '</p>' +
        '<p class="note">点任意一个夸克球，看“夸克由什么构成”的几种假说。</p>';
    }

    var q = QUARKS.filter(function (x) { return x.key === stage.quark; })[0] || QUARKS[0];
    return '<h4>' + q.name + ' ' + q.sym + '<em>夸克</em></h4>' +
      kv('电荷', q.chargeText) + kv('自旋', q.spin) + kv('质量', q.mass) +
      kv('色荷', q.color) + kv('代', '第 ' + q.gen + ' 代') + kv('参与的力', q.force) +
      '<p class="note">夸克永远不能单独存在（<strong>色禁闭</strong>）：你越想把它们拉开，胶子场里新生成的夸克—反夸克对就越多。</p>' +
      '<p class="sub-title" style="margin-top:14px">夸克由什么构成？四种假说</p>' +
      '<div class="hypo-list">' + HYPO.map(function (h, i) {
        return '<button type="button" class="hypo' + (i === stage.hypo ? ' is-on' : '') +
          '" data-act="hypo" data-i="' + i + '"><b>' + h.full + '</b><span>' + h.text + '</span></button>';
      }).join('') + '</div>' +
      '<p class="note">另外：质子质量的 99% 并不来自夸克本身（三个夸克加起来只有约 9 MeV），而是来自胶子场的能量——E = mc²。</p>';
  }

  function renderStage() {
    renderCrumbs();
    $('#stageInfo').innerHTML = stageInfoHTML();
    $('#stageTip').innerHTML = {
      atom: '把鼠标停在 <b>原子核</b> 或任意 <b>电子</b> 上，会告诉你是谁；点一下就能进去。',
      shell: '点 <b>电子</b> 看电子本身；点右侧列表可以换一层。',
      electron: '电子已经到底了：它是基本粒子，没有更小的结构。',
      nucleus: '把鼠标移到 <b>质子</b>（红）或 <b>中子</b>（蓝）上，点一下看它里面的夸克。',
      nucleon: '点任意一个 <b>夸克</b>，看科学家猜它由什么组成。',
      quark: '重点：只有“点粒子”这一种说法有实验支持，其余都还是假说。'
    }[stage.view];
  }

  function setView(v) {
    stage.view = v;
    if (v === 'shell' || v === 'electron') {
      stage.shell = Math.min(stage.shell, shellsOf(state.z).length - 1);
    }
    renderStage();
  }

  /* 右侧面板里的按钮（换层、切换核子、看假说） */
  $('#stageInfo').addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    if (t.dataset.act === 'shell') { stage.shell = Number(t.dataset.i); setView('electron'); }
    else if (t.dataset.act === 'nucleon') { stage.nucleon = t.dataset.v; renderStage(); }
    else if (t.dataset.act === 'hypo') { stage.hypo = Number(t.dataset.i); renderStage(); }
  });

  window.addEventListener('resize', fitCanvas);

  /* ================= 4. 基本粒子表 ================= */
  var UP_C = ['--q1', '--q2', '--q3'];
  var DOWN_C = ['--d1', '--d2', '--d3'];
  var LEP_C = ['--l1', '--l2', '--l3'];

  function buildParticles() {
    var store = {};

    function item(id, cfg, opt) {
      opt = opt || {};
      store[id] = cfg;
      if (opt.drag) {
        cfg.kids = (cfg.kids || []).concat([{
          n: '＋ 放到装配台', cls: 'go',
          cb: function () {
            if (window.Circ) window.Circ.close();
            if (window.Lab) window.Lab.add(opt.drag);
          }
        }]);
      }
      return '<button type="button" class="cir' + (opt.small ? ' cir-sm' : '') + '" data-pid="' + id + '"' +
        (opt.drag ? ' draggable="true" data-drag="' + opt.drag + '"' : '') + '>' +
        '<span class="ball' + (cfg.lt ? ' lt' : '') + (cfg.hollow ? ' hollow' : '') + '" style="--c:var(' + cfg.c + ')">' + cfg.sym + '</span>' +
        '<span class="lab">' + cfg.short + (cfg.tag ? '<i>' + cfg.tag + '</i>' : '') + '</span>' +
        '</button>';
    }

    $('#quarkGrid').innerHTML = QUARKS.map(function (q) {
      var up = q.charge > 0;
      var c = up ? UP_C[q.gen - 1] : DOWN_C[q.gen - 1];
      return item('q-' + q.key, {
        id: 'q-' + q.key, c: c, sym: q.sym, short: q.name, lt: q.gen === 1, tag: '第 ' + q.gen + ' 代',
        name: q.name, sub: q.sym + ' · ' + q.en + ' · 第 ' + q.gen + ' 代',
        rows: [['电荷', q.chargeText], ['自旋', q.spin], ['质量', q.mass], ['色荷', q.color],
               ['代', '第 ' + q.gen + ' 代'], ['参与的力', q.force]],
        txt: q.desc + ' <b>' + q.massNote + '</b>'
      }, { drag: q.key });
    }).join('');

    $('#leptonGrid').innerHTML = LEPTONS.map(function (q) {
      var nu = q.charge === 0;
      var lk = nu
        ? ['ve', 'vm', 'vt'][q.gen - 1]
        : ['e', 'mu', 'tau'][q.gen - 1];
      return item('l-' + q.gen + (nu ? 'n' : 'c'), {
        id: 'l-' + q.gen + (nu ? 'n' : 'c'),
        c: LEP_C[nu ? 1 : q.gen - 1], hollow: nu, sym: q.sym, short: q.name, lt: !nu && q.gen === 1,
        name: q.name, sub: q.sym + ' · ' + q.en + ' · 第 ' + q.gen + ' 代',
        rows: [['电荷', q.chargeText], ['自旋', q.spin], ['质量', q.mass],
               ['代', '第 ' + q.gen + ' 代'], ['参与的力', q.force]],
        txt: q.desc
      }, { drag: lk });
    }).join('');

    var BK = ['gm', 'g', 'w', 'z', 'h'];
    $('#bosonGrid').innerHTML = BOSONS.map(function (b, i) {
      var c = i === 0 ? '--b1' : (i < 3 ? '--b2' : '--b3');
      return item('b-' + i, {
        id: 'b-' + i, c: c, sym: b.sym, short: b.name, lt: i === 0,
        name: b.name, sub: b.sym + ' · ' + b.en + ' · 自旋 ' + b.spin,
        rows: [['自旋', b.spin], ['电荷', b.charge], ['质量', b.mass], ['传递', b.force]],
        txt: b.desc
      }, { drag: BK[i] });
    }).join('');

    $('#compositeGrid').innerHTML = COMPOSITES.map(function (c, i) {
      return item('c-' + i, {
        id: 'c-' + i, c: i === 0 ? '--c1' : '--c2', sym: c.sym, short: c.name, lt: i === 0,
        name: c.name, sub: c.sym + ' · 夸克组成 ' + c.quarks,
        rows: [['夸克组成', c.quarks], ['电荷', c.charge], ['自旋', c.spin], ['质量', c.mass]],
        txt: c.note
      }, { drag: i === 0 ? 'p' : 'n' });
    }).join('');

    Array.prototype.forEach.call(document.querySelectorAll('#particlesPanel .cir'), function (b) {
      b.addEventListener('click', function () {
        if (window.Circ) window.Circ.open(store[b.dataset.pid], b);
      });
    });

    $('#forceTable').innerHTML =
      '<thead><tr><th>相互作用</th><th>传递粒子</th><th>相对强度</th><th>作用范围</th><th>作用于</th><th>它在你身边做什么</th></tr></thead>' +
      '<tbody>' + FORCES.map(function (f) {
        return '<tr><th>' + f.name + '</th><td>' + f.mediator + '</td>' +
          '<td class="strength">' + f.strength + '</td><td>' + f.range + '</td>' +
          '<td>' + f.acts + '</td><td class="note">' + f.note + '</td></tr>';
      }).join('') + '</tbody>';

    document.querySelectorAll('#particlesPanel [data-drag]').forEach(function (c) {
      c.addEventListener('dragstart', function (e) {
        e.dataTransfer.setData('text/plain', c.dataset.drag);
        e.dataTransfer.effectAllowed = 'copy';
      });
    });
  }

  /* ================= 选中元素 ================= */
  function select(z, keepHash) {
    state.z = z;
    stage.view = 'atom';
    stage.shell = shellsOf(z).length - 1;
    stage.nucleon = 'p';
    stage.quark = 'u';
    stage.hypo = 0;
    stage.hover = null;
    renderInfoBar();
    renderStage();
    paintFilter();
    if (!keepHash) {
      try { history.replaceState(null, '', '#' + ELEMENTS[z - 1].sym); } catch (err) { }
    }
  }

  /* 深链接：#Fe 选中铁；#Ca/nucleus 打开原子核；#Au/nucleon/p 打开质子 */
  function applyHash() {
    var h = decodeURIComponent((location.hash || '').replace(/^#/, '')).trim();
    if (!h) return false;
    var parts = h.split('/');
    var key = parts[0];
    var el = ELEMENTS.filter(function (e) {
      return e.sym.toLowerCase() === key.toLowerCase() || e.zh === key || String(e.z) === key;
    })[0];
    if (!el) return false;
    select(el.z, true);
    var v = parts[1];
    if (v === 'nucleus' || v === 'shell' || v === 'electron') setView(v);
    else if (v === 'nucleon') { stage.nucleon = parts[2] === 'n' ? 'n' : 'p'; setView('nucleon'); }
    else if (v === 'quark') {
      stage.nucleon = parts[2] === 'n' ? 'n' : 'p';
      stage.quark = parts[3] === 'd' ? 'd' : 'u';
      setView('quark');
    }
    return true;
  }

  /* ================= 启动 ================= */
  buildTable();
  buildLegend();
  buildParticles();
  fitCanvas();
  if (!applyHash()) select(1);
  window.addEventListener('hashchange', applyHash);
  requestAnimationFrame(loop);
  window.addEventListener('load', fitCanvas);
})();