/* Chistory · 世纪图志
   一张 0.5° 的像素世界地图 + 43 个世纪刻度。
   底图数据在 js/data.js（由 scripts/build_map.py 生成），纪事在 js/chronicle.js。 */
(function () {
  'use strict';

  // ── 数据
  var G = window.CGrid;
  var COLS = G.cols, ROWS = G.rows, CELL = G.cell, LON0 = G.lon0, LAT0 = G.lat0;
  var REGIONS = window.CRegions || [];
  var EVENTS = (window.CEvents || []).map(function (e) {
    return { c: e[0], r: e[1], t: e[2] };
  });

  var ids = (function () {
    var s = atob(window.CData || '');
    var a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  })();

  var byId = {};
  var lookup = {};
  REGIONS.forEach(function (r) {
    byId[r.id] = r;
    lookup[r.key] = r;
    lookup[r.name] = r;
  });

  var GROUPS = [
    { k: 'EU', label: '欧罗巴', color: '#6d90a8', hsl: [203, 27, 52] },
    { k: 'ME', label: '天方', color: '#7d9e63', hsl: [104, 25, 45] },
    { k: 'SA', label: '印度', color: '#8b6fa8', hsl: [268, 26, 48] },
    { k: 'SE', label: '东南亚', color: '#b05f88', hsl: [330, 33, 47] },
    { k: 'AM', label: '美洲', color: '#b8994f', hsl: [46, 38, 52] },
    { k: 'AF', label: '非洲', color: '#8e8e86', hsl: [70, 10, 46] },
    { k: 'EA', label: '东亚', color: '#b0563f', hsl: [14, 42, 46] }
  ];
  var groupByKey = {};
  GROUPS.forEach(function (g) { groupByKey[g.k] = g; });

  // 美洲分两片色相：环太平洋一侧偏橙黄，大西洋一侧偏橄榄黄绿
  var AM_WEST = { '北美西部': 1, '墨西哥': 1, '尤卡坦': 1, '大哥伦比亚': 1, '印加': 1, '阿根廷': 1 };
  var AM_EAST = { '巴西': 1, '圭亚那': 1, '加勒比': 1, '北美东部': 1, '地盾': 1 };
  var TINTS = {
    AM_WEST: { hsl: [40, 42, 53] },
    AM_EAST: { hsl: [66, 28, 43] }
  };
  function tintOf(r) {
    if (r.group !== 'AM') return null;
    if (AM_WEST[r.key]) return TINTS.AM_WEST;
    if (AM_EAST[r.key]) return TINTS.AM_EAST;
    return null;
  }

  // ── 世纪：前 21 → 前 1，纪元之交（公元元年），1 → 21，共 43 个刻度
  var CENTURIES = [];
  for (var c = -21; c <= 21; c++) CENTURIES.push(c);

  var ERAS = [
    { from: -21, to: -13, name: '青铜文明' },
    { from: -12, to: -6, name: '铁器与轴心' },
    { from: -5, to: -1, name: '古典' },
    { from: 0, to: 0, name: '纪元之交' },
    { from: 1, to: 5, name: '古典晚期' },
    { from: 6, to: 10, name: '中古早期' },
    { from: 11, to: 15, name: '中古盛期' },
    { from: 16, to: 18, name: '近世' },
    { from: 19, to: 21, name: '近代以降' }
  ];
  var WASH = ['#ffcf8a', '#ffbd82', '#f4e3c2', '#e6dcc2', '#cdd9ea', '#becde6', '#b0c4de', '#a3bedb', '#94b3d2'];

  function eraOf(c) {
    for (var i = 0; i < ERAS.length; i++) if (c >= ERAS[i].from && c <= ERAS[i].to) return ERAS[i];
    return ERAS[0];
  }
  function centLabel(c) { return c < 0 ? '前' + (-c) : c === 0 ? '元' : String(c); }
  function centName(c) { return c < 0 ? '公元前 ' + (-c) + ' 世纪' : c === 0 ? '公元元年' : c + ' 世纪'; }
  function centRange(c) {
    if (c < 0) {
      var end = -c * 100, start = end - 99;
      return '前 ' + end + ' — 前 ' + start;
    }
    if (c === 0) return '公元 1 年 · 前 1 世纪与 1 世纪之交';
    return (c - 1) * 100 + 1 + ' — ' + c * 100;
  }

  // ── 颜色
  function hsl2rgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360; s /= 100; l /= 100;
    if (s === 0) { var v = Math.round(l * 255); return [v, v, v]; }
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    var p = 2 * l - q;
    function hue(t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    return [Math.round(hue(h + 1 / 3) * 255), Math.round(hue(h) * 255), Math.round(hue(h - 1 / 3) * 255)];
  }

  var COLORS = {};
  var ord = {};
  REGIONS.forEach(function (r) {
    var g = groupByKey[r.group] || GROUPS[0];
    var t = tintOf(r);
    var pal = t ? t.hsl : g.hsl;
    ord[r.group] = (ord[r.group] || 0) + 1;
    var o = ord[r.group];
    // 同组内用黄金角散开，相邻 id 也不会撞色，但整体仍归在这一洲的色系里
    var dh = (((o * 137.5) % 360) / 360 - 0.5) * 26;
    var ds = (((o * 97) % 100) / 100 - 0.5) * 16;
    var dl = (((o * 61) % 100) / 100 - 0.5) * 17;
    COLORS[r.id] = hsl2rgb(
      pal[0] + dh,
      Math.max(12, pal[1] + ds),
      Math.max(30, Math.min(64, pal[2] + dl))
    );
  });

  // ── 画布
  var frame = document.querySelector('.map-frame');
  var canvas = document.getElementById('map');
  var ctx = canvas.getContext('2d');
  var tip = document.getElementById('tip');
  var wash = document.getElementById('eraWash');
  var scaleRead = document.getElementById('scaleRead');

  var base = document.createElement('canvas');
  base.width = COLS; base.height = ROWS;
  var baseCtx = base.getContext('2d');

  var borderPath = null;

  var view = { z: 1, ox: 0, oy: 0, s: 1, w: 0, h: 0, dpr: 1 };
  var state = { c: -21, id: 0, hover: 0 };

  function cellAt(lon, lat) {
    var x = Math.floor((lon - LON0) / CELL);
    var y = Math.floor((LAT0 - lat) / CELL);
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return 0;
    return ids[y * COLS + x];
  }

  // ── 底图：颜色 + 海岸线浮雕
  function paintBase() {
    var img = baseCtx.createImageData(COLS, ROWS);
    var d = img.data;
    for (var y = 0; y < ROWS; y++) {
      for (var x = 0; x < COLS; x++) {
        var i = y * COLS + x;
        var id = ids[i];
        var p = i * 4;
        if (!id) {
          // 海：极轻的颗粒，避免大片死黑
          var n = ((x * 7 + y * 13) % 11 === 0) ? 2 : 0;
          d[p] = 7 + n; d[p + 1] = 13 + n; d[p + 2] = 19 + n; d[p + 3] = 255;
          continue;
        }
        var col = COLORS[id] || [120, 120, 120];
        var r = col[0], g = col[1], b = col[2];
        // 上缘受光、下缘背光，像一块块压出来的浮雕
        if (y > 0 && ids[i - COLS] === 0) { r += 13; g += 12; b += 10; }
        if (y < ROWS - 1 && ids[i + COLS] === 0) { r -= 15; g -= 14; b -= 12; }
        if (x > 0 && ids[i - 1] === 0) { r += 6; g += 6; b += 5; }
        if (x < COLS - 1 && ids[i + 1] === 0) { r -= 7; g -= 7; b -= 6; }
        var dither = ((x * 31 + y * 17) % 5) - 2;
        d[p] = clamp(r + dither); d[p + 1] = clamp(g + dither); d[p + 2] = clamp(b + dither); d[p + 3] = 255;
      }
    }
    baseCtx.putImageData(img, 0, 0);
  }

  function clamp(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

  // ── 区界：所有界线建成一条 Path2D，按缩放换算成 1 物理像素描边
  function buildBorders() {
    var p = new Path2D();
    for (var y = 0; y < ROWS; y++) {
      for (var x = 0; x < COLS; x++) {
        var id = ids[y * COLS + x];
        if (!id) continue;
        var right = x + 1 < COLS ? ids[y * COLS + x + 1] : 0;
        var down = y + 1 < ROWS ? ids[(y + 1) * COLS + x] : 0;
        if (right !== id && right !== 0) {
          p.moveTo(x + 1, y); p.lineTo(x + 1, y + 1);
        }
        if (down !== id && down !== 0) {
          p.moveTo(x, y + 1); p.lineTo(x + 1, y + 1);
        }
      }
    }
    borderPath = p;
  }

  // ── 区域遮罩：一块铜色色块 + 一圈边界路径（都按需生成并缓存）
  var maskCache = {};
  function maskFor(id) {
    if (maskCache[id]) return maskCache[id];
    var c = document.createElement('canvas');
    c.width = COLS; c.height = ROWS;
    var g = c.getContext('2d');
    var im = g.createImageData(COLS, ROWS);
    var path = new Path2D();
    for (var y = 0; y < ROWS; y++) {
      for (var x = 0; x < COLS; x++) {
        var i = y * COLS + x;
        if (ids[i] !== id) continue;
        im.data[i * 4 + 3] = 255;
        var up = y === 0 ? 0 : ids[i - COLS];
        var dn = y === ROWS - 1 ? 0 : ids[i + COLS];
        var lf = x === 0 ? 0 : ids[i - 1];
        var rt = x === COLS - 1 ? 0 : ids[i + 1];
        if (up !== id) { path.moveTo(x, y); path.lineTo(x + 1, y); }
        if (dn !== id) { path.moveTo(x, y + 1); path.lineTo(x + 1, y + 1); }
        if (lf !== id) { path.moveTo(x, y); path.lineTo(x, y + 1); }
        if (rt !== id) { path.moveTo(x + 1, y); path.lineTo(x + 1, y + 1); }
      }
    }
    g.putImageData(im, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#ffd08b';
    g.fillRect(0, 0, COLS, ROWS);
    var m = { fill: c, path: path };
    maskCache[id] = m;
    return m;
  }

  function drawOverlay(id, fillAlpha, lineAlpha) {
    var m = maskFor(id);
    ctx.globalAlpha = fillAlpha;
    ctx.drawImage(m.fill, 0, 0, COLS, ROWS, view.ox, view.oy, COLS * view.s, ROWS * view.s);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(view.ox, view.oy);
    ctx.scale(view.s, view.s);
    ctx.lineWidth = 1.5 / view.s;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(248, 226, 184, ' + lineAlpha + ')';
    ctx.stroke(m.path);
    ctx.restore();
  }

  // ── 布局与绘制
  function layout() {
    var rect = frame.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = rect.width; view.h = rect.height; view.dpr = dpr;
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    var fit = Math.min(view.w / COLS, view.h / ROWS);
    var s = fit * view.z;
    // 放大后把格子对齐到整数像素，免得像素大小忽大忽小
    if (s > 1.5) s = Math.round(s * 2) / 2;
    view.s = s;
    view.fit = fit;
  }

  function clampPan() {
    var mw = COLS * view.s, mh = ROWS * view.s;
    var pad = 24;
    if (mw <= view.w) view.ox = (view.w - mw) / 2;
    else view.ox = Math.min(pad, Math.max(view.w - mw - pad, view.ox));
    if (mh <= view.h) view.oy = (view.h - mh) / 2;
    else view.oy = Math.min(pad, Math.max(view.h - mh - pad, view.oy));
  }

  var raf = 0;
  function requestDraw() {
    if (raf) return;
    raf = requestAnimationFrame(function () { raf = 0; draw(); });
  }

  function draw() {
    var s = view.s, ox = view.ox, oy = view.oy;
    ctx.clearRect(0, 0, view.w, view.h);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base, 0, 0, COLS, ROWS, ox, oy, COLS * s, ROWS * s);

    if (borderPath) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(s, s);
      ctx.lineWidth = 1 / s;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = 'rgba(8, 12, 16,' + (0.3 + Math.min(0.3, s * 0.1)).toFixed(2) + ')';
      ctx.stroke(borderPath);
      ctx.restore();
    }

    // 悬停
    if (state.hover && state.hover !== state.id) {
      drawOverlay(state.hover, 0.18, 0.55);
    }
    // 选中
    if (state.id) {
      drawOverlay(state.id, 0.24, 0.85);
    }

    // 经纬网
    ctx.save();
    ctx.strokeStyle = 'rgba(232,226,212,0.055)';
    ctx.lineWidth = 1;
    for (var lon = -150; lon < 180; lon += 30) {
      var gx = Math.round(ox + (lon - LON0) / CELL * s) + 0.5;
      ctx.beginPath(); ctx.moveTo(gx, oy); ctx.lineTo(gx, oy + ROWS * s); ctx.stroke();
    }
    for (var lat = -30; lat <= 60; lat += 30) {
      var gy = Math.round(oy + (LAT0 - lat) / CELL * s) + 0.5;
      ctx.beginPath(); ctx.moveTo(ox, gy); ctx.lineTo(ox + COLS * s, gy); ctx.stroke();
    }
    ctx.restore();

    drawLabels(ox, oy, s);
    drawMarks(ox, oy, s);
    scaleRead.textContent = (CELL * 111.32 / s).toFixed(s > 4 ? 1 : 0).replace(/^0\./, '.') + ' km / px';
  }

  function drawLabels(ox, oy, s) {
    var budget = [];
    ctx.font = '11px "SFMono-Regular", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var cand = [];
    REGIONS.forEach(function (r) {
      if (r.name.length > 6) return;
      cand.push(r);
    });
    cand.sort(function (a, b) { return b.cells - a.cells; });
    for (var i = 0; i < cand.length; i++) {
      var r = cand[i];
      var isFocus = (r.id === state.id || r.id === state.hover);
      var px = (r.cells * s * s);
      if (!isFocus && px < 1400) continue;
      var x = ox + (r.lon - LON0) / CELL * s;
      var y = oy + (LAT0 - r.lat) / CELL * s;
      if (x < ox - 30 || x > ox + COLS * s + 30 || y < oy || y > oy + ROWS * s) continue;
      var w = ctx.measureText(r.name).width;
      var box = { x: x - w / 2 - 3, y: y - 7, w: w + 6, h: 14 };
      var hit = budget.some(function (b) {
        return !(box.x + box.w < b.x || box.x > b.x + b.w || box.y + box.h < b.y || box.y > b.y + b.h);
      });
      if (hit && !isFocus) continue;
      budget.push(box);
      ctx.fillStyle = 'rgba(6,9,13,0.62)';
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.fillStyle = isFocus ? '#f6e7c8' : 'rgba(240,234,220,0.86)';
      ctx.fillText(r.name, x, y);
    }
  }

  function drawMarks(ox, oy, s) {
    var list = eventsOfCentury(state.c);
    if (!list.length) return;
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var r = list[i].region;
      if (!r || seen[r.id]) continue;
      seen[r.id] = 1;
      var x = ox + (r.lon - LON0) / CELL * s;
      var y = oy + (LAT0 - r.lat) / CELL * s;
      var d = Math.max(4, Math.min(8, s * 2.2));
      ctx.fillStyle = 'rgba(6,9,13,0.9)';
      ctx.fillRect(Math.round(x - d / 2 - 1.5), Math.round(y - d / 2 - 1.5), Math.round(d + 3), Math.round(d + 3));
      ctx.fillStyle = '#f6d29a';
      ctx.fillRect(Math.round(x - d / 2), Math.round(y - d / 2), Math.round(d), Math.round(d));
    }
  }

  // ── 交互
  function pointToCell(px, py) {
    var x = Math.floor((px - view.ox) / view.s);
    var y = Math.floor((py - view.oy) / view.s);
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return 0;
    return ids[y * COLS + x];
  }

  var drag = null;

  canvas.addEventListener('pointerdown', function (e) {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, ox: view.ox, oy: view.oy, moved: false };
  });

  canvas.addEventListener('pointermove', function (e) {
    var rect = canvas.getBoundingClientRect();
    var px = e.clientX - rect.left, py = e.clientY - rect.top;
    if (drag) {
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
      if (drag.moved) {
        view.ox = drag.ox + dx; view.oy = drag.oy + dy;
        clampPan();
        canvas.classList.add('dragging');
        tip.classList.remove('on');
        requestDraw();
      }
      return;
    }
    var id = pointToCell(px, py);
    if (id !== state.hover) {
      state.hover = id;
      requestDraw();
    }
    if (id) {
      var r = byId[id];
      tip.innerHTML = '<b>' + r.name + '</b><i>' + (r.seat || '') + '</i>';
      tip.style.left = px + 'px';
      tip.style.top = py + 'px';
      tip.classList.add('on');
      canvas.classList.add('pointing');
    } else {
      tip.classList.remove('on');
      canvas.classList.remove('pointing');
    }
  });

  canvas.addEventListener('pointerup', function (e) {
    var wasDrag = drag && drag.moved;
    drag = null;
    canvas.classList.remove('dragging');
    if (wasDrag) return;
    var rect = canvas.getBoundingClientRect();
    var id = pointToCell(e.clientX - rect.left, e.clientY - rect.top);
    select(id === state.id ? 0 : id);
  });

  canvas.addEventListener('pointerleave', function () {
    state.hover = 0;
    tip.classList.remove('on');
    requestDraw();
  });

  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    var rect = canvas.getBoundingClientRect();
    zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - rect.left, e.clientY - rect.top);
  }, { passive: false });

  canvas.addEventListener('dblclick', function (e) {
    var rect = canvas.getBoundingClientRect();
    zoomAt(1.7, e.clientX - rect.left, e.clientY - rect.top);
  });

  function zoomAt(factor, cx, cy) {
    var oldS = view.s;
    var z = Math.min(16, Math.max(1, view.z * factor));
    view.z = z;
    layout();
    var k = view.s / oldS;
    view.ox = cx - (cx - view.ox) * k;
    view.oy = cy - (cy - view.oy) * k;
    clampPan();
    requestDraw();
  }

  document.querySelectorAll('[data-zoom]').forEach(function (b) {
    b.addEventListener('click', function () {
      var kind = b.getAttribute('data-zoom');
      if (kind === 'reset') {
        view.z = 1;
        layout();
        view.ox = (view.w - COLS * view.s) / 2;
        view.oy = (view.h - ROWS * view.s) / 2;
        clampPan();
        requestDraw();
      } else {
        zoomAt(kind === 'in' ? 1.35 : 1 / 1.35, view.w / 2, view.h / 2);
      }
    });
  });

  function flyTo(r) {
    var targetS = Math.max(view.fit * 3.2, 3);
    view.z = Math.min(16, Math.max(1, targetS / view.fit));
    layout();
    var s = view.s;
    view.ox = view.w / 2 - (r.lon - LON0) / CELL * s;
    view.oy = view.h / 2 - (LAT0 - r.lat) / CELL * s;
    clampPan();
    requestDraw();
  }

  // ── 选中 / 面板
  function select(id) {
    state.id = id || 0;
    renderRegion();
    renderIndexState();
    syncHash();
    requestDraw();
  }

  function eventsOfCentury(c) {
    var src = c === 0 ? [-1, 1] : [c];
    return EVENTS.filter(function (e) { return src.indexOf(e.c) >= 0; })
      .map(function (e) {
        return { region: lookup[e.r], text: e.t, c: e.c, key: e.r };
      })
      .filter(function (e) { return !!e.region; })
      .sort(function (a, b) { return a.c - b.c || a.region.id - b.region.id; });
  }

  function eventsOfRegion(id) {
    var r = byId[id];
    if (!r) return [];
    return EVENTS.filter(function (e) {
      var x = lookup[e.r];
      return x && x.id === id;
    }).sort(function (a, b) { return a.c - b.c; });
  }

  function renderCentury() {
    var c = state.c;
    var era = eraOf(c);
    document.getElementById('cName').textContent = centName(c);
    document.getElementById('cRange').textContent = centRange(c);
    document.getElementById('cEra').textContent = era.name;
    document.getElementById('cEpoch').textContent = c < 0 ? 'BC' : c === 0 ? 'BC / AD' : 'AD';

    var list = eventsOfCentury(c);
    var ul = document.getElementById('events');
    ul.innerHTML = '';
    document.getElementById('cCount').textContent = list.length;
    if (!list.length) {
      var ph = document.createElement('li');
      ph.className = 'ph';
      ph.textContent = '这一世纪还没有录入纪事。';
      ul.appendChild(ph);
    }
    list.forEach(function (ev) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = ev.region.name;
      btn.addEventListener('click', function () {
        select(ev.region.id);
        flyTo(ev.region);
      });
      var span = document.createElement('span');
      span.textContent = (c === 0 ? centLabel(ev.c) + ' 世纪 · ' : '') + ev.text;
      li.appendChild(btn);
      li.appendChild(span);
      ul.appendChild(li);
    });

    var idx = ERAS.indexOf(era);
    wash.style.backgroundColor = WASH[idx];
    wash.style.opacity = '0.34';

    document.querySelectorAll('.tick').forEach(function (t) {
      t.classList.toggle('on', Number(t.dataset.c) === c);
    });
    var mini = document.querySelectorAll('#rAxis i');
    mini.forEach(function (n, i) { n.classList.toggle('now', CENTURIES[i] === c); });

    var active = document.querySelector('.tick.on');
    if (active && active.scrollIntoView) {
      // 时间轴不滚动，只在窄屏时保证可见
    }
  }

  function fmtArea(km2) {
    var w = km2 / 10000;
    if (w >= 1000) return Math.round(w).toLocaleString('en-US') + ' 万 km²';
    return w.toFixed(1) + ' 万 km²';
  }

  function renderRegion() {
    var card = document.getElementById('regionCard');
    var nameEl = document.getElementById('rName');
    var facts = document.getElementById('rFacts');
    var mark = document.getElementById('rGroupMark');
    var ul = document.getElementById('rEvents');
    var axis = document.getElementById('rAxis');

    if (!state.id) {
      card.classList.add('idle');
      nameEl.textContent = '未选择';
      nameEl.classList.add('empty');
      mark.textContent = '—';
      facts.innerHTML =
        '<dt>提示</dt><dd>在地图上悬停看区域，点击选中；也可以点下面的索引或纪事。</dd>' +
        '<dt>总数</dt><dd>' + REGIONS.length + ' 个区域 · ' + CENTURIES.length + ' 个世纪刻度</dd>';
      ul.innerHTML = '<li class="ph">选中一个区域，这里会列出它的全部纪事。</li>';
      axis.innerHTML = '';
      document.getElementById('rCount').textContent = '0';
      return;
    }

    var r = byId[state.id];
    var g = groupByKey[r.group] || GROUPS[0];
    card.classList.remove('idle');
    nameEl.classList.remove('empty');
    nameEl.textContent = r.name;
    mark.textContent = g.k;
    var evs = eventsOfRegion(r.id);
    facts.innerHTML =
      '<dt>构成</dt><dd>' + r.full + '</dd>' +
      '<dt>中心</dt><dd>' + r.seat + '</dd>' +
      '<dt>面积</dt><dd>' + fmtArea(r.km2) + '</dd>' +
      '<dt>洲组</dt><dd><span class="swatch" style="background:' +
      'rgb(' + COLORS[r.id].join(',') + ')"></span>' + g.label + '</dd>';
    document.getElementById('rCount').textContent = evs.length;

    axis.innerHTML = '';
    CENTURIES.forEach(function (cc) {
      var i = document.createElement('i');
      i.title = centName(cc);
      i.dataset.c = cc;
      if (evs.some(function (e) { return e.c === cc; })) i.classList.add('has');
      if (cc === state.c) i.classList.add('now');
      i.addEventListener('click', function () { setCentury(cc); });
      axis.appendChild(i);
    });

    ul.innerHTML = '';
    if (!evs.length) {
      var ph2 = document.createElement('li');
      ph2.className = 'ph';
      ph2.textContent = '这个区域还没有录入纪事。';
      ul.appendChild(ph2);
    }
    evs.forEach(function (e) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = centLabel(e.c) + '世';
      btn.addEventListener('click', function () { setCentury(e.c); });
      var span = document.createElement('span');
      span.textContent = e.t;
      li.appendChild(btn);
      li.appendChild(span);
      ul.appendChild(li);
    });
  }

  function setCentury(c) {
    if (CENTURIES.indexOf(c) < 0) return;
    state.c = c;
    renderCentury();
    renderIndexState();
    syncHash();
    requestDraw();
  }

  // ── 时间轴
  function buildTimeline() {
    var axis = document.getElementById('tlAxis');
    var eras = document.getElementById('tlEras');
    axis.innerHTML = '';
    eras.innerHTML = '';

    ERAS.forEach(function (e, i) {
      var from = Math.max(0, CENTURIES.indexOf(e.from));
      var to = CENTURIES.indexOf(e.to);
      var span = document.createElement('span');
      span.style.gridColumn = (from + 1) + ' / ' + (to + 2);
      if (to === from) {
        span.className = 'tiny';
        span.textContent = '元';
        span.title = e.name;
      } else {
        span.textContent = e.name;
      }
      eras.appendChild(span);
    });

    CENTURIES.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'tick' + (c % 10 === 1 || c === 1 || c === -21 ? ' major' : '') + (c === 0 ? ' pivot' : '');
      b.dataset.c = c;
      b.setAttribute('aria-label', centName(c));
      var lab = document.createElement('span');
      lab.className = 'lab';
      lab.textContent = centLabel(c);
      b.appendChild(lab);
      b.addEventListener('click', function () { setCentury(c); });
      axis.appendChild(b);
    });
  }

  // ── 区域索引
  function buildIndex() {
    var body = document.getElementById('indexBody');
    body.innerHTML = '';
    GROUPS.forEach(function (g) {
      var regs = REGIONS.filter(function (r) { return r.group === g.k; });
      if (!regs.length) return;
      var sec = document.createElement('section');
      sec.className = 'group';
      sec.style.setProperty('--gc', g.color);
      var h = document.createElement('h3');
      h.textContent = g.label;
      var chips = document.createElement('div');
      chips.className = 'chips';
      regs.forEach(function (r) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip';
        chip.dataset.id = r.id;
        chip.dataset.text = (r.name + ' ' + r.full + ' ' + r.seat).toLowerCase();
        chip.innerHTML = r.name + '<em>' + r.seat + '</em>';
        chip.addEventListener('click', function () {
          select(r.id);
          flyTo(r);
        });
        chips.appendChild(chip);
      });
      sec.appendChild(h);
      sec.appendChild(chips);
      body.appendChild(sec);
    });
    document.getElementById('mRegions').textContent = REGIONS.length;
  }

  function renderIndexState() {
    document.querySelectorAll('.chip').forEach(function (c) {
      c.classList.toggle('on', Number(c.dataset.id) === state.id);
    });
    var active = document.querySelector('.chip.on');
    if (active && active.scrollIntoView && document.activeElement === document.body) {
      // 不抢滚动位置
    }
  }

  // ── 搜索
  document.getElementById('q').addEventListener('input', function (e) {
    var q = e.target.value.trim().toLowerCase();
    var shown = 0;
    document.querySelectorAll('.chip').forEach(function (c) {
      var hit = !q || c.dataset.text.indexOf(q) >= 0;
      c.classList.toggle('hide', !hit);
      if (hit) shown++;
    });
    document.querySelectorAll('.group').forEach(function (sec) {
      var any = Array.prototype.some.call(sec.querySelectorAll('.chip'), function (c) {
        return !c.classList.contains('hide');
      });
      sec.style.display = any ? '' : 'none';
    });
    document.getElementById('qCount').textContent = q ? shown + ' / ' + REGIONS.length : '';
  });

  // ── 播放
  var timer = 0;
  document.getElementById('playBtn').addEventListener('click', function () {
    var btn = this;
    if (timer) {
      clearInterval(timer); timer = 0; btn.classList.remove('on');
      return;
    }
    btn.classList.add('on');
    timer = setInterval(function () {
      var i = CENTURIES.indexOf(state.c);
      if (i >= CENTURIES.length - 1) {
        clearInterval(timer); timer = 0; btn.classList.remove('on');
        return;
      }
      setCentury(CENTURIES[i + 1]);
    }, 460);
  });

  // ── 键盘
  document.addEventListener('keydown', function (e) {
    if (e.target.tagName === 'INPUT') return;
    var i = CENTURIES.indexOf(state.c);
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      setCentury(CENTURIES[Math.min(CENTURIES.length - 1, i + 1)]);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      setCentury(CENTURIES[Math.max(0, i - 1)]);
    } else if (e.key === ' ') {
      e.preventDefault();
      document.getElementById('playBtn').click();
    } else if (e.key === 'Escape') {
      select(0);
    }
  });

  // ── 地址栏状态
  function syncHash() {
    var parts = ['c=' + state.c];
    if (state.id && byId[state.id]) parts.push('r=' + encodeURIComponent(byId[state.id].key));
    history.replaceState(null, '', '#' + parts.join('&'));
  }

  function readHash() {
    var h = location.hash.replace(/^#/, '');
    if (!h) return;
    var m = {};
    h.split('&').forEach(function (kv) {
      var p = kv.split('=');
      m[p[0]] = decodeURIComponent(p[1] || '');
    });
    if (m.c) {
      var c = Number(m.c);
      if (CENTURIES.indexOf(c) >= 0) state.c = c;
    }
    if (m.r && lookup[m.r]) state.id = lookup[m.r].id;
  }

  // ── 启动
  function boot() {
    paintBase();
    buildBorders();
    buildTimeline();
    buildIndex();
    readHash();
    layout();
    view.ox = (view.w - COLS * view.s) / 2;
    view.oy = (view.h - ROWS * view.s) / 2;
    clampPan();
    renderCentury();
    renderRegion();
    renderIndexState();
    requestDraw();
    if (state.id) flyTo(byId[state.id]);

    window.addEventListener('resize', function () {
      var cx = view.w / 2, cy = view.h / 2;
      var gx = (cx - view.ox) / view.s, gy = (cy - view.oy) / view.s;
      layout();
      view.ox = cx - gx * view.s;
      view.oy = cy - gy * view.s;
      clampPan();
      requestDraw();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // 调试用：窗口对象上挂一份只读状态，方便在控制台核对坐标与选区
  window.Chistory = {
    view: view, state: state, cellAt: cellAt,
    toPixel: function (lon, lat) {
      return [view.ox + (lon - LON0) / CELL * view.s, view.oy + (LAT0 - lat) / CELL * view.s];
    },
    pick: select, century: setCentury
  };
})();
