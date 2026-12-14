/* 顶栏「化学微观」下拉：悬停由 CSS 负责，点击在此补上开关 */
(function () {
  'use strict';

  var drop = document.getElementById('navDrop');
  var menu = document.getElementById('navMenu');
  if (!drop || !menu) return;

  var trig = drop.querySelector(':scope > a');

  function set(open) {
    drop.classList.toggle('open', open);
    if (trig) trig.setAttribute('aria-expanded', String(open));
  }

  if (trig) {
    trig.addEventListener('click', function (ev) {
      ev.preventDefault();
      set(!drop.classList.contains('open'));
    });
  }

  menu.addEventListener('click', function (ev) {
    var a = ev.target.closest('a');
    if (!a) return;
    Array.prototype.forEach.call(menu.querySelectorAll('a'), function (x) {
      x.classList.toggle('active', x === a);
    });
    set(false);
  });

  document.addEventListener('click', function (ev) {
    if (!drop.contains(ev.target)) set(false);
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') set(false);
  });
})();