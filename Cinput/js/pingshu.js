/* ==========================================================================
   pingshu.js — 平输：这条时间线的汉字拉丁化方案
   --------------------------------------------------------------------------
   1956 年，那条时间线通过了另一份方案。它把字母重新分配了一遍：

     声母   zh = j    ch = q    sh = x
            j  = zi   q  = ci   x  = si
            zhi = j   chi = q   shi = x   ri = r   zi = z   ci = c   si = s
     韵母   ü  = y    ng = w
            ao = au   iu = iou   ui = uei   ong = ow   eng = ew   ang = aw
            ian = ien（带介音 i 的 an 读 en）；不带介音的 an 才是 an

   y 不再作声母（它去当 ü 了），w 也不再作声母（它去当 ng 了），
   空出来的零声母位置交给 i / u / ü 自己顶：

     一 = i   乌 = u   鱼 = y   文 = un   翁 = uw   永 = yw   烟 = ien   元 = yen

   平输还允许「省写」，和拼音的 ui / iu 是同一个道理：正字是完整的，
   打的时候可以少按一个键，候选窗会把完整写法提示出来。

     ew  → w     等 dew 打 dw
     en  → n     本 ben 打 bn
     uei → ui    随 suei 打 sui
     iou → iu    六 liou 打 liu
     ziyen → zyen   捐（zi + yen，省掉合并出来的那个 i）

   本文件只做「音节 ↔ 正字」的换算，不碰词库与排序。
   ========================================================================== */

(function (root) {
  'use strict';

  /* 声母：平输拼写 */
  var INI = {
    b: 'b', p: 'p', m: 'm', f: 'f', d: 'd', t: 't', n: 'n', l: 'l',
    g: 'g', k: 'k', h: 'h',
    j: 'zi', q: 'ci', x: 'si',
    zh: 'j', ch: 'q', sh: 'x',
    r: 'r', z: 'z', c: 'c', s: 's'
  };

  /* 声母识别顺序：先双字母，再单字母 */
  var INI_KEYS = ['zh', 'ch', 'sh', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l',
    'g', 'k', 'h', 'j', 'q', 'x', 'r', 'z', 'c', 's'];

  /* 韵母（v = ü）：平输拼写
     an 只在没有介音 i 时才是真 an（安 an、三 san）；一旦前面带介音 i，
     实际读的是 en，所以 ian 一律写 ien：见 = zien、天 = tien、烟 = ien。
     ü 系同理：üan = yen（元 yen、捐 ziyen）。 */
  var FIN = {
    a: 'a', o: 'o', e: 'e', ai: 'ai', ei: 'ei', er: 'er',
    ao: 'au', ou: 'ou',
    an: 'an', en: 'en', ang: 'aw', eng: 'ew', ong: 'ow',
    i: 'i', ia: 'ia', io: 'io', ie: 'ie',
    iao: 'iau', iou: 'iou', ian: 'ien', in: 'in',
    iang: 'iaw', ing: 'iw', iong: 'yw',
    u: 'u', ua: 'ua', uo: 'uo', uai: 'uai', uei: 'uei',
    uan: 'uan', uen: 'un', uang: 'uaw', ueng: 'uw',
    v: 'y', ve: 'ye', van: 'yen', vn: 'yn'
  };

  /* 整体认读：翘舌、平舌、r 都只写声母一个字 */
  var APICAL = {
    zhi: 'j', chi: 'q', shi: 'x', ri: 'r',
    zi: 'z', ci: 'c', si: 's'
  };

  /* 零声母：i / u / ü 自己顶格写。
     值是 [拼音韵母, 平输正字]。 */
  var ZERO = {
    a: ['a', 'a'], o: ['o', 'o'], e: ['e', 'e'],
    ai: ['ai', 'ai'], ei: ['ei', 'ei'], er: ['er', 'er'],
    ao: ['ao', 'au'], ou: ['ou', 'ou'],
    an: ['an', 'an'], en: ['en', 'en'], ang: ['ang', 'aw'], eng: ['eng', 'ew'],
    yi: ['i', 'i'], ya: ['ia', 'ia'], yo: ['io', 'io'], ye: ['ie', 'ie'],
    yao: ['iao', 'iau'], you: ['iou', 'iou'], yan: ['ian', 'ien'],
    yin: ['in', 'in'], yang: ['iang', 'iaw'], ying: ['ing', 'iw'], yong: ['iong', 'yw'],
    wu: ['u', 'u'], wa: ['ua', 'ua'], wo: ['uo', 'uo'], wai: ['uai', 'uai'],
    wei: ['uei', 'uei'], wan: ['uan', 'uan'], wen: ['uen', 'un'],
    wang: ['uang', 'uaw'], weng: ['ueng', 'uw'],
    yu: ['v', 'y'], yue: ['ve', 'ye'], yuan: ['van', 'yen'], yun: ['vn', 'yn']
  };

  /* 拼音省写还原成底层韵母（j/q/x 后的 u 其实是 ü） */
  function canonFinal(ini, fin) {
    var palatal = (ini === 'j' || ini === 'q' || ini === 'x');
    if (palatal) {
      if (fin === 'u') return 'v';
      if (fin === 'ue') return 've';
      if (fin === 'uan') return 'van';
      if (fin === 'un') return 'vn';
    } else if (ini === 'n' || ini === 'l') {
      if (fin === 'ue') return 've';
      if (fin === 'un') return 'uen';
    } else {
      if (fin === 'un') return 'uen';
    }
    if (fin === 'iu') return 'iou';
    if (fin === 'ui') return 'uei';
    return fin;
  }

  /**
   * 一个拼音音节 → 平输正字
   * @returns {{py,code,short,ini,iniCode,fin,finCode,apical?,zero?}|null}
   */
  function detail(py) {
    if (!py) return null;
    py = String(py).toLowerCase();

    if (APICAL[py]) {
      return {
        py: py, code: APICAL[py], short: null,
        ini: '', iniCode: '', fin: '', finCode: '',
        apical: true
      };
    }

    if (ZERO[py]) {
      var z = ZERO[py];
      var d0 = {
        py: py, code: z[1], short: null,
        ini: '', iniCode: '', fin: z[0], finCode: z[1],
        zero: true
      };
      d0.short = shortOfDetail(d0);
      return d0;
    }

    var ini = '', rest = '';
    for (var i = 0; i < INI_KEYS.length; i++) {
      var k = INI_KEYS[i];
      if (py.length > k.length && py.indexOf(k) === 0) { ini = k; rest = py.slice(k.length); break; }
    }
    if (!ini) return null;

    var fin = canonFinal(ini, rest);
    if (!FIN[fin]) return null;

    var iniCode = INI[ini];
    var finCode = FIN[fin];
    var code = iniCode + finCode;

    /* zi / ci / si 后面接 i 开头的韵母：重复的 i 合成一个
       几 = zi + i → zi，见 = zi + ien → zien，穷 = ci + yw → ciyw */
    if (iniCode.charAt(iniCode.length - 1) === 'i' && finCode.charAt(0) === 'i') {
      code = iniCode + finCode.slice(1);
    }

    var d = {
      py: py, code: code, short: null,
      ini: ini, iniCode: iniCode, fin: fin, finCode: finCode
    };
    d.short = shortOfDetail(d);
    return d;
  }

  /**
   * 省写规则：正字 → 允许少按一个键的写法
   *   ew  → w      等 dew → dw
   *   en  → n      本 ben → bn
   *   uei → ui     随 suei → sui
   *   iou → iu     六 liou → liu
   *   ziy → zy     ／ ziyen → zyen（zi/ci/si 撞 ü 类韵母，省掉合并的 i）
   */
  function shortOfDetail(d) {
    if (!d || d.apical) return null;
    var code = d.code, fin = d.fin;

    if ((d.iniCode === 'zi' || d.iniCode === 'ci' || d.iniCode === 'si') &&
        fin && fin.charAt(0) === 'v') {
      return d.iniCode.charAt(0) + d.finCode;
    }
    if (fin === 'eng' && /ew$/.test(code)) return code.slice(0, -2) + 'w';
    if (fin === 'en' && /en$/.test(code)) return code.slice(0, -2) + 'n';
    if (fin === 'uei') return code.slice(0, -3) + 'ui';
    if (fin === 'iou') return code.slice(0, -3) + 'iu';
    return null;
  }

  function codeOf(py) {
    var d = detail(py);
    return d ? d.code : null;
  }

  function shortOf(py) {
    var d = detail(py);
    return d ? d.short : null;
  }

  /* 给侧栏「正字对照」用的一张表 */
  var RULES = [
    { k: 'j / q / x', v: 'zh / ch / sh', eg: '只 j · 吃 q · 是 x' },
    { k: 'zi / ci / si', v: 'j / q / x', eg: '几 zi · 七 ci · 西 si' },
    { k: 'z / c / s', v: 'zi / ci / si', eg: '自 z · 次 c · 丝 s' },
    { k: 'y', v: 'ü', eg: '鱼 y · 月 ye · 元 yen · 云 yn' },
    { k: 'w', v: 'ng（韵尾）', eg: '光 guaw · 东 dow · 永 yw' },
    { k: 'i / u', v: 'yi / wu', eg: '一 i · 乌 u' },
    { k: 'ian → ien', v: '带介音 i 的 an 读 en', eg: '见 zien · 天 tien · 烟 ien' },
    { k: 'an', v: '只有不带介音才是真 an', eg: '安 an · 三 san · 半 ban' },
    { k: 'au / iou / uei', v: 'ao / iu / ui', eg: '好 hau · 六 liou · 随 suei' },
    { k: 'ew → w', v: '省写：等 dew 可打 dw', eg: '风 few 打 fw' },
    { k: 'en → n', v: '省写：本 ben 可打 bn', eg: '门 men 打 mn' },
    { k: 'uei → ui', v: '省写：随 suei 可打 sui', eg: '水 xuei 打 xui' },
    { k: 'iou → iu', v: '省写：六 liou 可打 liu', eg: '就 ziou 打 ziu' },
    { k: 'ziy → zy', v: '省写：捐 ziyen 可打 zyen', eg: '全 ciyen 打 cyen' }
  ];

  var API = {
    INI: INI,
    FIN: FIN,
    ZERO: ZERO,
    APICAL: APICAL,
    RULES: RULES,
    detail: detail,
    codeOf: codeOf,
    shortOf: shortOf,
    canonFinal: canonFinal
  };

  root.Pingshu = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
