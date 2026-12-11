/* Chistory · 世纪图志
   一张 0.5° 的像素世界地图 + 43 个世纪刻度。
   底图数据在 js/data.js（由 scripts/build_map.py 生成），纪事在 js/chronicle.js。 */
(function () {
  'use strict';

  // ── 数据
  var G = window.CGrid;
  var COLS = G.cols, ROWS = G.rows, CELL = G.cell, LON0 = G.lon0, LAT0 = G.lat0;
  var EVENTS = (window.CEvents || []).map(function (e) {
    return { c: e[0], r: e[1], t: e[2] };
  });
  var VOID = 255;   // 陆地但没有国家的那一格

  function decodeB64(str) {
    var s = atob(str || '');
    var a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  }

  // 历史世纪的网格是 "编号:格数" 的行程编码，这里铺回一整张
  function decodeRLE(str) {
    var a = new Uint8Array(COLS * ROWS);
    var p = 0;
    str.split(',').forEach(function (kv) {
      var i = kv.indexOf(':');
      var id = +kv.slice(0, i), n = +kv.slice(i + 1);
      if (id) a.fill(id, p, p + n);
      p += n;
    });
    return a;
  }

  // 现代（C 时空 21 世纪）那一套
  var MODERN = { ids: decodeB64(window.CData), regions: window.CRegions || [] };

  // 编辑器（map-editor.html）推送的临时预览快照：覆盖对应时间点，不落盘
  var CUSTOM_C = {};           // 编辑器新建的平行时空断面（C 22 起），键为内部世纪
  var COLOR_OVERRIDES = {};    // 编辑器里手改的配色：{ "hist:18": {区域id: "#rrggbb"} }
  var BASE_MASK = null;       // 编辑器「基准图」套用的陆海掩膜（0=水,1=陆）
  function fixMask(a) {
    if (!BASE_MASK) return a;
    for (var i = 0; i < a.length; i++) {
      if (!BASE_MASK[i]) { if (a[i] !== 0) a[i] = 0; }
      else if (a[i] === 0) a[i] = 255;
    }
    return a;
  }
  function hexRgb(h) {
    h = String(h || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function idsToRle(a) {
    var out = [], prev = a[0], cnt = 1;
    for (var i = 1; i < a.length; i++) {
      if (a[i] === prev) cnt++; else { out.push(prev + ":" + cnt); prev = a[i]; cnt = 1; }
    }
    out.push(prev + ":" + cnt);
    return out.join(",");
  }
  function tableFromEntry(entry) {
    var regions = entry.regions.map(function (r) {
      var o = { id: r.id, n: r.name, g: r.group, s: r.seat, f: r.full, lon: r.lon, lat: r.lat, cells: r.cells, km2: r.km2 };
      if (r.alias && r.alias.length) o.a = r.alias;
      return o;
    });
    return { n: regions.length, rle: idsToRle(decodeB64(entry.gridBase64)), regions: regions };
  }
  (function applyEditorCustom() {
    var raw = null;
    try { raw = localStorage.getItem('chistory.editor.custom'); } catch (e) { return; }
    if (!raw) return;
    var p; try { p = JSON.parse(raw); } catch (e) { return; }
    COLOR_OVERRIDES = p.colors || {};
    if (p.base) {
      // 编辑器里点过「套用到全部断面」：这张陆海底层对所有时间点生效
      var mask = decodeB64(p.base);
      if (mask.length === MODERN.ids.length) BASE_MASK = mask;
      fixMask(MODERN.ids);
      var fixTable = function (t) {
        if (!t || !t.rle) return;
        t.rle = idsToRle(fixMask(decodeRLE(t.rle)));
      };
      Object.keys(window.CHist || {}).forEach(function (k) { fixTable(window.CHist[k]); });
      Object.keys(window.CReal || {}).forEach(function (k) { fixTable(window.CReal[k]); });
    }
    if (p.hist) Object.keys(p.hist).forEach(function (k) {
      if (window.CHist) window.CHist[k] = tableFromEntry(p.hist[k]);
    });
    if (p.c) Object.keys(p.c).forEach(function (k) { CUSTOM_C[k] = tableFromEntry(p.c[k]); });
    if (p.slots) Object.keys(p.slots).forEach(function (k) {
      var e = p.slots[k];
      if (!e || !e.regions) return;
      if (k === 'modern') {
        var mbytes = decodeB64(e.gridBase64);
        fixMask(mbytes);
        MODERN.ids = mbytes;
        MODERN.regions = e.regions.map(function (r) {
          return { id: r.id, key: r.key || r.name, name: r.name, full: r.full, seat: r.seat, group: r.group, lon: r.lon, lat: r.lat, cells: r.cells, km2: r.km2 };
        });
      } else if (k.indexOf('real:') === 0) {
        if (window.CReal) {
          var rt = tableFromEntry(e);
          rt.rle = idsToRle(fixMask(decodeRLE(rt.rle)));
          window.CReal[k.slice(5)] = rt;
        }
      }
    });
    (p.delHist || []).forEach(function (k) { if (window.CHist) delete window.CHist[k]; });
    (p.delC || []).forEach(function (k) { delete CUSTOM_C[k]; });
  })();
  (function applyEditorOverride() {
    var raw = null;
    try { raw = localStorage.getItem('chistory.editor.override'); } catch (e) { return; }
    if (!raw) return;
    var p; try { p = JSON.parse(raw); } catch (e) { return; }
    if (!p || !p.kind) return;
    var okey = p.kind === 'modern' ? 'modern'
      : p.kind === 'c' ? 'c:' + p.slot
      : p.kind === 'real' ? 'real:' + p.slot : 'hist:' + p.slot;
    if (p.colors) COLOR_OVERRIDES[okey] = p.colors;
    if (p.kind === 'c') { CUSTOM_C[p.slot] = tableFromEntry({ gridBase64: p.gridBase64, regions: p.regions }); return; }
    var bytes = decodeB64(p.gridBase64);
    if (p.kind === 'modern') {
      MODERN.ids = bytes;
      MODERN.regions = p.regions.map(function (r) {
        return { id: r.id, key: r.key || r.name, name: r.name, full: r.full, seat: r.seat, group: r.group, lon: r.lon, lat: r.lat, cells: r.cells, km2: r.km2 };
      });
    } else {
      var tbl = p.kind === 'hist' ? window.CHist : window.CReal;
      if (!tbl) return;
      tbl[p.slot] = tableFromEntry({ gridBase64: p.gridBase64, regions: p.regions });
    }
  })();
  var ids = MODERN.ids;
  var REGIONS = MODERN.regions;
  var byId = {};
  var lookup = {};
  var COLORS = {};

  // ── 地理图（独立于所有时间线与世纪刻度）
  // 数据在 js/geo.js；编辑器里的改动存在 localStorage 的 custom.geo
  var GEO_VOID = 65534;
  var GEO_CATS = { m: '山脉', p: '高原', b: '盆地', d: '沙漠', l: '平原', r: '流域' };
  var GEO_GRAY = { m: 132, p: 106, b: 74, d: 118, l: 92, r: 68 };
  var GEO = null;

  function decodeU16(str) {
    var b = decodeB64(str), out = new Uint16Array(b.length >> 1);
    for (var i = 0; i < out.length; i++) out[i] = b[i * 2] | (b[i * 2 + 1] << 8);
    return out;
  }
  function geoRgb(r) {
    if (GEO.colors && GEO.colors[r.id]) {
      var c = hexRgb(GEO.colors[r.id]);
      if (c) return c;
    }
    var g = GEO_GRAY[r.cat] || 92, j = ((r.id * 37) % 13) - 6;
    var v = Math.max(24, Math.min(200, g + j));
    return [v, v, v];
  }
  (function loadGeo() {
    var h = location.hash.replace(/^#/, '');
    if (!h) return;
    var m = {};
    h.split('&').forEach(function (kv) { var p = kv.split('='); m[p[0]] = p[1] || ''; });
    if (m.m !== 'G' || !window.CGeo) return;
    var slot = m.c === 'c' ? 'c' : 'world';
    var grid = window.CGeo.grid, regs = window.CGeo.regions, colors = {};
    var seas = window.CGeo.seas || [];
    // 编辑器「预览」推来的单张快照优先
    try {
      var ov = JSON.parse(localStorage.getItem('chistory.editor.override') || 'null');
      if (ov && ov.kind === 'geo' && ov.slot === slot && ov.ver === (window.CGeo.ver || 0)) {
        grid = ov.gridBase64; regs = ov.regions; colors = ov.colors || {};
        if (ov.seas) seas = ov.seas;
      } else {
        var raw = localStorage.getItem('chistory.editor.custom');
        if (raw) {
          var p = JSON.parse(raw);
          if (p.seas && p.seas.length) seas = p.seas;
          var e = p.geo && p.geo[slot];
          // geo.js 换版后，旧的本地副本（含没有 ver 的老副本）作废，按原数据重画
          if (e && e.ver !== (window.CGeo.ver || 0)) e = null;
          if (e) { grid = e.gridBase64; regs = e.regions; colors = (p.colors && p.colors['geo:' + slot]) || {}; }
        }
      }
    } catch (err) { /* 本地存储不可用时退回 geo.js 原数据 */ }
    GEO = {
      slot: slot,
      ids: decodeU16(grid),
      colors: colors,
      seas: seas,
      regions: regs.map(function (r) {
        var nm = r.n || r.name || '未命名';
        var ct = r.c || r.cat || 'l';
        return {
          id: r.id, key: nm, name: nm, full: r.full || r.f || '', seat: '',
          group: ct, cat: ct, lon: r.lon, lat: r.lat,
          cells: r.cells, km2: r.km2, alias: []
        };
      })
    };
  })();
  if (GEO) {
    ids = GEO.ids;
    REGIONS = GEO.regions;
    REGIONS.forEach(function (r) { COLORS[r.id] = geoRgb(r); });
  }

  function indexRegions() {
    byId = {};
    lookup = {};
    REGIONS.forEach(function (r) {
      byId[r.id] = r;
      lookup[r.key] = r;
      lookup[r.name] = r;
      (r.alias || []).forEach(function (a) { if (!lookup[a]) lookup[a] = r; });
    });
  }
  indexRegions();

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

  // ── 世纪：前 21 → 前 1，1 → 21，共 42 个刻度（不设公元元年那一格）

  // 两条时空：R = 真实时空；C = 平行时空，以共和元年（前 841 年）为 C 0 世纪
  // C 纪元与公元的世纪差 8（公元前后）/ 7（公元后）：前 8 世纪 = C 0，1 世纪 = C 8，21 世纪 = C 28
  var MODE = 'C';
  var C_DIVERGE = 15;          // C 21 世纪（内部第 14 世纪）仍与真实时空同图，C 22 起分岔
  var HAS_MAP_C = 21;          // 区域图只画在 C 时空的 21 世纪（即 C 28 世纪）

  function cYear(c) { return c < 0 ? c + 8 : c + 7; }

  var CENTURIES = [];
  for (var c = -21; c <= 21; c++) if (c !== 0) CENTURIES.push(c);

  var ERAS = [
    { from: -21, to: -13, name: '青铜文明' },
    { from: -12, to: -6, name: '铁器与轴心' },
    { from: -5, to: -1, name: '古典' },
    { from: 1, to: 5, name: '古典晚期' },
    { from: 6, to: 10, name: '中古早期' },
    { from: 11, to: 15, name: '中古盛期' },
    { from: 16, to: 18, name: '近世' },
    { from: 19, to: 21, name: '近代以降' }
  ];
  var WASH = ['#ffcf8a', '#ffbd82', '#f4e3c2', '#dcd6c0', '#cdd9ea', '#becde6', '#b0c4de', '#a3bedb', '#94b3d2'];

  function eraOf(c) {
    for (var i = 0; i < ERAS.length; i++) if (c >= ERAS[i].from && c <= ERAS[i].to) return ERAS[i];
    return ERAS[0];
  }
  function centLabel(c) { return c < 0 ? '前' + (-c) : String(c); }
  function centName(c) { return c < 0 ? '公元前 ' + (-c) + ' 世纪' : c + ' 世纪'; }
  function isDiverged(c) { return MODE === 'C' && c >= C_DIVERGE; }

  // 这一世纪该画哪张图：21 世纪在真实时空用当代政区图、在 C 时空用区域图；
  // C 时空 21 世纪（内部 14 世纪）仍与真实时空同图，C 22 起分岔，留空；20 世纪在真实时空用 1945 年前后的政区图；
  // 其余世纪用 js/hist.js 的历史图，没有就是空白图版。
  function realTable(c) { return (MODE === 'R' && window.CReal) ? window.CReal[String(c)] : null; }

  function mapKey() {
    if (GEO) return 'geo';
    if (state.c === HAS_MAP_C) return MODE === 'C' ? 'modern' : 'real:21';
    if (isDiverged(state.c)) return CUSTOM_C[String(state.c)] ? 'c:' + state.c : 'blank';
    if (realTable(state.c)) return 'real:' + state.c;
    var h = window.CHist && window.CHist[String(state.c)];
    if (h) return 'hist:' + state.c;
    return 'blank';
  }
  function hasMap() { return mapKey() !== 'blank'; }
  // 时间轴上的刻度文字：R 用公元纪年，C 用 C 纪元
  function tickLabel(c) { return MODE === 'C' ? String(cYear(c)) : centLabel(c); }
  function tickName(c) {
    return MODE === 'C' ? 'C ' + cYear(c) + ' 世纪（' + centName(c) + '）' : centName(c);
  }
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

  function buildColors(spread) {
    var k = spread || 1;
    COLORS = {};
    var ord = {};
    REGIONS.forEach(function (r) {
      var g = groupByKey[r.group] || GROUPS[0];
      var t = tintOf(r);
      var pal = t ? t.hsl : g.hsl;
      ord[r.group] = (ord[r.group] || 0) + 1;
      var o = ord[r.group];
      // 同组内用黄金角散开，相邻 id 也不会撞色，但整体仍归在这一洲的色系里
      var dh = (((o * 137.5) % 360) / 360 - 0.5) * 26 * k;
      var ds = (((o * 97) % 100) / 100 - 0.5) * 16 * k;
      var dl = (((o * 61) % 100) / 100 - 0.5) * 17 * k;
      COLORS[r.id] = hsl2rgb(
        pal[0] + dh,
        Math.max(k > 1 ? 19 : 12, pal[1] + ds),
        Math.max(k > 1 ? 34 : 30, Math.min(k > 1 ? 58 : 64, pal[2] + dl))
      );
    });
  }
  buildColors();

  // ── 历史世纪的颜色：按政权名定色，不随同世纪邻居多少而变。
  // 华夏一律正红—朱红一族，草原游牧用橙色，马其顿/罗马各占一档蓝。
  var HIST_TINT = {
    '夏': [350, 54, 38], '商': [0, 62, 44], '西周': [7, 60, 48],
    '东周': [13, 50, 41], '秦': [356, 70, 49], '西汉': [2, 58, 57],
    '赵': [20, 52, 47], '魏': [340, 44, 43], '楚': [350, 42, 58], '蜀': [11, 45, 52],
    '匈奴': [32, 76, 55], '大月氏': [26, 58, 40], '卫氏朝鲜': [45, 40, 50],
    '库施': [64, 20, 42], '库施王朝': [64, 20, 42],
    // ── 1 世纪之后：华夏红系
    '东汉': [2, 58, 52], '曹魏': [356, 58, 46], '蜀汉': [6, 50, 50], '东吴': [348, 46, 52],
    '西晋': [0, 55, 48], '东晋': [352, 48, 54], '前秦': [10, 52, 44],
    '北魏': [4, 50, 40], '南朝': [350, 46, 55], '隋': [2, 60, 50], '唐': [0, 64, 48],
    '北宋': [6, 56, 52], '南宋': [358, 50, 58], '明': [0, 62, 50], '元': [354, 52, 40],
    '清': [354, 52, 44], '中国': [4, 66, 52],
    '中华民国': [4, 60, 48], '中共解放区': [356, 58, 40],
    // 草原与北族：橙—赭
    '突厥': [32, 70, 52], '回鹘': [28, 62, 48], '辽': [26, 58, 46], '金': [20, 52, 42],
    '蒙古': [34, 68, 50], '蒙古帝国': [34, 68, 50], '北元': [26, 60, 46],
    '瓦剌': [36, 58, 48], '吐蕃': [340, 30, 40],
    // 朝鲜半岛与日本
    '高句丽': [45, 40, 46], '新罗': [48, 38, 50], '高丽': [44, 36, 44],
    '朝鲜': [46, 34, 48], '韩国': [46, 34, 48], '大和朝廷': [52, 34, 44], '日本': [50, 36, 50],
    // 欧洲
    '西罗马帝国': [214, 40, 48], '东罗马帝国': [200, 45, 56], '拜占庭帝国': [200, 45, 56],
    '法兰克': [206, 30, 44], '法兰西': [214, 38, 50], '神圣罗马帝国': [210, 22, 38],
    '英格兰': [220, 34, 42], '英国': [220, 34, 42], '卡斯蒂利亚': [200, 26, 44],
    '西班牙': [204, 28, 50], '后倭马亚': [196, 30, 46], '科尔多瓦哈里发': [196, 30, 46],
    '伦巴第': [212, 28, 40], '西哥特': [208, 24, 36], '威尼斯': [190, 32, 44],
    '意大利': [206, 40, 52], '奥地利': [210, 20, 36], '奥匈帝国': [210, 20, 36],
    '俄罗斯': [196, 24, 40], '莫斯科': [196, 24, 40], '基辅罗斯': [190, 22, 42],
    '苏联': [350, 42, 30], '普鲁士': [212, 24, 38], '德意志': [216, 26, 44],
    // 伊斯兰世界
    '帕提亚': [104, 30, 46], '萨珊王朝': [104, 32, 40], '阿拉伯帝国': [100, 30, 40],
    '阿拔斯王朝': [96, 28, 44], '法蒂玛王朝': [108, 26, 48], '塞尔柱帝国': [92, 22, 36],
    '花剌子模': [88, 24, 40], '帖木儿': [96, 26, 42], '萨法维': [112, 28, 44],
    '波斯': [106, 26, 42], '伊朗': [104, 24, 44], '奥斯曼帝国': [110, 34, 38],
    '土耳其': [110, 30, 44], '埃及': [100, 20, 40],
    // 南亚
    '贵霜': [270, 30, 44], '笈多王朝': [274, 30, 50], '戒日王朝': [272, 26, 46],
    '帕拉': [266, 24, 44], '伽色尼': [276, 24, 34], '德里苏丹': [272, 28, 44],
    '莫卧儿': [276, 32, 48], '马拉塔': [268, 26, 40], '朱罗': [280, 28, 46],
    '维查耶纳伽尔': [292, 26, 42], '印度': [274, 30, 48], '英属印度': [272, 24, 40],
    // 非洲、东南亚、美洲
    '阿克苏姆': [60, 20, 44], '埃塞俄比亚': [60, 20, 44],
    '扶南': [330, 28, 44], '真腊': [336, 26, 40], '吴哥': [344, 30, 46],
    '阿瑜陀耶': [324, 26, 44], '暹罗': [320, 28, 46], '越南': [310, 24, 42],
    '特奥蒂瓦坎': [40, 36, 46], '玛雅': [44, 32, 44], '托尔特克': [36, 34, 42],
    '阿兹特克': [48, 40, 48], '莫切': [46, 30, 42], '瓦里': [42, 28, 40],
    '奇穆': [50, 32, 46], '印加': [46, 36, 50],
    '美国': [48, 44, 56], '墨西哥': [40, 40, 44], '秘鲁': [44, 36, 48],
    '马其顿': [186, 36, 44], '马其顿王国': [186, 36, 44],
    '罗马共和国': [212, 44, 52], '罗马帝国': [206, 52, 60],
    // ── 现代政区图（20、21 世纪）：主要大国另给一档，防止同组撞色
    '英国': [222, 32, 44], '法国': [206, 26, 52], '德国': [214, 18, 34],
    '西德': [214, 18, 34], '东德': [210, 22, 46], '意大利': [196, 40, 50],
    '西班牙': [202, 30, 56], '葡萄牙': [188, 34, 44], '荷兰': [216, 32, 58],
    '比利时': [226, 24, 42], '瑞士': [0, 6, 52], '奥地利': [210, 16, 46],
    '瑞典': [204, 34, 48], '挪威': [200, 26, 38], '丹麦': [212, 30, 40],
    '芬兰': [206, 20, 44], '波兰': [214, 34, 46], '捷克斯洛伐克': [208, 22, 40],
    '捷克': [208, 22, 40], '斯洛伐克': [216, 20, 52], '匈牙利': [200, 24, 44],
    '罗马尼亚': [210, 28, 42], '保加利亚': [204, 22, 46], '希腊': [196, 36, 54],
    '南斯拉夫': [214, 26, 44], '塞尔维亚': [214, 26, 44], '克罗地亚': [202, 30, 52],
    '阿尔巴尼亚': [200, 18, 38], '苏联': [350, 42, 30], '俄罗斯': [198, 26, 42],
    '乌克兰': [206, 34, 50], '白俄罗斯': [212, 20, 44],
    '美国': [46, 40, 56], '加拿大': [206, 20, 44], '墨西哥': [30, 40, 44],
    '巴西': [66, 30, 46], '阿根廷': [48, 34, 50], '智利': [38, 32, 54],
    '秘鲁': [44, 30, 44], '哥伦比亚': [52, 34, 48], '委内瑞拉': [58, 32, 42],
    '古巴': [56, 34, 46],
    '中国': [4, 66, 52], '日本': [48, 34, 48], '韩国': [40, 40, 56],
    '朝鲜': [16, 26, 36], '蒙古': [36, 26, 44], '越南': [10, 44, 40],
    '泰国': [320, 30, 48], '缅甸': [330, 26, 42], '柬埔寨': [336, 30, 46],
    '老挝': [326, 24, 38], '马来西亚': [322, 34, 50], '印尼': [330, 28, 42],
    '菲律宾': [334, 32, 50], '新加坡': [318, 40, 52], '印度': [274, 30, 48],
    '巴基斯坦': [266, 30, 42], '孟加拉': [270, 24, 40], '斯里兰卡': [278, 28, 52],
    '尼泊尔': [264, 26, 46], '阿富汗': [258, 22, 44], '伊朗': [104, 24, 44],
    '伊拉克': [96, 26, 42], '沙特': [110, 30, 40], '以色列': [100, 34, 46],
    '土耳其': [110, 30, 44], '埃及': [100, 20, 40], '叙利亚': [92, 24, 40],
    '约旦': [104, 22, 46], '黎巴嫩': [108, 30, 50], '也门': [114, 26, 40],
    '阿曼': [102, 28, 46], '阿联酋': [108, 24, 44], '科威特': [98, 30, 50],
    '卡塔尔': [112, 20, 48], '巴林': [104, 26, 54],
    '尼日利亚': [64, 18, 44], '埃塞俄比亚': [60, 20, 44], '南非': [72, 16, 46],
    '肯尼亚': [66, 14, 38], '坦桑尼亚': [70, 12, 42], '刚果金': [68, 16, 34],
    '刚果布': [64, 12, 40], '阿尔及利亚': [66, 14, 48], '摩洛哥': [72, 14, 38],
    '利比亚': [68, 18, 46], '突尼斯': [62, 12, 44], '苏丹': [60, 16, 42],
    '加纳': [58, 14, 46], '塞内加尔': [66, 12, 50], '马里': [62, 18, 38],
    '安哥拉': [70, 16, 44], '莫桑比克': [74, 12, 40], '津巴布韦': [68, 14, 42],
    '赞比亚': [72, 10, 38], '马达加斯加': [60, 12, 46], '索马里': [64, 16, 44],
    '澳大利亚': [38, 30, 50], '新西兰': [42, 26, 44],
    // ── 1—13 世纪细分版新增政权：华夏红、草原橙、伊斯兰青绿、欧洲蓝、南亚紫
    '南朝梁': [342, 42, 60], '后秦': [8, 50, 42], '南燕': [12, 46, 40],
    '北凉': [16, 44, 44], '谯蜀': [4, 44, 52], '西夏': [40, 42, 34], '于阗': [30, 44, 50], '越南李朝': [10, 44, 42],
    '大理国': [318, 26, 50], '南诏': [322, 26, 46], '吐谷浑': [332, 24, 46],
    '渤海国': [40, 36, 44], '夫余': [44, 30, 42], '百济': [46, 34, 48],
    '统一新罗': [48, 38, 50], '倭国': [52, 36, 48], '鲜卑': [24, 60, 48],
    '柔然': [34, 64, 46], '回鹘汗国': [28, 62, 48], '高昌回鹘': [30, 54, 50],
    '西辽': [22, 52, 44], '察合台汗国': [34, 44, 44], '金帐汗国': [20, 38, 32],
    '林邑': [310, 32, 48], '占城': [306, 32, 48], '越南陈朝': [10, 44, 42],
    '骠国': [300, 26, 42], '蒲甘王朝': [296, 28, 44], '素可泰王国': [316, 26, 48],
    '吴哥王朝': [340, 28, 44], '三佛齐': [288, 26, 44], '满者伯夷': [292, 30, 38],
    // 近东与中亚
    '赞吉王朝': [92, 26, 40], '耶路撒冷王国': [210, 14, 54], '马穆鲁克王朝': [100, 22, 38],
    '罗姆苏丹国': [96, 24, 44], '布韦希王朝': [108, 22, 38], '萨曼王朝': [104, 24, 44],
    '图伦王朝': [98, 20, 44], '阿格拉比德': [102, 22, 42], '喀喇汗王朝': [84, 28, 32],
    '伊儿汗国': [96, 26, 42], '奥斯罗伊尼': [106, 18, 42], '阿特罗帕特尼': [110, 20, 38],
    '亚美尼亚': [112, 22, 46], '伊比利亚': [116, 18, 44], '希木叶尔': [114, 24, 42],
    '诺巴迪亚': [62, 22, 40], '库施': [64, 20, 42],
    // 欧洲
    '东哥特王国': [206, 26, 38], '西哥特王国': [208, 24, 36], '汪达尔王国': [196, 22, 34],
    '勃艮第王国': [212, 28, 44], '盎格鲁-撒克逊': [218, 22, 40], '伦巴第王国': [210, 26, 40],
    '法兰克王国': [206, 30, 44], '法兰西王国': [214, 38, 50], '英格兰王国': [222, 30, 44],
    '诺夫哥罗德共和国': [190, 20, 46], '立陶宛大公国': [204, 18, 48],
    '波兰王国': [214, 34, 46], '匈牙利王国': [200, 24, 44], '保加利亚第一帝国': [206, 24, 44],
    '保加利亚第二帝国': [204, 22, 46], '塞尔维亚王国': [214, 26, 44],
    '丹麦王国': [212, 30, 40], '挪威王国': [200, 26, 38], '瑞典王国': [204, 34, 48],
    '阿拉贡': [188, 30, 44], '格拉纳达': [176, 26, 42], '马扎尔': [36, 46, 44],
    '阿瓦尔汗国': [30, 34, 40], '可萨汗国': [44, 28, 40],
    // 南亚
    '西萨特拉普': [264, 24, 42], '朱罗王朝': [280, 28, 46], '潘地亚': [286, 26, 42],
    '哲罗': [292, 24, 40], '阿努拉德普勒': [284, 22, 48], '波罗王朝': [306, 26, 48],
    '罗湿陀罗拘陀': [262, 26, 40], '帕拉瓦': [272, 24, 42], '西遮娄其': [258, 18, 32],
    '德里苏丹国': [272, 28, 44],
    // ── 14—19 世纪：东亚、内亚、欧洲、南亚逐段分色
    '清': [354, 52, 44], '准噶尔汗国': [30, 64, 46], '瓦剌': [36, 58, 48],
    '鞑靼': [26, 52, 42], '察哈尔': [22, 58, 44], '卫拉特': [32, 60, 44],
    '叶尔羌汗国': [44, 26, 44], '东察合台': [40, 24, 42],
    '帕竹政权': [330, 26, 46], '藏巴汗': [334, 24, 42], '和硕特汗国': [336, 26, 40],
    '朝鲜王朝': [46, 34, 48], '大韩帝国': [44, 30, 46], '江户幕府': [50, 30, 44],
    '室町幕府': [52, 28, 42], '日本帝国': [48, 40, 54],
    '越南黎朝': [10, 40, 42], '西山朝': [8, 36, 38], '法属印度支那': [14, 34, 48],
    '阿瑜陀耶': [324, 28, 44], '曼谷王朝': [320, 26, 40],
    '阿瓦王朝': [330, 24, 36], '东吁王朝': [334, 24, 40], '贡榜王朝': [328, 22, 32],
    '英属缅甸': [300, 20, 34], '马打蓝': [286, 26, 36], '荷属东印度': [276, 28, 44],
    '马六甲苏丹国': [300, 30, 46], '柔佛': [296, 26, 40], '英属马来': [284, 20, 34],
    '亚齐': [310, 26, 40],
    '巴赫曼尼': [292, 22, 34], '维查耶纳伽尔': [292, 26, 42], '马拉塔': [276, 24, 38],
    '马拉塔联盟': [278, 22, 34], '迈索尔': [282, 28, 46], '锡克帝国': [258, 24, 44],
    '阿富汗': [238, 20, 42], '奥里萨': [258, 22, 36], '孟加拉苏丹国': [300, 26, 46],
    '古吉拉特苏丹国': [250, 24, 44], '科提王国': [280, 20, 42],
    '萨法维王朝': [140, 24, 36], '恺加王朝': [106, 26, 40], '克里米亚汗国': [22, 40, 36],
    '莫斯科大公国': [186, 28, 34], '俄罗斯沙皇国': [194, 24, 42], '俄罗斯帝国': [196, 26, 44],
    '波兰立陶宛联邦': [212, 32, 44], '普鲁士王国': [216, 24, 36], '德意志帝国': [214, 20, 32],
    '奥地利帝国': [206, 20, 44], '哈布斯堡君主国': [204, 22, 40], '卡尔马联盟': [206, 30, 44],
    '丹麦-挪威': [210, 28, 42], '尼德兰联省': [222, 30, 56], '比利时': [218, 26, 48],
    '法兰西王国': [214, 38, 50], '法兰西第三共和国': [208, 36, 52],
    '英格兰王国': [222, 30, 44], '大不列颠': [224, 28, 40], '大英帝国': [222, 24, 34],
    '西班牙帝国': [200, 28, 46], '葡萄牙王国': [188, 34, 44], '威尼斯共和国': [190, 32, 44],
    '教皇国': [40, 20, 52], '那不勒斯王国': [206, 26, 44], '两西西里': [202, 24, 46],
    '意大利王国': [196, 40, 50], '马林王朝': [70, 18, 34], '桑海帝国': [54, 22, 40], '英属南非': [72, 20, 38], '法属西非': [58, 20, 34], '比属刚果': [66, 24, 40], '埃及': [100, 20, 40],
    '新西班牙': [30, 34, 40], '秘鲁总督区': [36, 26, 50], '巴西殖民地': [66, 30, 46],
    '英属北美': [46, 36, 48],
    '英属印度': [272, 24, 40], '英法共管': [206, 26, 40]
  };
  var HIST_COLORS = {};

  // 同族异色：先按大区族色铺底，撞色就沿色相/明度推开，且只跟同族与钉死的色比，
  // 免得整张图被拽出一堆怪色（印度、巴基斯坦、孟加拉、尼泊尔曾全是同一个紫）。
  function rgbOf(c) { return hsl2rgb(c[0], c[1], c[2]); }
  function colorGap(a, b) {
    var A = rgbOf(a), B = rgbOf(b);
    return Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]) + Math.abs(A[2] - B[2]);
  }
  function gapTo(list, c) {
    var m = 999;
    for (var i = 0; i < list.length; i++) m = Math.min(m, colorGap(c, list[i]));
    return m;
  }
  function familyColors(names, pal, out, used) {
    // 先钉有明确色号的政权（华夏红、草原橙、元红……）
    var late = [];
    names.forEach(function (n) {
      var tint = HIST_TINT[n];
      if (!tint) { late.push(n); return; }
      if (gapTo(used, tint) >= 45) { out[n] = tint; used.push(tint); return; }
      // 撞色了也只调明度，别把"华夏红"调成一坨橄榄色
      var fixed = null;
      [5, -5, 10, -10, 15, -15].some(function (dl) {
        var c = [tint[0], tint[1], Math.max(20, Math.min(66, tint[2] + dl))];
        if (gapTo(used, c) >= 40) { fixed = c; return true; }
        return false;
      });
      out[n] = fixed || tint;
      used.push(out[n]);
    });
    // 其余在同族色相上下小幅游走，靠明度/饱和度拉开，不让色相跑到隔壁大区
    late.forEach(function (n) {
      var best = null, bestD = -1;
      for (var k = 0; k < 72; k++) {
        var step = Math.ceil(k / 3);
        var dh = (k % 2 ? step : -step) * 2;          // 色相只走 ±48°
        var ds = [0, 9, -8][k % 3];
        var dl = ((k * 5) % 9 - 4) * 3.1;             // 明度九档
        var c = [(pal[0] + dh + 360) % 360,
                 Math.max(14, Math.min(64, pal[1] + ds)),
                 Math.max(24, Math.min(60, pal[2] + dl))];
        var d = gapTo(used, c);
        if (d > bestD) { bestD = d; best = c; }
        if (bestD > 60) break;
      }
      out[n] = best;
      used.push(best);
    });
  }

  // 殖民地与宗主国同色、分属不同区域：按前缀认宗主国，继承其色相/饱和度，只拉明度
  var COLONY_OWNER = [
    ['英属', ['英国', '大英帝国', '大不列颠']],
    ['法属', ['法国', '法兰西', '法兰西王国']],
    ['荷属', ['荷兰', '荷兰王国']],
    ['比属', ['比利时']],
    ['葡属', ['葡萄牙', '葡萄牙王国']],
    ['西属', ['西班牙', '西班牙王国']],
    ['美属', ['美国']],
    ['澳属', ['澳大利亚']]
  ];
  function ownerColor(colors, aliases) {
    for (var i = 0; i < aliases.length; i++) if (colors[aliases[i]]) return colors[aliases[i]];
    return null;
  }
  function bindColonies(colors) {
    COLONY_OWNER.forEach(function (entry) {
      var prefix = entry[0], aliases = entry[1];
      var base = null;
      for (var a = 0; a < aliases.length; a++) if (colors[aliases[a]]) { base = colors[aliases[a]]; break; }
      if (!base) return;
      var members = Object.keys(colors).filter(function (n) { return n.indexOf(prefix) === 0; });
      members.forEach(function (n, i) {
        var dl = (i % 2 ? -7 : 6);
        colors[n] = [base[0], base[1], Math.max(22, Math.min(62, base[2] + dl))];
      });
    });
    var special = [['西南非(南非委任)', ['南非']], ['新西兰领地', ['新西兰']]];
    special.forEach(function (entry) {
      var base = ownerColor(colors, entry[1]);
      if (base && colors[entry[0]]) {
        colors[entry[0]] = [base[0], base[1], Math.max(22, Math.min(62, base[2] - 7))];
      }
    });
  }

  function buildHistColors() {
    HIST_COLORS = {};
    var groups = {}, seen = {};
    function take(rs) {
      rs.forEach(function (r) {
        if (seen[r.n]) return;
        seen[r.n] = 1;
        (groups[r.g] = groups[r.g] || []).push(r.n);
      });
    }
    Object.keys(window.CHist || {}).forEach(function (c) { take(window.CHist[c].regions); });
    Object.keys(window.CReal || {}).forEach(function (c) { take(window.CReal[c].regions); });
    Object.keys(CUSTOM_C).forEach(function (c) { take(CUSTOM_C[c].regions); });
    Object.keys(groups).forEach(function (g) {
      var pal = (groupByKey[g] || GROUPS[0]).hsl;
      familyColors(groups[g].sort(), pal, HIST_COLORS, []);
    });
    bindColonies(HIST_COLORS);
  }

  // 现代政区图有 170 多个政权，同组内要拉开明暗，否则相邻两国一个色
  var REAL_COLORS = {};
  function buildRealColors() {
    REAL_COLORS = {};
    var groups = {}, seen = {};
    Object.keys(window.CReal || {}).forEach(function (c) {
      window.CReal[c].regions.forEach(function (r) {
        if (seen[r.n]) return;
        seen[r.n] = 1;
        (groups[r.g] = groups[r.g] || []).push(r.n);
      });
    });
    Object.keys(groups).forEach(function (g) {
      var pal = (groupByKey[g] || GROUPS[0]).hsl;
      familyColors(groups[g].sort(), pal, REAL_COLORS, []);
    });
    bindColonies(REAL_COLORS);
  }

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
  var state = { c: 21, id: 0, hover: 0 };
  var pendingR = '';

  function cellAt(lon, lat) {
    var x = Math.floor((lon - LON0) / CELL);
    var y = Math.floor((LAT0 - lat) / CELL);
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return 0;
    var v = ids[y * COLS + x];
    return (!GEO && v === VOID) ? 0 : v;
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
        if (GEO) {
          // 地貌图：平涂灰度，不加浮雕，免得跟半透明的底色打架
          if (!id) {
            var gn = ((x * 7 + y * 13) % 11 === 0) ? 2 : 0;
            d[p] = 7 + gn; d[p + 1] = 13 + gn; d[p + 2] = 19 + gn; d[p + 3] = 255;
          } else if (id === GEO_VOID) {
            d[p] = 34; d[p + 1] = 36; d[p + 2] = 37; d[p + 3] = 255;
          } else {
            var gc = COLORS[id] || [92, 92, 92];
            d[p] = gc[0]; d[p + 1] = gc[1]; d[p + 2] = gc[2]; d[p + 3] = 255;
          }
          continue;
        }
        if (id === VOID) {
          // 陆地，但这一世纪还没有国家：压暗的石板色，与海区分开
          var m = ((x * 7 + y * 13) % 11 === 0) ? 3 : 0;
          d[p] = 30 + m; d[p + 1] = 33 + m; d[p + 2] = 34 + m; d[p + 3] = 255;
          continue;
        }
        if (!id) {
          // 海：极轻的颗粒，避免大片死黑
          var n = ((x * 7 + y * 13) % 11 === 0) ? 2 : 0;
          d[p] = 7 + n; d[p + 1] = 13 + n; d[p + 2] = 19 + n; d[p + 3] = 255;
          continue;
        }
        var col = COLORS[id] || [120, 120, 120];
        var r = col[0], g = col[1], b = col[2];
        // 上缘受光、下缘背光，像一块块压出来的浮雕
        if (y > 0 && edgeAt(i - COLS)) { r += 13; g += 12; b += 10; }
        if (y < ROWS - 1 && edgeAt(i + COLS)) { r -= 15; g -= 14; b -= 12; }
        if (x > 0 && edgeAt(i - 1)) { r += 6; g += 6; b += 5; }
        if (x < COLS - 1 && edgeAt(i + 1)) { r -= 7; g -= 7; b -= 6; }
        var dither = ((x * 31 + y * 17) % 5) - 2;
        d[p] = clamp(r + dither); d[p + 1] = clamp(g + dither); d[p + 2] = clamp(b + dither); d[p + 3] = 255;
      }
    }
    baseCtx.putImageData(img, 0, 0);
  }

  function clamp(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

  // 海与"无国之陆地"都算边界，好让国家的轮廓浮起来
  function edgeAt(i) {
    var v = ids[i];
    return v === 0 || v === VOID;
  }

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

    if (GEO) { drawGeoMap(); return; }

    if (!hasMap()) { drawBlank(); return; }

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

    drawMarks(ox, oy, s);
    drawLabels(ox, oy, s);
    scaleRead.textContent = (CELL * 111.32 / s).toFixed(s > 4 ? 1 : 0).replace(/^0\./, '.') + ' km / px';
  }

  // 无图的世纪：只铺海色与经纬网，中间写一行说明，免得看成加载失败
  function drawBlank() {
    var w = view.w, h = view.h;
    ctx.fillStyle = '#060c12';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.strokeStyle = 'rgba(232,226,212,0.05)';
    ctx.lineWidth = 1;
    var step = Math.max(56, Math.round(w / 14));
    for (var x = step; x < w; x += step) {
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, h); ctx.stroke();
    }
    for (var y = step; y < h; y += step) {
      ctx.beginPath(); ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5); ctx.stroke();
    }
    ctx.restore();

    var line1, line2;
    if (MODE === 'C') {
      line1 = 'C ' + cYear(state.c) + ' 世纪 · 图版未开';
      line2 = isDiverged(state.c)
        ? 'C 时空自 C 22 世纪（即 15 世纪）起与真实时空分岔，此后的图尚未绘制'
        : '这一世纪的图尚未绘制';
    } else {
      line1 = centName(state.c) + ' · 图版未开';
      line2 = state.c >= C_DIVERGE
        ? '真实时空的这一世纪尚无图版'
        : '已绘：前 21 — 前 1 世纪、1 — 20 世纪';
    }

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(201,160,90,0.72)';
    ctx.font = '13px "SFMono-Regular", Consolas, monospace';
    ctx.fillText(line1, w / 2, h / 2 - 12);
    ctx.fillStyle = 'rgba(226,217,198,0.42)';
    ctx.font = '11.5px "SFMono-Regular", Consolas, monospace';
    ctx.fillText(line2, w / 2, h / 2 + 12);
    ctx.restore();

    scaleRead.textContent = '—';
  }

  // 地理图：灰度地貌区块 + 蓝色河流 + ^ 山脉 / . 沙漠 + 稀疏地名
  function drawGeoMap() {
    var s = view.s, ox = view.ox, oy = view.oy;
    ctx.drawImage(base, 0, 0, COLS, ROWS, ox, oy, COLS * s, ROWS * s);

    if (borderPath) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(s, s);
      ctx.lineWidth = 1 / s;
      ctx.strokeStyle = 'rgba(8, 12, 16,0.34)';
      ctx.stroke(borderPath);
      ctx.restore();
    }

    if (state.hover && state.hover !== state.id) drawOverlay(state.hover, 0.16, 0.5);
    if (state.id) drawOverlay(state.id, 0.22, 0.9);

    // 经纬网
    ctx.save();
    ctx.strokeStyle = 'rgba(232,226,212,0.05)';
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

    // 河流
    if (window.CGeo && window.CGeo.rivers) {
      ctx.save();
      ctx.strokeStyle = 'rgba(86,150,204,0.92)';
      ctx.lineWidth = Math.max(1, Math.min(2.2, s * 0.42));
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      window.CGeo.rivers.forEach(function (rv) {
        rv.p.forEach(function (pts) {
          ctx.beginPath();
          for (var k = 0; k < pts.length; k++) {
            var px = ox + (pts[k][0] - LON0) / CELL * s;
            var py = oy + (LAT0 - pts[k][1]) / CELL * s;
            if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
          }
          ctx.stroke();
        });
      });
      ctx.restore();
    }

    // 海域标注：大洋大一号，海与湾小一号，放在水面中央
    if (GEO && GEO.seas && GEO.seas.length) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if ('letterSpacing' in ctx) ctx.letterSpacing = '1.5px';
      GEO.seas.forEach(function (se) {
        var big = se.k === 'o';
        var fs = Math.max(8, Math.round((big ? 9.5 : 7) + s * (big ? 3.4 : 2.1)));
        var x = ox + (se.lon - LON0) / CELL * s;
        var y = oy + (LAT0 - se.lat) / CELL * s;
        if (x < ox - 40 || x > ox + COLS * s + 40 || y < oy - 20 || y > oy + ROWS * s + 20) return;
        ctx.font = fs + 'px "Songti SC","SimSun","Times New Roman",serif';
        ctx.fillStyle = 'rgba(6,11,17,0.62)';
        ctx.fillText(se.n, x + 1, y + 1);
        ctx.fillStyle = big ? 'rgba(140,182,216,0.62)' : 'rgba(146,184,214,0.72)';
        ctx.fillText(se.n, x, y);
      });
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      ctx.restore();
    }

    // 山脉 ^ / 沙漠 .
    if (s >= 1.2) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = Math.max(7, Math.min(11, s * 1.5)) + 'px "SFMono-Regular", Consolas, monospace';
      var ST = s < 2.5 ? 4 : 2;
      for (var y = 1; y < ROWS - 1; y += ST) {
        for (var x = 1; x < COLS - 1; x += ST) {
          var id = ids[y * COLS + x];
          if (!id || id === GEO_VOID) continue;
          var cat = byId[id] && byId[id].cat;
          if (cat !== 'm' && cat !== 'd') continue;
          if ((Math.floor(x / ST) * 7 + Math.floor(y / ST) * 13) % 3) continue;
          var mx = ox + (x + 0.5) * s, my = oy + (y + 0.7) * s;
          if (mx < ox - 8 || my < oy - 8 || mx > ox + COLS * s + 8 || my > oy + ROWS * s + 8) continue;
          ctx.fillStyle = cat === 'm' ? 'rgba(236,236,236,0.66)' : 'rgba(216,205,174,0.72)';
          ctx.fillText(cat === 'm' ? '^' : '.', mx, my);
        }
      }
      ctx.restore();
    }

    // 地名：只标放得开的大块
    ctx.save();
    ctx.font = '10.5px "SFMono-Regular", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    REGIONS.slice().sort(function (a, b) { return b.cells - a.cells; }).forEach(function (r) {
      var px = r.cells * s * s;
      if (px < 1500 && r.id !== state.id) return;
      var x = ox + (r.lon - LON0) / CELL * s;
      var y = oy + (LAT0 - r.lat) / CELL * s;
      if (x < ox || x > ox + COLS * s || y < oy || y > oy + ROWS * s) return;
      var w = ctx.measureText(r.name).width;
      ctx.fillStyle = 'rgba(6,9,13,0.62)';
      ctx.fillText(r.name, x + 0.8, y + 0.8);
      ctx.fillStyle = 'rgba(238,232,218,0.88)';
      ctx.fillText(r.name, x, y);
    });
    ctx.restore();

    scaleRead.textContent = (CELL * 111.32 / s).toFixed(s > 4 ? 1 : 0).replace(/^0\./, '.') + ' km / px';
  }

  function drawLabels(ox, oy, s) {
    var budget = [];
    var mk0 = mapKey();
    var hist = mk0.indexOf('hist:') === 0;
    var real = mk0.indexOf('real:') === 0;
    ctx.font = (hist ? '10px ' : (real ? '10.5px ' : '11px ')) + '"SFMono-Regular", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var cand = [];
    REGIONS.forEach(function (r) {
      if (r.name.length > 6) return;
      cand.push(r);
    });
    cand.sort(function (a, b) { return b.cells - a.cells; });
    var minPx = mapKey().indexOf('hist:') === 0 ? 150 : (real ? 120 : 1400);
    var DY = (hist || real) ? [-9, 0, 9, -18, 18] : [0, -9, 9];
    var DX = (hist || real) ? [0, -14, 14] : [0];
    for (var i = 0; i < cand.length; i++) {
      var r = cand[i];
      var isFocus = (r.id === state.id || r.id === state.hover);
      var px = (r.cells * s * s);
      if (!isFocus && px < minPx) continue;
      var x = ox + (r.lon - LON0) / CELL * s;
      var y0 = oy + (LAT0 - r.lat) / CELL * s;
      if (x < ox - 30 || x > ox + COLS * s + 30 || y0 < oy || y0 > oy + ROWS * s) continue;
      var w = ctx.measureText(r.name).width;
      var box = null, y = y0, lx = x;
      for (var dxi = 0; dxi < DX.length && !box; dxi++) {
        for (var k = 0; k < DY.length; k++) {
          var cand2 = {
            x: x + DX[dxi] - w / 2 - 3,
            y: y0 + DY[k] - 7,
            w: w + 6, h: 14
          };
          var hit2 = budget.some(function (b) {
            return !(cand2.x + cand2.w < b.x || cand2.x > b.x + b.w || cand2.y + cand2.h < b.y || cand2.y > b.y + b.h);
          });
          if (!hit2) { box = cand2; y = y0 + DY[k]; lx = x + DX[dxi]; break; }
        }
      }
      if (!box) {
        if (!isFocus) continue;
        box = { x: x - w / 2 - 3, y: y0 - 7, w: w + 6, h: 14 };
      }
      budget.push(box);
      ctx.fillStyle = 'rgba(6,9,13,0.62)';
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.fillStyle = isFocus ? '#f6e7c8' : 'rgba(240,234,220,0.86)';
      ctx.fillText(r.name, lx, y);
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
    var v = ids[y * COLS + x];
    return v === VOID ? 0 : v;
  }

  var drag = null;

  canvas.addEventListener('pointerdown', function (e) {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, ox: view.ox, oy: view.oy, moved: false };
  });

  canvas.addEventListener('pointermove', function (e) {
    var rect = canvas.getBoundingClientRect();
    var px = e.clientX - rect.left, py = e.clientY - rect.top;
    if (!hasMap()) {
      if (state.hover) { state.hover = 0; requestDraw(); }
      tip.classList.remove('on');
      canvas.classList.remove('pointing');
      return;
    }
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
    if (wasDrag || !hasMap()) return;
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
    if (!hasMap()) return;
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
    if (isDiverged(c)) return [];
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
    var inC = MODE === 'C';
    document.getElementById('cName').textContent = inC ? 'C ' + cYear(c) + ' 世纪' : centName(c);
    document.getElementById('cRange').textContent = inC
      ? centRange(c) + ' · 即 ' + centName(c)
      : centRange(c);
    document.getElementById('cEra').textContent = isDiverged(c) ? era.name + ' · 分岔' : era.name;
    document.getElementById('cEpoch').textContent = inC ? 'C' : (c < 0 ? 'BC' : 'AD');

    var list = eventsOfCentury(c);
    var ul = document.getElementById('events');
    ul.innerHTML = '';
    document.getElementById('cCount').textContent = list.length;
    if (!list.length) {
      var ph = document.createElement('li');
      ph.className = 'ph';
      ph.textContent = isDiverged(c)
        ? 'C 时空自 C 22 世纪（即 15 世纪）起与真实时空分岔，这一世纪的内容留空。'
        : '这一世纪还没有录入纪事。';
      ul.appendChild(ph);
    }
    list.forEach(function (ev) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = ev.region.name;
      btn.addEventListener('click', function () {
        select(ev.region.id);
        if (hasMap()) flyTo(ev.region);
      });
      var span = document.createElement('span');
      span.textContent = (inC ? 'C ' + cYear(ev.c) + ' 世纪 · ' : '') + ev.text;
      li.appendChild(btn);
      li.appendChild(span);
      ul.appendChild(li);
    });

    var idx = ERAS.indexOf(era);
    wash.style.backgroundColor = WASH[idx];
    // 历史世纪大片留白，铜色蒙版会把石板色染成脏棕，压深一些
    var histNow = mapKey().indexOf('hist:') === 0;
    wash.style.opacity = histNow ? '0.14' : '0.34';
    document.getElementById('plateNote').hidden = !histNow;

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
        '<dt>提示</dt><dd>' + (GEO
          ? '地理图独立于时间线：悬停看区块，点击选中，右侧看类别与面积；改名与划区在 map-editor.html 里做。'
          : (hasMap()
            ? '在地图上悬停看区域，点击选中；也可以点下面的索引或纪事。'
            : '这一世纪没有图。按 C 切到 C 时空、跳到 21 世纪可看区域图，或直接点下面的索引。')) + '</dd>' +
        '<dt>总数</dt><dd>' + REGIONS.length + ' 个' + (GEO ? '地貌区块 · 六类全陆覆盖' : '区域 · ' + CENTURIES.length + ' 个世纪刻度') + '</dd>';
      ul.innerHTML = '<li class="ph">选中一个区域，这里会列出它的全部纪事。</li>';
      axis.innerHTML = '';
      document.getElementById('rCount').textContent = '0';
      return;
    }

    var r = byId[state.id];
    if (GEO) {
      card.classList.remove('idle');
      nameEl.classList.remove('empty');
      nameEl.textContent = r.name;
      mark.textContent = r.cat ? r.cat.toUpperCase() : '—';
      facts.innerHTML =
        (r.full ? '<dt>备注</dt><dd>' + r.full + '</dd>' : '') +
        '<dt>类别</dt><dd><span class="swatch" style="background:rgb(' +
        (COLORS[r.id] || [120, 120, 120]).join(',') + ')"></span>' + (GEO_CATS[r.cat] || '未分类') + '</dd>' +
        '<dt>面积</dt><dd>' + fmtArea(r.km2) + '</dd>' +
        '<dt>格数</dt><dd>' + r.cells + ' 格 · 中心 ' + r.lon + '°, ' + r.lat + '°</dd>' +
        '<dt>说明</dt><dd>地理图独立于所有时间线，供 C 时空重新命名与划区使用。</dd>';
      document.getElementById('rCount').textContent = '0';
      axis.innerHTML = '';
      ul.innerHTML = '<li class="ph">地理图没有纪事；名称、类别与灰度在 map-editor.html 里改。</li>';
      return;
    }
    var g = groupByKey[r.group] || GROUPS[0];
    card.classList.remove('idle');
    nameEl.classList.remove('empty');
    nameEl.textContent = r.name;
    mark.textContent = g.k;
    var evs = eventsOfRegion(r.id);
    var mk = mapKey();
    facts.innerHTML =
      '<dt>构成</dt><dd>' + r.full + '</dd>' +
      (r.seat ? '<dt>都城</dt><dd>' + r.seat + '</dd>' : '') +
      '<dt>面积</dt><dd>' + fmtArea(r.km2) + '</dd>' +
      '<dt>洲组</dt><dd><span class="swatch" style="background:' +
      'rgb(' + COLORS[r.id].join(',') + ')"></span>' + g.label + '</dd>' +
      (mk.indexOf('hist:') === 0
        ? '<dt>图版</dt><dd>' + centName(state.c) + ' · 示意疆域</dd>'
        : (mk.indexOf('real:') === 0
          ? '<dt>图版</dt><dd>' + (state.c === 21 ? '当代政区' : '1945 年前后 · 政区示意') + '</dd>'
          : (hasMap() ? '' : '<dt>图版</dt><dd>本世纪无图；已绘：前 21 — 前 1、1 — 20 世纪与当代政区</dd>')));
    document.getElementById('rCount').textContent = evs.length;

    axis.innerHTML = '';
    CENTURIES.forEach(function (cc) {
      var i = document.createElement('i');
      i.title = tickName(cc);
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
      btn.textContent = MODE === 'C' ? 'C ' + cYear(e.c) + '世' : centLabel(e.c) + '世';
      btn.addEventListener('click', function () { setCentury(e.c); });
      var span = document.createElement('span');
      span.textContent = e.t;
      li.appendChild(btn);
      li.appendChild(span);
      ul.appendChild(li);
    });
  }

  function setCentury(c) {
    if (GEO) return;
    if (CENTURIES.indexOf(c) < 0) return;
    state.c = c;
    ensureMap();
    renderCentury();
    renderIndexState();
    syncHash();
    requestDraw();
  }

  // ── 换图：同一个世纪可能从"现代图"跳到"历史图"，也可能什么都没有
  var currentKey = '';
  function applyTable(h, real) {
    ids = decodeRLE(h.rle);
    REGIONS = h.regions.map(function (r) {
      return {
        id: r.id, key: r.n, name: r.n, full: r.f, seat: r.s, group: r.g,
        lon: r.lon, lat: r.lat, cells: r.cells, km2: r.km2, alias: r.a || []
      };
    });
    indexRegions();
    if (real) {
      // 纪事是按现代 109 区的名字录的：把每个现代区域落到它所在的那个国家上，
      // 这样"河北""塞北""亚平宁"这些老 key 在政区图里也能点到、能看到纪事
      var seenKey = {};
      REGIONS.forEach(function (r) { seenKey[r.name] = 1; });
      MODERN.regions.forEach(function (m) {
        var x = Math.floor((m.lon - LON0) / CELL);
        var y = Math.floor((LAT0 - m.lat) / CELL);
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return;
        var r = byId[ids[y * COLS + x]];
        if (!r || seenKey[m.key] || seenKey[m.name]) return;
        r.alias = r.alias || [];
        r.alias.push(m.key);
        if (m.name !== m.key) r.alias.push(m.name);
        seenKey[m.key] = 1;
      });
      indexRegions();
    }
    var palette;
    if (real) {
      if (!Object.keys(REAL_COLORS).length) buildRealColors();
      palette = REAL_COLORS;
    } else {
      if (!Object.keys(HIST_COLORS).length) buildHistColors();
      palette = HIST_COLORS;
    }
    COLORS = {};
    REGIONS.forEach(function (r) {
      var c = palette[r.name] || [200, 18, 45];
      COLORS[r.id] = hsl2rgb(c[0], c[1], c[2]);
    });
  }

  function applyHistorical(c) { applyTable(window.CHist[String(c)], false); }
  function applyReal(c) { applyTable(window.CReal[String(c)], true); }

  function ensureMap() {
    var key = mapKey();
    if (key === currentKey) return;
    currentKey = key;
    state.hover = 0;
    if (key === 'geo') {
      ids = GEO.ids; REGIONS = GEO.regions; indexRegions();
      COLORS = {};
      REGIONS.forEach(function (r) { COLORS[r.id] = geoRgb(r); });
    } else if (key === 'modern') {
      ids = MODERN.ids; REGIONS = MODERN.regions; indexRegions(); buildColors();
    } else if (key === 'blank') {
      ids = new Uint8Array(COLS * ROWS); REGIONS = []; indexRegions(); buildColors();
    } else if (key.indexOf('real:') === 0) {
      applyReal(+key.slice(5));
    } else if (key.indexOf('c:') === 0) {
      applyTable(CUSTOM_C[key.slice(2)], false);
    } else {
      applyHistorical(+key.slice(5));
    }
    var ov = COLOR_OVERRIDES[key];
    if (ov) Object.keys(ov).forEach(function (id) {
      var rgb = hexRgb(ov[id]);
      if (rgb) COLORS[+id] = rgb;
    });
    if (state.id && !byId[state.id]) state.id = 0;
    paintBase();
    buildBorders();
    buildIndex();
    renderRegion();
    requestDraw();
  }

  // ── 时间轴
  function buildTimeline() {
    var axis = document.getElementById('tlAxis');
    var eras = document.getElementById('tlEras');
    axis.innerHTML = '';
    eras.innerHTML = '';

    ERAS.forEach(function (e) {
      var from = Math.max(0, CENTURIES.indexOf(e.from));
      var to = CENTURIES.indexOf(e.to);
      var span = document.createElement('span');
      span.style.gridColumn = (from + 1) + ' / ' + (to + 2);
      span.textContent = e.name;
      if (MODE === 'C' && e.to >= C_DIVERGE) span.className = 'dim';
      eras.appendChild(span);
    });

    CENTURIES.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      var lab = tickLabel(c);
      b.className = 'tick' +
        (MODE === 'C' ? (cYear(c) % 10 === 0 ? ' major' : '') : (c % 10 === 1 || c === 1 || c === -21 ? ' major' : '')) +
        (MODE === 'C' && cYear(c) === 0 ? ' pivot' : '') +
        (isDiverged(c) ? ' void' : '');
      b.dataset.c = c;
      b.setAttribute('aria-label', tickName(c));
      var s = document.createElement('span');
      s.className = 'lab';
      s.textContent = lab;
      b.appendChild(s);
      b.addEventListener('click', function () { setCentury(c); });
      axis.appendChild(b);
    });
  }

  function syncModeUI() {
    var btn = document.getElementById('modeBtn');
    btn.classList.toggle('on', MODE === 'C');
    btn.setAttribute('aria-pressed', MODE === 'C' ? 'true' : 'false');
    document.getElementById('tlMode').textContent = MODE === 'C'
      ? 'C 时空 · 共和元年（前 841 年）为 0'
      : '真实时空';
    document.body.classList.toggle('mode-c', MODE === 'C');
  }

  function setMode(m) {
    if (GEO) return;
    if (m === MODE) return;
    MODE = m;
    syncModeUI();
    ensureMap();
    buildTimeline();
    renderCentury();
    renderRegion();
    renderIndexState();
    syncHash();
    requestDraw();
  }

  // 地理图：没有世纪、没有时空切换，页眉与图版说明一起换掉
  function geoBoot() {
    var tl = document.querySelector('.timeline');
    if (tl) tl.style.display = 'none';
    var cc = document.querySelector('.century-card');
    if (cc) cc.style.display = 'none';
    if (wash) wash.style.opacity = '0';
    var meta = document.querySelector('.top-meta');
    if (meta) {
      meta.innerHTML = '<span><b id="mRegions">' + REGIONS.length + '</b> 个地貌区块</span>' +
        '<span class="sep">/</span><span><b>' + ((window.CGeo && window.CGeo.rivers) ? window.CGeo.rivers.length : 0) + '</b> 条主要河流</span>' +
        '<span class="sep">/</span><span class="dim">独立图版 · 不进时间线</span>';
    }
    var plate = document.querySelector('.plate-name');
    if (plate) plate.textContent = 'ORBIS TERRAE · 地貌本';
    var note = document.getElementById('plateNote');
    if (note) {
      note.hidden = false;
      note.textContent = GEO.slot === 'c' ? 'C 地理地图 · 供 C 时空重新命名' : '山脉 ^ · 沙漠 . · 河流为蓝线，六类地貌全覆盖';
    }
    var em = document.querySelector('.brand-text em');
    if (em) em.textContent = GEO.slot === 'c' ? 'C 地理地图 · 像素地貌' : '世界地貌图 · 像素地理';
    document.title = 'Chistory · ' + (GEO.slot === 'c' ? 'C 地理地图' : '世界地貌图');
  }

  // ── 区域索引
  function buildIndex() {
    var body = document.getElementById('indexBody');
    body.innerHTML = '';
    if (GEO) {
      // 地理图按地貌类别分组
      [['m', '#8a8a8a'], ['p', '#767676'], ['b', '#5e5e5e'], ['d', '#828282'],
       ['l', '#6c6c6c'], ['r', '#5a5a5a']].forEach(function (kv) {
        var regs = REGIONS.filter(function (r) { return r.cat === kv[0]; });
        if (!regs.length) return;
        var sec = document.createElement('section');
        sec.className = 'group';
        sec.style.setProperty('--gc', kv[1]);
        var h = document.createElement('h3');
        h.textContent = GEO_CATS[kv[0]] + ' · ' + regs.length;
        var chips = document.createElement('div');
        chips.className = 'chips';
        regs.slice().sort(function (a, b) { return b.cells - a.cells; }).forEach(function (r) {
          var chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'chip';
          chip.dataset.id = r.id;
          chip.dataset.text = (r.name + ' ' + r.full + ' ' + (GEO_CATS[r.cat] || '')).toLowerCase();
          chip.innerHTML = r.name + '<em>' + r.cells + ' 格</em>';
          chip.addEventListener('click', function () { select(r.id); flyTo(r); });
          chips.appendChild(chip);
        });
        sec.appendChild(h);
        sec.appendChild(chips);
        body.appendChild(sec);
      });
      document.getElementById('mRegions').textContent = REGIONS.length;
      return;
    }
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

  // ── 时空切换
  document.getElementById('modeBtn').addEventListener('click', function () {
    setMode(MODE === 'C' ? 'R' : 'C');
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
    } else if (e.key === 'c' || e.key === 'C') {
      e.preventDefault();
      document.getElementById('modeBtn').click();
    } else if (e.key === 'Escape') {
      select(0);
    }
  });

  // ── 地址栏状态
  function syncHash() {
    if (GEO) {
      var gp = ['m=G', 'c=' + GEO.slot];
      if (state.id && byId[state.id]) gp.push('r=' + encodeURIComponent(byId[state.id].key));
      history.replaceState(null, '', '#' + gp.join('&'));
      return;
    }
    var parts = ['m=' + MODE, 'c=' + state.c];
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
    if (m.m === 'R' || m.m === 'C') MODE = m.m;
    if (m.c) {
      var c = Number(m.c);
      if (CENTURIES.indexOf(c) >= 0) state.c = c;
    }
    if (m.r) {
      if (lookup[m.r]) state.id = lookup[m.r].id;
      else pendingR = m.r;
    }
  }

  // ── 启动
  function boot() {
    readHash();
    if (GEO) geoBoot();
    syncModeUI();
    buildTimeline();
    layout();
    ensureMap();
    if (pendingR) {
      if (lookup[pendingR]) state.id = lookup[pendingR].id;
      pendingR = '';
      renderRegion();
    }
    view.ox = (view.w - COLS * view.s) / 2;
    view.oy = (view.h - ROWS * view.s) / 2;
    clampPan();
    renderCentury();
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
