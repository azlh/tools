/* 自由装配台：19 种粒子都能拖进来，按真实规则结合、衰变、聚合 */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };

  /* ---------- 粒子登记表（电荷以 e 为单位，质量 MeV） ---------- */
  var P = {
    u:  { n: '上夸克', s: 'u', q: 2 / 3, m: 2.16, c: '#e0533f', k: 'q', gen: 1 },
    d:  { n: '下夸克', s: 'd', q: -1 / 3, m: 4.67, c: '#4a72c4', k: 'q', gen: 1 },
    c:  { n: '粲夸克', s: 'c', q: 2 / 3, m: 1270, c: '#dd4a37', k: 'q', gen: 2 },
    s:  { n: '奇夸克', s: 's', q: -1 / 3, m: 93.4, c: '#4a72c4', k: 'q', gen: 2 },
    t:  { n: '顶夸克', s: 't', q: 2 / 3, m: 172700, c: '#9d2618', k: 'q', gen: 3 },
    b:  { n: '底夸克', s: 'b', q: -1 / 3, m: 4180, c: '#1f438c', k: 'q', gen: 3 },
    e:  { n: '电子', s: 'e⁻', q: -1, m: 0.511, c: '#2f8f6a', k: 'l' },
    ep: { n: '正电子', s: 'e⁺', q: 1, m: 0.511, c: '#2f8f6a', k: 'l' },
    ve: { n: '电子中微子', s: 'νe', q: 0, m: 0, c: '#176a4c', k: 'l', hollow: 1 },
    vb: { n: '反中微子', s: 'ν̄e', q: 0, m: 0, c: '#176a4c', k: 'l', hollow: 1 },
    mu: { n: 'μ 子', s: 'μ⁻', q: -1, m: 105.7, c: '#2f8f6a', k: 'l' },
    vm: { n: 'μ 中微子', s: 'νμ', q: 0, m: 0, c: '#176a4c', k: 'l', hollow: 1 },
    tau:{ n: 'τ 子', s: 'τ⁻', q: -1, m: 1776.9, c: '#2f8f6a', k: 'l' },
    vt: { n: 'τ 中微子', s: 'ντ', q: 0, m: 0, c: '#176a4c', k: 'l', hollow: 1 },

    g:  { n: '胶子', s: 'g', q: 0, m: 0, c: '#e7a526', k: 'b' },
    gm: { n: '光子', s: 'γ', q: 0, m: 0, c: '#ffdc85', k: 'b', lt: 1 },
    w:  { n: 'W 玻色子', s: 'W±', q: 0, m: 80377, c: '#e7a526', k: 'b' },
    z:  { n: 'Z 玻色子', s: 'Z⁰', q: 0, m: 91188, c: '#ab6f15', k: 'b' },
    h:  { n: '希格斯玻色子', s: 'H', q: 0, m: 125200, c: '#ab6f15', k: 'b' },

    p:  { n: '质子', s: 'p', q: 1, m: 938.27, c: '#8b98ab', k: 'h' },
    n:  { n: '中子', s: 'n', q: 0, m: 939.57, c: '#6d7787', k: 'h' },

    /* 装配过程中才会出现的产物 */
    pi0:{ n: 'π⁰ 介子', s: 'π⁰', q: 0, m: 135.0, c: '#c98a5b', k: 'h' },
    pip:{ n: 'π⁺ 介子', s: 'π⁺', q: 1, m: 139.6, c: '#c98a5b', k: 'h' },
    pim:{ n: 'π⁻ 介子', s: 'π⁻', q: -1, m: 139.6, c: '#c98a5b', k: 'h' },
    glue:{ n: '胶球 f₀(1710)', s: 'f₀', q: 0, m: 1710, c: '#b8860b', k: 'h' },
    dpp:{ n: 'Δ⁺⁺ 共振态', s: 'Δ⁺⁺', q: 2, m: 1232, c: '#8b98ab', k: 'h' },
    dmm:{ n: 'Δ⁻ 共振态', s: 'Δ⁻', q: -1, m: 1232, c: '#8b98ab', k: 'h' },
    lam:{ n: 'Λ⁰ 超子', s: 'Λ⁰', q: 0, m: 1115.7, c: '#8b98ab', k: 'h' },
    sigp:{ n: 'Σ⁺ 超子', s: 'Σ⁺', q: 1, m: 1189.4, c: '#8b98ab', k: 'h' },
    sigm:{ n: 'Σ⁻ 超子', s: 'Σ⁻', q: -1, m: 1197.4, c: '#8b98ab', k: 'h' },
    xi0:{ n: 'Ξ⁰ 超子', s: 'Ξ⁰', q: 0, m: 1314.9, c: '#8b98ab', k: 'h' },
    xim:{ n: 'Ξ⁻ 超子', s: 'Ξ⁻', q: -1, m: 1321.7, c: '#8b98ab', k: 'h' },
    om:{ n: 'Ω⁻ 超子', s: 'Ω⁻', q: -1, m: 1672.5, c: '#8b98ab', k: 'h' }
  };

  var PALETTE = ['u', 'd', 'c', 's', 't', 'b',
    'e', 've', 'mu', 'vm', 'tau', 'vt',
    'gm', 'g', 'w', 'z', 'h', 'p', 'n'];

  /* ---------- 重子表：按夸克组合查（排序后的字母） ---------- */
  var BARYON = {
    'duu': { k: 'p', s: 'p', n: '质子', m: 938.27 },
    'ddu': { k: 'n', s: 'n', n: '中子', m: 939.57 },
    'uuu': { k: 'dpp', s: 'Δ⁺⁺', n: 'Δ⁺⁺ 共振态', m: 1232 },
    'ddd': { k: 'dmm', s: 'Δ⁻', n: 'Δ⁻ 共振态', m: 1232 },
    'suu': { k: 'sigp', s: 'Σ⁺', n: 'Σ⁺ 超子', m: 1189.4 },
    'dsu': { k: 'lam', s: 'Λ⁰', n: 'Λ⁰ 超子', m: 1115.7 },
    'dds': { k: 'sigm', s: 'Σ⁻', n: 'Σ⁻ 超子', m: 1197.4 },
    'ssu': { k: 'xi0', s: 'Ξ⁰', n: 'Ξ⁰ 超子', m: 1314.9 },
    'dss': { k: 'xim', s: 'Ξ⁻', n: 'Ξ⁻ 超子', m: 1321.7 },
    'sss': { k: 'om', s: 'Ω⁻', n: 'Ω⁻ 超子', m: 1672.5 },
    'ssc': { k: 'oc0', s: 'Ωc⁰', n: 'Ωc⁰（粲超子）', m: 2695.2 },
    'csu': { k: 'xc+', s: 'Ξc⁺', n: 'Ξc⁺（粲超子）', m: 2467.9 },
    'cds': { k: 'xc0', s: 'Ξc⁰', n: 'Ξc⁰（粲超子）', m: 2470.9 },
    'ccu': { k: 'xcc+', s: 'Ξcc⁺⁺', n: 'Ξcc⁺⁺（双粲重子）', m: 3621.6 },
    'ccd': { k: 'xcc0', s: 'Ξcc⁺', n: 'Ξcc⁺（双粲重子）', m: 3518.1 },
    'ccc': { k: 'occ', s: 'Ωccc', n: 'Ωccc（三粲，理论预测）', m: null },
    'ccs': { k: 'occ+', s: 'Ωcc⁺', n: 'Ωcc⁺（理论预测）', m: null },
    'bdu': { k: 'lb0', s: 'Λb⁰', n: 'Λb⁰（底超子）', m: 5619.6 },
    'bsu': { k: 'xb0', s: 'Ξb⁰', n: 'Ξb⁰（底超子）', m: 5791.9 },
    'bds': { k: 'xb-', s: 'Ξb⁻', n: 'Ξb⁻（底超子）', m: 5797.0 },
    'bss': { k: 'ob-', s: 'Ωb⁻', n: 'Ωb⁻（底超子）', m: 6045.6 },
    'bbu': { k: 'xbb0', s: 'Ξbb⁰', n: 'Ξbb⁰（双底，理论预测）', m: null },
    'bcc': { k: 'xbc', s: 'Ξbc', n: 'Ξbc（理论预测）', m: null }
  };

  /* 短命强子的衰变道（按 key） */
  var DECAY = {
    dpp: { to: ['p', 'pip'], why: '强衰变，只活 5×10⁻²⁴ 秒' },
    dmm: { to: ['n', 'pim'], why: '强衰变，只活 5×10⁻²⁴ 秒' },
    lam: { to: ['p', 'pim'], why: '弱衰变，寿命 2.6×10⁻¹⁰ 秒' },
    sigp: { to: ['p', 'pi0'], why: '强衰变，8×10⁻¹¹ 秒' },
    sigm: { to: ['n', 'pim'], why: '强衰变，1.5×10⁻¹⁰ 秒' },
    xi0: { to: ['lam', 'pi0'], why: '弱衰变，2.9×10⁻¹⁰ 秒' },
    xim: { to: ['lam', 'pim'], why: '弱衰变，1.6×10⁻¹⁰ 秒' },
    om: { to: ['xi0', 'pim'], why: '弱衰变，8.2×10⁻¹¹ 秒' },
    pi0: { to: ['gm', 'gm'], why: '电磁衰变，8.4×10⁻¹⁷ 秒——两个光子' },
    pip: { to: ['mu', 'vm'], why: '弱衰变，2.6×10⁻⁸ 秒' },
    pim: { to: ['mu', 'vb'], why: '弱衰变，2.6×10⁻⁸ 秒' },
    mu: { to: ['e', 'vb', 'vm'], why: '弱衰变，2.2 微秒——μ → e + 反中微子 + 中微子' },
    h: { to: ['gm', 'gm'], why: '寿命 1.6×10⁻²² 秒。主要衰变成底夸克对和 W 对，这里给你看最干净的一条：H → γγ' }
  };

  var NUCLIDE = {
    '1-1': '氕 ¹H', '1-2': '氘 ²H', '1-3': '氚 ³H', '2-3': '氦-3', '2-4': '氦-4',
    '3-6': '锂-6', '3-7': '锂-7', '4-9': '铍-9', '5-11': '硼-11',
    '6-12': '碳-12', '6-13': '碳-13', '6-14': '碳-14', '7-14': '氮-14', '7-15': '氮-15',
    '8-16': '氧-16', '8-17': '氧-17', '8-18': '氧-18', '9-19': '氟-19', '10-20': '氖-20',
    '11-23': '钠-23', '12-24': '镁-24', '13-27': '铝-27', '14-28': '硅-28',
    '15-31': '磷-31', '16-32': '硫-32', '17-35': '氯-35', '18-40': '氩-40',
    '19-39': '钾-39', '20-40': '钙-40', '26-56': '铁-56', '29-63': '铜-63',
    '47-107': '银-107', '53-127': '碘-127', '79-197': '金-197', '82-208': '铅-208',
    '92-235': '铀-235', '92-238': '铀-238'
  };

  /* ---------- 台面状态 ---------- */
  var items = [], uid = 1, logs = [], hint = '', decayBudget = 2;
  var stage = $('#labStage');

  function avoid(x, y) {
    var pt = { x: clamp(x, 12, 88), y: clamp(y, 18, 82) };
    for (var n = 0; n < 14; n++) {
      var clash = false;
      for (var i = 0; i < items.length; i++) {
        if (Math.abs(items[i].x - pt.x) < 15 && Math.abs(items[i].y - pt.y) < 17) { clash = true; break; }
      }
      if (!clash) break;
      pt.x += 17;
      if (pt.x > 84) { pt.x = 16; pt.y = clamp(pt.y + 20, 18, 82); }
    }
    return pt;
  }

  function mk(key, x, y) {
    var d = P[key] || {}, pt = avoid(x, y);
    return {
      id: uid++, key: key, sym: d.s || key, name: d.n || key, q: d.q || 0, m: d.m,
      c: d.c || '#8b98ab', hollow: d.hollow, lt: d.lt, x: pt.x, y: pt.y, fresh: true
    };
  }
  function mkP(key, name, sym, q, m, c, extra) {
    var it = { id: uid++, key: key, sym: sym, name: name, q: q, m: m, c: c || '#8b98ab', x: 50, y: 50, fresh: true };
    if (extra) for (var k in extra) it[k] = extra[k];
    return it;
  }

  function add(key, x, y) {
    if (PALETTE.indexOf(key) < 0) return;
    x = (x == null) ? 32 + Math.random() * 36 : x;
    y = (y == null) ? 28 + Math.random() * 36 : y;
    var it = key === 'w' ? mk('w', clamp(x), clamp(y, 16, 84)) : mk(key, clamp(x), clamp(y, 16, 84));
    if (key === 'w') { it.q = -1; it.sym = 'W⁻'; it.name = 'W⁻ 玻色子'; }
    items.push(it);
    settle();
    render();
  }

  function mkM(sign, x, y) { /* W⁺ / W⁻ */
    var it = mk('w', x, y);
    it.q = sign;
    it.sym = sign > 0 ? 'W⁺' : 'W⁻';
    it.name = (sign > 0 ? 'W⁺' : 'W⁻') + ' 玻色子';
    return it;
  }
  function clamp(v, a, b) { a = a == null ? 8 : a; b = b == null ? 92 : b; return Math.min(b, Math.max(a, v)); }

  function quarks() { return items.filter(function (t) { return P[t.key] && P[t.key].k === 'q'; }); }
  function gluons() { return items.filter(function (t) { return t.key === 'g'; }); }
  function byKey(k) { return items.filter(function (t) { return t.key === k; }); }
  function take(list) { items = items.filter(function (t) { return list.indexOf(t) === -1; }); }
  function mid(list) {
    var x = 0, y = 0;
    list.forEach(function (t) { x += t.x; y += t.y; });
    return { x: clamp(x / list.length), y: clamp(y / list.length, 16, 84) };
  }
  function log(s) { logs.unshift(s); if (logs.length > 4) logs.pop(); }

  /* 把 n 个产物摊开在母粒子周围，避免叠成一坨 */
  function fan(n, at) {
    var pts = [];
    for (var i = 0; i < n; i++) {
      if (n === 1) { pts.push({ x: at.x, y: at.y }); continue; }
      var ang = (n === 2) ? i * Math.PI + 0.15 : (-Math.PI / 2 + i * 2 * Math.PI / n + 0.25);
      pts.push({
        x: clamp(at.x + 16 * Math.cos(ang), 14, 86),
        y: clamp(at.y + 23 * Math.sin(ang), 18, 82)
      });
    }
    return pts;
  }

  /* ---------- 规则 ---------- */
  /* 1. 顶夸克：活不到强子化 */
  function stepTop() {
    var t = byKey('t')[0];
    if (!t) return false;
    var at = mid([t]);
    take([t]);
    var pts = fan(2, at);
    items.push(mk('b', pts[0].x, pts[0].y), mkM(1, pts[1].x, pts[1].y));
    log('<b>t → b + W⁺</b>　顶夸克只活 5×10⁻²⁵ 秒，比强子化还快——它从不“穿衣服”，来不及被别人绑成强子。');
    return true;
  }

  /* 2. 强子化：3 夸克 + 1 胶子 → 重子 */
  function stepHadron() {
    var qs = quarks(), gs = gluons();
    if (qs.length < 3 || gs.length < 1) return false;
    var tri = qs.slice(0, 3), gl = gs[0];
    var keys = tri.map(function (t) { return t.key; }).sort().join('');
    var rec = BARYON[keys];
    var at = mid(tri.concat([gl]));
    take(tri.concat([gl]));
    var sum = tri.reduce(function (a, t) { return a + (P[t.key].m || 0); }, 0);
    var it;
    var ord = tri.map(function (t) { return t.key; }).join(' + ');
    if (rec) {
      it = mkP(rec.k, rec.n, rec.s, tri.reduce(function (a, t) { return a + P[t.key].q; }, 0), rec.m, '#8b98ab',
        { comp: keys, qsum: sum });
      log('<b>' + ord + ' + g → ' + rec.s + '</b>　胶子把三个夸克绑成色单态。' +
        '三个夸克的静质量只占 ' + fmtM(sum) + '，' + rec.s + ' 却有 ' +
        (rec.m != null ? fmtM(rec.m) : '几 GeV（还没被造出来，只有理论预测）') +
        '——<b>差的那部分全是胶子场的能量</b>。');
    } else {
      it = mkP('x', keys.split('').join('') + ' 重子', keys, tri.reduce(function (a, t) { return a + P[t.key].q; }, 0),
        null, '#8b98ab', { comp: keys, qsum: sum });
      log('<b>' + ord + ' + g → ' + keys.split('').join('') + ' 重子</b>　这个三夸克组合理论上是一个重子，' +
        '但实验上还没被确认——重夸克太重，做出来往往来不及稳定就被强衰变拆掉了。');
    }
    var ps = avoid(at.x, at.y); it.x = ps.x; it.y = ps.y;
    items.push(it);
    return true;
  }

  /* 3. 胶球：没有夸克，只有胶子 */
  function stepGlueball() {
    if (quarks().length) return false;
    var gs = gluons();
    if (gs.length < 2) return false;
    var use = gs.length >= 3 ? gs.slice(0, 3) : gs.slice(0, 2);
    var at = mid(use);
    take(use);
    if (use.length === 3) {
      var t3 = mkP('ggg', '三胶子胶球', 'ggg', 0, null, '#b8860b', { glue: 3 });
      var p3 = avoid(at.x, at.y); t3.x = p3.x; t3.y = p3.y; items.push(t3);
      log('<b>g + g + g → 三胶子胶球</b>　三个胶子自己也能凑成色单态。理论上可以，实验上还没捉到。');
    } else {
      var f = mk('glue', at.x, at.y);
      items.push(f);
      log('<b>g + g → 胶球 f₀(1710)</b>　胶子自己带色荷，能互相粘住，' +
        '于是可以造出一个<b>完全不含夸克</b>的粒子。f₀(1710) 一直是最像胶球的候选，' +
        '2024–2025 年 BESIII 与格点计算给它的“胶球身份”加了不少分。');
    }
    return true;
  }

  /* 4. 弱作用：W / Z 的衰变与 β 衰变 */
  function stepWeak() {
    var w = byKey('w')[0], z = byKey('z')[0];
    var n = byKey('n')[0], p = byKey('p')[0];

    if (w && n && w.q < 0) { /* 中子 β 衰变 */
      var at = mid([w, n]);
      take([w, n]);
      var pts0 = fan(3, at);
      items.push(mk('p', pts0[0].x, pts0[0].y), mk('e', pts0[1].x, pts0[1].y), mk('vb', pts0[2].x, pts0[2].y));
      log('<b>n + W⁻ → p + e⁻ + ν̄e</b>　这就是 β 衰变：中子里的一个 d 夸克被 W⁻ 换成 u，' +
        '中子变质子，多出来的电荷打包成电子扔出去。自由中子平均只活 15 分钟。');
      return true;
    }
    if (w && p) { /* 质子稳定 */
      var at2 = mid([w]);
      take([w]);
      var pts2 = fan(2, at2);
      if (w.q > 0) items.push(mk('ep', pts2[0].x, pts2[0].y), mk('ve', pts2[1].x, pts2[1].y));
      else items.push(mk('e', pts2[0].x, pts2[0].y), mk('vb', pts2[1].x, pts2[1].y));
      log('<b>p + W → ✗</b>　质子没有可走的衰变道：它的寿命已超过 10³⁴ 年，人类从没见它衰变过。' +
        'W 自己散成了 ' + (w.q > 0 ? 'e⁺ + νe' : 'e⁻ + ν̄e') + '。');
      return true;
    }
    if (w) { /* 单独 W：按电荷选道 */
      var at3 = mid([w]);
      take([w]);
      var pts3 = fan(2, at3);
      if (w.q > 0) {
        items.push(mk('ep', pts3[0].x, pts3[0].y), mk('ve', pts3[1].x, pts3[1].y));
        log('<b>W⁺ → e⁺ + νe</b>　W 只活 3×10⁻²⁵ 秒，比光穿过一个质子还短。换成 W⁻，产物就成了 e⁻ + ν̄e——电荷必须守恒。');
      } else {
        items.push(mk('e', pts3[0].x, pts3[0].y), mk('vb', pts3[1].x, pts3[1].y));
        log('<b>W⁻ → e⁻ + ν̄e</b>　W 只活 3×10⁻²⁵ 秒，比光穿过一个质子还短。换成 W⁺，产物就成了 e⁺ + νe——电荷必须守恒。');
      }
      return true;
    }
    if (z) {
      var at4 = mid([z]);
      take([z]);
      var pts4 = fan(2, at4);
      items.push(mk('ep', pts4[0].x, pts4[0].y), mk('e', pts4[1].x, pts4[1].y));
      log('<b>Z⁰ → e⁺ + e⁻</b>　Z 也是 3×10⁻²⁵ 秒的命。它还有一条看不见的道：Z → νν̄，' +
        '产物全是中微子，探测器一点信号都没有——当年 LEP 就是靠“少掉的能量”数出中微子只有三种。');
      return true;
    }
    return false;
  }

  /* 5. 短命强子与轻子的衰变 */
  function stepDecay() {
    if (decayBudget <= 0) return false;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var rec = DECAY[it.key];
      if (!rec) continue;
      var at = mid([it]);
      take([it]);
      var pts = fan(rec.to.length, at);
      rec.to.forEach(function (k, j) {
        items.push(mk(k, pts[j].x, pts[j].y));
      });
      decayBudget--;
      log('<b>' + it.sym + ' → ' + rec.to.map(function (k) { return P[k].s; }).join(' + ') + '</b>　' + rec.why);
      return true;
    }
    return false;
  }

  /* 6. 核子聚合（已有的原子核可以继续长大） */
  function stepNucleus() {
    var ns = items.filter(function (t) { return t.key === 'p' || t.key === 'n'; });
    var old = items.filter(function (t) { return t.nuc; })[0];
    if (!ns.length) return false;
    if (!old && ns.length < 2) return false;
    var z = old ? old.z : 0, n = old ? old.n : 0, at = mid(old ? ns.concat([old]) : ns);
    ns.forEach(function (t) { if (t.key === 'p') z++; else n++; });
    take(old ? ns.concat([old]) : ns);
    var sym = (z >= 1 && z <= 118) ? ELEMENTS[z - 1].sym : String(z + n);
    var it = mkP('nuc', '原子核', sym, z, null, '#a9b8cc', { nuc: 1, z: z, n: n });
    var ps = avoid(at.x, at.y); it.x = ps.x; it.y = ps.y;
    items.push(it);
    var name = NUCLIDE[z + '-' + (z + n)];
    log('<b>' + z + 'p + ' + n + 'n → 原子核</b>　' + (name ? name + '，' : '') +
      '质量数 A = ' + (z + n) + '。质子本来互相电排斥，是强作用的残余核力把它们按住。');
    return true;
  }

  function settle() {
    decayBudget = 2;
    for (var i = 0; i < 14; i++) {
      if (stepTop()) continue;
      if (stepHadron()) continue;
      if (stepGlueball()) continue;
      if (stepWeak()) continue;
      if (stepDecay()) continue;
      if (stepNucleus()) continue;
      break;
    }
    hint = makeHint();
  }

  /* ---------- 卡住时给一句话 ---------- */
  function makeHint() {
    if (!items.length) return '';
    var qs = quarks(), gs = gluons(), nuc = items.filter(function (t) { return t.nuc; })[0];
    var ls = items.filter(function (t) { return P[t.key] && P[t.key].k === 'l'; });
    var gms = byKey('gm');
    var pending = items.filter(function (t) { return DECAY[t.key]; })[0];
    if (pending) return '台上还剩能继续衰变的 <b>' + pending.sym + '</b>——再拖一个粒子进来，衰变就接着往下走。';
    if (nuc) {
      var name = NUCLIDE[nuc.z + '-' + (nuc.z + nuc.n)];
      var els = byKey('e').length;
      var el = (nuc.z >= 1 && nuc.z <= 118) ? ELEMENTS[nuc.z - 1] : null;
      var s = '这是一个' + (name || '组合') + '核：' + nuc.z + ' 个质子 + ' + nuc.n + ' 个中子。';
      if (el) {
        if (els === nuc.z) s += '再加进来的 ' + els + ' 个电子，正好凑成一个中性的 <b>' + el.zh + '（' + el.sym + '）原子</b>。';
        else if (els < nuc.z) s += '还差 ' + (nuc.z - els) + ' 个电子，才能凑成中性的' + el.zh + '原子。';
        else s += '电子比质子多，会变成带负电的离子。';
      }
      return s;
    }
    if (qs.length === 1 || qs.length === 2) {
      if (!gs.length) return '<b>色禁闭</b>：孤立的夸克不存在，' + (3 - qs.length) + ' 个夸克还凑不满一个重子——' +
        '再拖一个<b>胶子</b>进来，它才把它们绑得住。';
      return '还差 ' + (3 - qs.length) + ' 个夸克。三夸克 + 一胶子才凑得出一个重子。';
    }
    if (qs.length >= 3 && !gs.length) return '三个夸克到位了，但<b>没有胶子</b>：' +
      '束缚它们的场还没建立，色禁闭不允许它们单独存在。拖一个胶子进来。';
    if (gs.length === 1 && !qs.length) return '一个胶子不够——胶子自己也带色荷，得两个以上才能凑成色单态的<b>胶球</b>。';
    if (gms.length >= 2) return '两个光子飞到一起，只要总能量超过 1.022 MeV 就能<b>凭空造出一对正负电子</b>（对产生）。' +
      '反过来正负电子撞在一起会湮灭成两个光子——这是 E=mc² 最常见的现场。';
    if (gms.length === 1) return '光子不带电荷、没有静质量，不会衰变，会一直飞下去。它只在被带电粒子吸收或散射时才“发生事情”。';
    if (byKey('ve').length || byKey('vm').length || byKey('vt').length) return '中微子只感受弱作用，' +
      '穿过整个地球都几乎不撞上东西——所以它们永远不会在台面上跟别人结合。';
    if (ls.length) return '轻子不参与强作用，凑不成任何东西：它们只能各自飞，或者在电磁/弱作用里两两散射、衰变。';
    return '';
  }

  /* ---------- 渲染 ---------- */
  function fmtM(m) {
    if (m == null) return '未测定';
    if (m >= 1000) return (m / 1000).toFixed(2) + ' GeV';
    return (m < 1 ? m.toFixed(3) : m.toFixed(1)) + ' MeV';
  }
  function fmtQ(q) {
    if (Math.abs(q) < 1e-9) return '0';
    var n = Math.round(Math.abs(q) * 3), sign = q > 0 ? '+' : '−';
    if (n % 3 === 0) return sign + n / 3;
    return sign + (n % 3) + '/3';
  }

  function sizeOf(t) {
    if (t.nuc) return 94;
    if (t.key === 'p' || t.key === 'n' || P[t.key] && P[t.key].k === 'h') return 66;
    return 56;
  }

  function render() {
    if (!stage) return;
    stage.querySelectorAll('.token').forEach(function (e) { e.remove(); });
    $('#labEmpty').style.display = items.length ? 'none' : 'block';
    items.forEach(function (t) {
      var d = document.createElement('div');
      d.className = 'token' + (t.hollow ? ' hollow' : '') + (t.fresh ? ' tk-new' : '');
      var s = sizeOf(t);
      d.style.cssText = 'left:' + t.x + '%;top:' + t.y + '%;width:' + s + 'px;height:' + s +
        'px;--c:' + t.c + (t.lt ? ';color:#2a2100' : '');
      d.dataset.id = t.id;
      d.innerHTML = '<span class="sym">' + t.sym + '</span>' +
        '<span class="cap">' + shortName(t) + '</span>';
      d.title = t.name + '（电荷 ' + fmtQ(t.q) + (t.m != null ? '，质量 ' + fmtM(t.m) : '') + '）——点一下移走';
      bindDrag(d, t);
      stage.appendChild(d);
      t.fresh = false;
    });
    $('#labResult').innerHTML = resultHTML();
  }

  function shortName(t) {
    if (t.nuc) return t.z + 'p' + t.n + 'n';
    var s = t.name.replace(/（.*?）/g, '').replace('共振态', '').replace('超子', '').replace('介子', '').trim();
    return (s && s !== t.sym) ? s : t.name.replace(/（.*?）/g, '');
  }

  function resultHTML() {
    var out = '';
    if (!items.length) {
      return '<div class="lr-head">台面空着<span class="lr-q">总电荷 0</span></div>' +
        '<p class="lr-p">先拖两个上夸克和一个下夸克，再拖一个胶子——看看会发生什么。</p>';
    }
    var q = items.reduce(function (a, t) { return a + (t.q || 0); }, 0);
    out += '<div class="lr-head">台面 · ' + items.length + ' 个粒子<span class="lr-q">总电荷 ' + fmtQ(q) + '</span></div>';
    out += '<div class="lr-chips">' + items.map(function (t) {
      return '<span class="lr-chip" style="--c:' + t.c + '">' + t.sym +
        '<em>' + shortName(t) + '</em></span>';
    }).join('') + '</div>';

    var heavy = items.filter(function (t) { return t.key === 'x' && !t.nuc; })[0];
    if (heavy && heavy.m != null) {
      out += '<p class="lr-p">' + heavy.name + '：质量 <b>' + fmtM(heavy.m) + '</b>，电荷 <b>' + fmtQ(heavy.q) + '</b>' +
        (heavy.qsum != null ? '；三个夸克静质量加起来只有 ' + fmtM(heavy.qsum) + '，其余都是胶子场的能量。' : '') + '</p>';
    }

    if (logs.length) {
      out += '<div class="lr-log">' + logs.map(function (s) { return '<p>' + s + '</p>'; }).join('') + '</div>';
    }
    if (hint) out += '<p class="lr-hint">' + hint + '</p>';
    return out;
  }

  /* ---------- 台面内拖动 / 点击移走 ---------- */
  function bindDrag(el, t) {
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      var rect = stage.getBoundingClientRect();
      var moved = false;
      el.setPointerCapture(e.pointerId);
      el.classList.add('grabbing');
      function mv(ev) {
        moved = true;
        t.x = clamp((ev.clientX - rect.left) / rect.width * 100);
        t.y = clamp((ev.clientY - rect.top) / rect.height * 100, 16, 84);
        el.style.left = t.x + '%';
        el.style.top = t.y + '%';
      }
      function up() {
        el.removeEventListener('pointermove', mv);
        el.removeEventListener('pointerup', up);
        el.classList.remove('grabbing');
        if (!moved) {
          items = items.filter(function (x) { return x.id !== t.id; });
          settle();
        }
        render();
      }
      el.addEventListener('pointermove', mv);
      el.addEventListener('pointerup', up);
    });
  }

  /* ---------- 拖放 ---------- */
  function initDrop() {
    stage.addEventListener('dragover', function (e) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      stage.classList.add('is-over');
    });
    stage.addEventListener('dragleave', function () { stage.classList.remove('is-over'); });
    stage.addEventListener('drop', function (e) {
      e.preventDefault();
      stage.classList.remove('is-over');
      var key = e.dataTransfer.getData('text/plain');
      var r = stage.getBoundingClientRect();
      add(key, (e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100);
    });
    var clr = $('#labClear');
    if (clr) clr.addEventListener('click', function () { items = []; logs = []; settle(); render(); });
  }

  /* ---------- 对外 ---------- */
  window.Lab = {
    add: function (key) { add(key); },
    keys: PALETTE
  };

  initDrop();
  render();
})();
