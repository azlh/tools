/* ==========================================================================
   engine.js — 平输输入法内核
   · 正字索引：拼音音节 → 平输编码 → 词条
   · 省写：ew→w / en→n / uei→ui / iou→iu / ziy→zy
   · 整句切分：先把编码切成音节，再在音节序列上做词 / 字 DP
   词库来自 js/lexicon.js，纯前端，无网络。
   ========================================================================== */

(function () {
  'use strict';

  var DATA = window.CINPUT_DATA || { chars: [], words: [] };
  var PS = window.Pingshu;

  var SYLLABLES = new Set();          /* 拼音音节 */
  var charBySyl = new Map();          /* 拼音音节 → [{w, f}]，按字频降序 */
  var charPy = new Map();             /* 汉字 → [拼音读音]（倒查用） */
  var words = [];                     /* 词条（按词频降序） */
  var byCode = Object.create(null);   /* 完整平输码 → [词条] */
  var fullByCode = new Map();         /* 平输码（正字） → 拼音音节 */
  var aliasByCode = Object.create(null); /* 平输码（省写） → 正字码 */

  var MAX_CODE = 5;

  /* 整句切分代价 */
  var CHAR_COST = 4.6;
  var WORD_COST = 2.45;
  var WORD_GAIN = 1.25;

  /* 只有 v 不产出候选；其余单字母都要有字可打，所以补几个叹词音节 */
  var EXTRA = [
    { py: 'ng', code: 'w', ch: '嗯', f: 42000 },
    { py: 'ng', code: 'ng', ch: '嗯', f: 36000 },
    { py: 'n', code: 'n', ch: '嗯', f: 26000 },
    { py: 'hng', code: 'hng', ch: '哼', f: 5200 },
    { py: 'hm', code: 'hm', ch: '噷', f: 900 },
    { py: 'm', code: 'm', ch: '呣', f: 1100 },
    { py: 'en', code: 'en', ch: '恩', f: 9200 },
    { py: 'eng', code: 'ew', ch: '鞥', f: 700 }
  ];

  /* 只作「省写」的单字母码（w = ew、n = en），不能拿来当音节起点，
     否则 wo 会被拆成 w + o（嗯 + 喔）这种假组合 */
  var TAIL_ONLY = { w: 1, n: 1 };

  function scoreOf(freq) { return Math.log10(freq + 10); }

  /* ------------------------------------------------------------- 建索引 */

  function addChar(w, pinyins, f) {
    if (!charPy.has(w)) charPy.set(w, pinyins.slice());
    var list = charBySyl.get(pinyins[0]);
    if (!list) { list = []; charBySyl.set(pinyins[0], list); }
    list.push({ w: w, f: f });

    for (var i = 0; i < pinyins.length; i++) {
      SYLLABLES.add(pinyins[i]);
      if (i > 0) {
        var extra = charBySyl.get(pinyins[i]);
        if (!extra) { extra = []; charBySyl.set(pinyins[i], extra); }
        extra.push({ w: w, f: Math.round(f * 0.08) });
      }
    }
  }

  (DATA.chars || []).forEach(function (row) {
    addChar(row[0], row[1], row[2]);
  });

  EXTRA.forEach(function (e) {
    var list = charBySyl.get(e.py);
    if (!list) { list = []; charBySyl.set(e.py, list); }
    if (!list.some(function (c) { return c.w === e.ch; })) {
      list.push({ w: e.ch, f: e.f });
    }
    SYLLABLES.add(e.py);
  });

  charBySyl.forEach(function (list) {
    list.sort(function (a, b) { return b.f - a.f; });
  });

  /* ------------------------------------------------------------ 平输索引 */

  if (PS) {
    SYLLABLES.forEach(function (s) {
      var d = PS.detail(s);
      if (!d) return;
      if (!fullByCode.has(d.code)) fullByCode.set(d.code, s);
      if (d.short) {
        (aliasByCode[d.short] || (aliasByCode[d.short] = [])).push(d.code);
      }
      if (d.code.length > MAX_CODE) MAX_CODE = d.code.length;
    });

    EXTRA.forEach(function (e) {
      if (!fullByCode.has(e.code)) fullByCode.set(e.code, e.py);
      if (e.code.length > MAX_CODE) MAX_CODE = e.code.length;
    });

    (DATA.words || []).forEach(function (row) {
      var p = String(row[1]).split(' ');
      var code = '', ok = true;
      for (var i = 0; i < p.length; i++) {
        var c = PS.codeOf(p[i]);
        if (!c) { ok = false; break; }
        code += c;
      }
      if (!ok) return;
      var entry = {
        w: row[0],
        p: p,
        code: code,
        f: row[2],
        score: scoreOf(row[2]) + Math.log10(p.length) * 0.6
      };
      words.push(entry);
      (byCode[code] || (byCode[code] = [])).push(entry);
    });

    words.sort(function (a, b) { return b.score - a.score; });
  }

  /* -------------------------------------------------------- 编码 → 音节 */

  function resolveToken(tok) {
    var py = fullByCode.get(tok);
    if (py) return { code: tok, full: tok, py: py, short: false };
    var alts = aliasByCode[tok];
    if (alts && alts.length) {
      var full = alts[0];
      var py2 = fullByCode.get(full);
      if (py2) return { code: tok, full: full, py: py2, short: true };
    }
    return null;
  }

  /* 一段连续字母切成音节码，音节越少越好 */
  function splitChunk(chunk) {
    var n = chunk.length;
    var best = new Array(n + 1);
    best[0] = [];
    for (var pos = 0; pos < n; pos++) {
      if (!best[pos]) continue;
      for (var L = Math.min(MAX_CODE, n - pos); L >= 1; L--) {
        var tok = chunk.substr(pos, L);
        /* w / n 只在「整段就是它」时成立，否则 wo 会拆成 嗯+喔、sn 会拆成 死+嗯 */
        if (TAIL_ONLY[tok] && chunk.length > tok.length) continue;
        var t = resolveToken(tok);
        if (!t) continue;
        var cand = best[pos].concat([t]);
        if (!best[pos + L] || cand.length < best[pos + L].length) best[pos + L] = cand;
      }
    }
    return best[n] || null;
  }

  /* 撇号是硬分隔：z'i 一定切成 z + i，不会被拎成 zi */
  function splitCode(str) {
    var s = String(str || '').toLowerCase().replace(/[^a-z']/g, '');
    if (!s) return null;
    var chunks = s.split("'").filter(function (x) { return x.length; });
    if (!chunks.length) return null;
    var out = [];
    for (var i = 0; i < chunks.length; i++) {
      var toks = splitChunk(chunks[i]);
      if (!toks) return null;
      out = out.concat(toks);
    }
    return out.length ? out : null;
  }

  function pingshuTokens(str) {
    var toks = splitCode(str);
    if (!toks) return [];
    return toks.map(function (t) {
      var d = PS ? PS.detail(t.py) : null;
      return {
        code: t.code,
        full: t.full,
        py: t.py,
        short: t.short,
        detail: d
      };
    });
  }

  /* ------------------------------------------------ 整句切分（音节序列上） */

  function bestSentence(tokens) {
    var n = tokens.length;
    if (!n) return null;
    var best = new Array(n + 1);
    best[0] = { score: 0, text: '', py: '', words: 0 };

    for (var i = 0; i < n; i++) {
      var cur = best[i];
      if (!cur) continue;

      /* 词：连续若干个音节整体命中 */
      for (var j = i + 1; j <= n && j - i <= 6; j++) {
        var key = '';
        for (var m = i; m < j; m++) key += tokens[m].full;
        var list = byCode[key];
        if (!list) continue;
        for (var k = 0; k < list.length && k < 6; k++) {
          var e = list[k];
          if (e.p.length !== j - i) continue;
          var s = cur.score + e.score + WORD_GAIN * (e.p.length - 1) - WORD_COST;
          if (!best[j] || s > best[j].score) {
            best[j] = {
              score: s,
              text: cur.text + e.w,
              py: cur.py ? cur.py + ' ' + e.p.join(' ') : e.p.join(' '),
              words: cur.words + 1
            };
          }
        }
      }

      /* 字：吃掉一个音节 */
      var chars = charBySyl.get(tokens[i].py);
      if (chars && chars.length) {
        var c = chars[0];
        var s2 = cur.score + scoreOf(c.f) - CHAR_COST;
        if (!best[i + 1] || s2 > best[i + 1].score) {
          best[i + 1] = {
            score: s2,
            text: cur.text + c.w,
            py: cur.py ? cur.py + ' ' + tokens[i].py : tokens[i].py,
            words: cur.words
          };
        }
      }
    }
    return best[n] || null;
  }

  /* ------------------------------------------------------------ 查询 */

  function charCandidates(py, limit) {
    var list = charBySyl.get(py) || [];
    var out = [];
    for (var i = 0; i < list.length && out.length < (limit || 12); i++) {
      out.push({ text: list[i].w, py: py, kind: 'char', score: scoreOf(list[i].f) + 0.4 });
    }
    return out;
  }

  /**
   * 平输查询
   * 只按平输读：同一串字母不作「旧拼音」解释，歧义全部摊到候选栏里，
   * 需要精确切分时用撇号（z'i）。
   */
  function queryPingshu(buffer, weightOf) {
    var raw = String(buffer || '').toLowerCase().replace(/[^a-z']/g, '');
    var res = { list: [], clean: raw, code: '', tokens: [], hints: [], note: '' };
    if (!raw) return res;

    var tokens = splitCode(raw);

    /* 还没成音节（b、t、zh…）：按前缀把能接上的字和词先摆出来 */
    if (!tokens) {
      var seenP = Object.create(null);
      var early = [];
      function pushP(text, py, kind, score, rank) {
        if (!text || seenP[text]) return;
        seenP[text] = 1;
        early.push({
          text: text, py: py || '', kind: kind,
          score: score + (weightOf ? weightOf(text) : 0), rank: rank
        });
      }
      for (var p = 0; p < words.length && early.length < 24; p++) {
        var wp = words[p];
        if (wp.code.length > raw.length && wp.code.indexOf(raw) === 0) {
          pushP(wp.w, wp.p.join(' '), 'prefix', wp.score, 1);
        }
      }
      var sylHit = 0;
      fullByCode.forEach(function (py, code) {
        if (sylHit >= 8) return;
        if (code.indexOf(raw) !== 0 || code === raw) return;
        sylHit++;
        charCandidates(py, 4).forEach(function (c) {
          pushP(c.text, c.py, 'char', c.score, 0.9);
        });
      });
      early.sort(function (a, b) {
        if (b.rank !== a.rank) return b.rank - a.rank;
        return b.score - a.score;
      });
      res.code = raw;
      res.list = early.slice(0, 24);
      if (!res.list.length) res.note = '本时空无此音';
      return res;
    }

    res.tokens = tokens.map(function (t) {
      var d = PS ? PS.detail(t.py) : null;
      return { code: t.code, full: t.full, py: t.py, short: t.short, detail: d };
    });

    var joined = tokens.map(function (t) { return t.full; }).join('');
    res.code = joined;

    tokens.forEach(function (t) {
      if (t.short) res.hints.push({ from: t.code, to: t.full });
    });

    var seen = Object.create(null);
    var out = [];

    function push(text, py, kind, score, rank) {
      if (!text || seen[text]) return;
      seen[text] = 1;
      out.push({
        text: text,
        py: py || '',
        kind: kind,
        score: score + (weightOf ? weightOf(text) : 0),
        rank: rank
      });
    }

    /* 1. 整词精确 */
    (byCode[joined] || []).forEach(function (e) {
      push(e.w, e.p.join(' '), 'word', e.score, 3);
    });

    /* 2. 单音节：直接给字（字按字频排） */
    if (tokens.length === 1) {
      charCandidates(tokens[0].py, 14).forEach(function (c) {
        push(c.text, c.py, 'char', c.score, 3.2);
      });
    }

    /* 3. 整句切分：必须至少命中一个词，否则就是在硬凑串 */
    var sent = bestSentence(tokens);
    if (sent && sent.words > 0) push(sent.text, sent.py, 'sentence', sent.score, 1);

    /* 4. 开头音节的字，保证多音节编码也有字可选 */
    if (tokens.length > 1) {
      charCandidates(tokens[0].py, 4).forEach(function (c) {
        push(c.text, c.py, 'char', c.score, 0.8);
      });
    }

    /* 5. 词条前缀补全 */
    var prefixCount = 0;
    for (var i = 0; i < words.length && prefixCount < 14; i++) {
      var e2 = words[i];
      if (e2.code.length > joined.length && e2.code.indexOf(joined) === 0) {
        push(e2.w, e2.p.join(' '), 'prefix', e2.score, 0.5);
        prefixCount++;
      }
    }

    out.sort(function (a, b) {
      if (b.rank !== a.rank) return b.rank - a.rank;
      return b.score - a.score;
    });

    res.list = out.slice(0, 36);
    if (!out.length) res.note = '没有候选';
    return res;
  }

  window.CinputEngine = {
    queryPingshu: queryPingshu,
    pingshuTokens: pingshuTokens,
    splitCode: splitCode,
    codeOf: function (py) { return PS ? PS.codeOf(py) : null; },
    shortOf: function (py) { return PS ? PS.shortOf(py) : null; },
    pinyinOfCode: function (code) { return fullByCode.get(code) || null; },
    detailOf: function (py) { return PS ? PS.detail(py) : null; },
    hasCode: function (c) { return fullByCode.has(c); },

    /* 汉字 → 平输（倒查）：多音字给全部读音，去重后按读音顺序返回 */
    codesOfChar: function (ch) {
      var pys = charPy.get(ch);
      if (!pys || !PS) return [];
      var out = [], seen = Object.create(null);
      for (var i = 0; i < pys.length; i++) {
        var d = PS.detail(pys[i]);
        if (!d || seen[d.code]) continue;
        seen[d.code] = 1;
        out.push({ py: pys[i], detail: d, code: d.code, short: d.short });
      }
      return out;
    },

    hasChar: function (ch) { return charPy.has(ch); },

    stats: {
      chars: (DATA.chars || []).length,
      words: (DATA.words || []).length,
      syllables: SYLLABLES.size
    }
  };
})();
