/* 能量一节：六种形式 + 转换筛选 + 质量能量换算 */
(function () {
  'use strict';

  var FORMS = [
    {
      id: 'nuc', n: '核能', ico: '⚛️', tag: '最强', c: 'nuc',
      ess: '核子被<b>强相互作用</b>捆在一起，捆得松的核变成捆得紧的核，差值就放出来。',
      ex: '1 kg 铀-235 全裂变 ≈ 8×10¹³ J，等于烧 2700 吨煤。'
    },
    {
      id: 'chem', n: '化学能', ico: '🔋', tag: '最常见', c: 'chem',
      ess: '电子云重新排布，旧的<b>化学键</b>断开、新的形成，电磁势能的差额放出来或存进去。',
      ex: '烧 1 mol 甲烷放 890 kJ；一顿饭约 2000 千卡。'
    },
    {
      id: 'heat', n: '热能', ico: '🌡️', tag: '最后的去处', c: 'heat',
      ess: '分子、原子无规则乱撞的<b>动能</b>。温度只是平均动能的另一种说法。',
      ex: '摸到烫，就是分子撞得快；0 K 时它们才停下。'
    },
    {
      id: 'light', n: '光能', ico: '☀️', tag: '搭桥的', c: 'light',
      ess: '电磁波的能量，一份一份叫<b>光子</b>，<code>E = hν</code>：频率越高，一个光子越有劲。',
      ex: '紫外线能晒伤，是因为单个光子能量够大。'
    },
    {
      id: 'elec', n: '电能', ico: '⚡', tag: '最好用', c: 'elec',
      ess: '电荷在<b>电场</b>里攒着的势能，一旦接通就变成定向流动，随时能换成别的形式。',
      ex: '1 度电 = 3.6×10⁶ J，够让 1000 W 的电暖器烧一小时。'
    },
    {
      id: 'mech', n: '机械能', ico: '⚙️', tag: '看得见', c: 'mech',
      ess: '整体运动的<b>动能</b>加上位置、形变带来的<b>势能</b>；声波只是空气的压缩，也算这一类。',
      ex: '水从高处落下推水轮机，就是势能变动能再变电。'
    }
  ];

  var FLOWS = [
    { p: '太阳核聚变', f: 'nuc', t: ['light', 'heat'], note: '每秒约 6 亿吨氢变氦，质量亏损就是光' },
    { p: '核电站裂变', f: 'nuc', t: ['heat'], note: '铀-235 裂变放热，再烧开水推汽轮机' },
    { p: '光合作用', f: 'light', t: ['chem'], note: '把 CO₂ 和水拼成糖，效率约 1–2%' },
    { p: '燃烧 / 呼吸', f: 'chem', t: ['heat', 'mech'], note: '木头、汽油、葡萄糖，本质是同一类反应' },
    { p: '电池放电', f: 'chem', t: ['elec'], note: '锂离子从负极跑到正极，电子走外电路' },
    { p: '充电 / 电解', f: 'elec', t: ['chem'], note: '反着推回去，把电存进化学键里' },
    { p: '光伏发电', f: 'light', t: ['elec'], note: '光子把电子撞过 pn 结，效率 20% 上下' },
    { p: '光电效应', f: 'light', t: ['elec'], note: '光太“软”就一个电子也打不出来' },
    { p: '电灯 / LED', f: 'elec', t: ['light', 'heat'], note: 'LED 只把四成变成光，白炽灯只有一成' },
    { p: '电热丝 / 电暖', f: 'elec', t: ['heat'], note: '电阻挡路，电全变成热，效率接近 100%' },
    { p: '电动机', f: 'elec', t: ['mech'], note: '效率 90% 以上，比烧油干净得多' },
    { p: '发电机（电磁感应）', f: 'mech', t: ['elec'], note: '线圈在磁场里转，机械能变电' },
    { p: '热机 / 蒸汽轮机', f: 'heat', t: ['mech'], note: '受卡诺限制，实际效率多在 30–45%' },
    { p: '热电偶', f: 'heat', t: ['elec'], note: '两头温差直接出电，效率低但没转动部件' },
    { p: '摩擦生热', f: 'mech', t: ['heat'], note: '能量没丢，只是散成收拾不回来的热' },
    { p: '水力 / 风力发电', f: 'mech', t: ['elec'], note: '水与风本来都是太阳晒出来的' }
  ];

  var byId = {};
  FORMS.forEach(function (f) { byId[f.id] = f; });

  function esc(s) {
    return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; });
  }

  /* ---------- 六种形式 ---------- */
  var formsEl = document.getElementById('enForms');
  if (formsEl) {
    formsEl.innerHTML = FORMS.map(function (f) {
      return '<div class="ef" style="--c:var(--en-' + f.c + ')">' +
        '<div class="ef-top"><span class="ef-ico">' + f.ico + '</span>' +
        '<span class="ef-name">' + f.n + '</span>' +
        '<span class="ef-tag">' + f.tag + '</span></div>' +
        '<p class="ef-ess">' + f.ess + '</p>' +
        '<p class="ef-ex">' + esc(f.ex) + '</p>' +
        '</div>';
    }).join('');
  }

  /* ---------- 转换列表 ---------- */
  var chipsEl = document.getElementById('enChips');
  var flowsEl = document.getElementById('enFlows');
  var active = null;

  function pill(id) {
    var f = byId[id];
    return '<span class="pill to c-' + f.c + '" style="border-color:currentColor">' + f.n + '</span>';
  }

  function renderFlows() {
    flowsEl.innerHTML = FLOWS.map(function (fl, i) {
      var hit = !active || fl.f === active || fl.t.indexOf(active) >= 0;
      return '<div class="fl' + (hit ? (active ? ' hl' : '') : ' dim') + '" data-i="' + i + '">' +
        '<span class="fl-name">' + esc(fl.p) + '</span>' +
        '<span class="fl-arrow"><span class="pill from">' + byId[fl.f].n + '</span><i>→</i>' +
        fl.t.map(pill).join('<i>+</i>') + '</span>' +
        '<span class="fl-note">' + esc(fl.note) + '</span>' +
        '</div>';
    }).join('');
  }

  if (chipsEl) {
    chipsEl.innerHTML = FORMS.map(function (f) {
      return '<button type="button" class="chip-en" data-id="' + f.id + '" style="--c:var(--en-' + f.c + ')">' +
        '<span class="dot"></span>' + f.n + '</button>';
    }).join('');
    chipsEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('.chip-en');
      if (!b) return;
      var id = b.dataset.id;
      active = (active === id) ? null : id;
      Array.prototype.forEach.call(chipsEl.children, function (c) {
        c.classList.toggle('on', c.dataset.id === active);
      });
      renderFlows();
    });
    renderFlows();
  }

  /* ---------- 质量 ↔ 能量 ---------- */
  var slider = document.getElementById('massSlider');
  var label = document.getElementById('massLabel');
  var out = document.getElementById('massOut');

  var SUP = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
  function sup(n) { return String(n).split('').map(function (c) { return SUP[c] || c; }).join(''); }

  function sci(v) {
    if (v <= 0) return '0';
    var e = Math.floor(Math.log10(v));
    if (e >= 3 || e <= -1) {
      var m = v / Math.pow(10, e);
      return m.toFixed(1) + '×10' + sup(e);
    }
    return v.toFixed(1);
  }

  function cn(v, unit) {
    var mag = '', num;
    if (v >= 1e8) { mag = '亿'; num = (v / 1e8).toFixed(v / 1e8 < 10 ? 2 : 0); }
    else if (v >= 1e4) { mag = '万'; num = (v / 1e4).toFixed(v / 1e4 < 10 ? 1 : 0); }
    else { num = String(v < 10 ? parseFloat(v.toFixed(1)) : Math.round(v)); }
    return num + '<small>' + mag + (unit || '') + '</small>';
  }

  function massText(idx) {
    var g = Math.pow(10, idx - 3);
    if (g < 1) return g.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') + ' 克';
    if (g < 1000) return g + ' 克';
    return (g / 1000) + ' 千克';
  }

  function updateMass() {
    var idx = +slider.value;
    var kg = Math.pow(10, idx - 6);
    var J = kg * 8.98755e13;
    var kwh = J / 3.6e6;
    var tnt = J / 4.184e9;        // 吨 TNT
    var homes = kwh / 3000;       // 户·年（每户每年约 3000 度）

    label.textContent = massText(idx);
    out.innerHTML =
      '<div class="en-num sub-ele"><em>全部能量</em><b>' + sci(J) + '<small>焦耳</small></b></div>' +
      '<div class="en-num"><em>折成电量</em><b>' + cn(kwh, '度') + '</b></div>' +
      '<div class="en-num"><em>折成 TNT</em><b>' + cn(tnt, '吨') + '</b></div>' +
      '<div class="en-num"><em>够几户用一年</em><b>' + cn(homes, '户') + '</b></div>';
  }

  if (slider) {
    slider.addEventListener('input', updateMass);
    updateMass();
  }
})();