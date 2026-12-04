/* ==========================================================================
   storage.js — 把「这台机器上的输入习惯」存在浏览器里
   词频学习 / 输入统计 / 上屏记录 / 偏好，全部 localStorage，不上传。
   ========================================================================== */

(function () {
  'use strict';

  var NS = 'cinput.v1.';

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(NS + key);
      if (!raw) return fallback;
      var val = JSON.parse(raw);
      return val == null ? fallback : val;
    } catch (err) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(NS + key, JSON.stringify(value));
      return true;
    } catch (err) {
      // 隐私模式 / file:// 受限时静默降级为内存态
      return false;
    }
  }

  var store = {
    prefs: Object.assign(
      { lang: 'zh', punct: 'zh' },
      read('prefs', {})
    ),
    learn: read('learn', {}),
    stats: Object.assign(
      { chars: 0, keys: 0, picks: 0, firstPicks: 0 },
      read('stats', {})
    ),
    history: read('history', []),

    savePrefs: function () { write('prefs', this.prefs); },
    saveLearn: function () { write('learn', this.learn); },
    saveStats: function () { write('stats', this.stats); },
    saveHistory: function () { write('history', this.history); },

    /* 学习权重：同一个词被选得越多，越靠前 */
    weightOf: function (word) {
      var n = this.learn[word] || 0;
      return n > 0 ? Math.log10(1 + n) * 1.15 : 0;
    },

    learnWord: function (word) {
      if (!word || word.length < 2) return;
      this.learn[word] = (this.learn[word] || 0) + 1;
      this.saveLearn();
    },

    pushHistory: function (text) {
      if (!text) return;
      var list = this.history.filter(function (t) { return t !== text; });
      list.unshift(text);
      this.history = list.slice(0, 12);
      this.saveHistory();
    },

    countKey: function (n) {
      this.stats.keys += (n || 1);
      this.saveStats();
    },

    countCommit: function (text) {
      this.stats.chars += text.length;
      this.saveStats();
    },

    countPick: function (isFirst) {
      this.stats.picks += 1;
      if (isFirst) this.stats.firstPicks += 1;
      this.saveStats();
    },

    resetStats: function () {
      this.stats = { chars: 0, keys: 0, picks: 0, firstPicks: 0 };
      this.saveStats();
    }
  };

  window.CinputStore = store;
})();
