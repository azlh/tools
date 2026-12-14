/* 通用「圆圈 → 浮窗」组件，粒子表与物质分类共用 */
(function () {
  'use strict';

  var pop = null, veil = null, currentAnchor = null;

  function ensure() {
    if (pop) return;
    pop = document.createElement('div');
    pop.className = 'pop';
    pop.setAttribute('role', 'dialog');
    pop.innerHTML = '<button class="pop-x" type="button" aria-label="关闭">×</button><div class="pop-body"></div>';
    document.body.appendChild(pop);
    veil = document.createElement('div');
    veil.className = 'pop-veil';
    document.body.appendChild(veil);

    pop.addEventListener('click', function (ev) {
      if (ev.target.closest('.pop-x') || ev.target === veil) { close(); return; }
      var kid = ev.target.closest('[data-kid]');
      if (kid) {
        var i = +kid.dataset.kid;
        var act = kids[i];
        if (act && act.cb) act.cb();
        return;
      }
      var back = ev.target.closest('[data-back]');
      if (back && cfg.back) cfg.back();
    });
    veil.addEventListener('click', close);

    document.addEventListener('click', function (ev) {
      if (!pop.classList.contains('on')) return;
      if (pop.contains(ev.target)) return;
      if (currentAnchor && currentAnchor.contains(ev.target)) return;
      close();
    });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') close(); });
    window.addEventListener('scroll', function () { if (pop && pop.classList.contains('on')) close(); }, true);
    window.addEventListener('resize', close);
  }

  var cfg = null, kids = [];

  function esc(s) {
    return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; });
  }

  function place(anchor) {
    if (!anchor) return;
    var r = anchor.getBoundingClientRect();
    var w = pop.offsetWidth, h = pop.offsetHeight;
    var vw = window.innerWidth, vh = window.innerHeight;
    if (vw <= 640) { pop.style.left = ''; pop.style.top = ''; return; }
    var left = r.left + r.width / 2 - w / 2;
    left = Math.max(10, Math.min(left, vw - w - 10));
    var top = r.bottom + 12;
    if (top + h > vh - 10) top = Math.max(10, r.top - h - 12);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }

  function open(c, anchor) {
    ensure();
    cfg = c;
    kids = c.kids || [];
    var html = '';
    if (c.back) html += '<span class="pop-back" data-back="1">← 返回上一层</span>';
    html += '<div class="pop-h" style="--c:' + (c.c || '#2f6fed') + '">' +
      (c.sym ? '<span class="pop-ball' + (c.lt ? ' lt' : '') + (c.hollow ? ' hollow' : '') + '">' + c.sym + '</span>' : '') +
      '<span><b>' + esc(c.name) + '</b>' + (c.sub ? '<span>' + esc(c.sub) + '</span>' : '') + '</span>' +
      '</div>';
    if (c.rows && c.rows.length) {
      html += '<dl>' + c.rows.map(function (r) {
        return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>';
      }).join('') + '</dl>';
    }
    if (c.txt) html += '<p class="pop-txt">' + c.txt + '</p>';
    if (kids.length) {
      html += '<p class="pop-lbl">' + esc(c.listTitle || '再往下') + '</p><div class="kids">' +
        kids.map(function (k, i) { return '<span class="kid' + (k.cls ? ' ' + k.cls : '') + '" data-kid="' + i + '">' + esc(k.n) + '</span>'; }).join('') +
        '</div>';
    }
    if (c.ex && c.ex.length) {
      html += '<p class="pop-lbl">' + esc(c.exTitle || '例子') + '</p><div class="kids">' +
        c.ex.map(function (x) { return '<span class="kid plain">' + esc(x) + '</span>'; }).join('') + '</div>';
    }
    if (c.foot) html += '<p class="pop-lbl" style="color:#8a93a2">' + esc(c.foot) + '</p>';

    pop.querySelector('.pop-body').innerHTML = html;
    void pop.offsetWidth; /* 强制回流，让淡入过渡从 0 开始，避免一帧透明 */
    pop.classList.add('on');
    currentAnchor = anchor || currentAnchor;
    if (window.innerWidth <= 640) veil.classList.add('on');
    place(anchor);

    Array.prototype.forEach.call(document.querySelectorAll('.cir.on'), function (x) { x.classList.remove('on'); });
    if (anchor && anchor.classList) anchor.classList.add('on');
  }

  function close() {
    if (!pop || !pop.classList.contains('on')) return;
    pop.classList.remove('on');
    if (veil) veil.classList.remove('on');
    Array.prototype.forEach.call(document.querySelectorAll('.cir.on'), function (x) { x.classList.remove('on'); });
    currentAnchor = null;
  }

  window.Circ = { open: open, close: close };
})();