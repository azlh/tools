/**
 * 生成 js/lexicon.js —— Cinput 的词库构建脚本（开发期一次性运行，运行时不依赖）
 *
 * 用法：
 *   npm init -y
 *   npm i pinyin-pro @node-rs/jieba
 *   node scripts/build-lexicon.mjs
 *
 * 数据来源：
 *   - @node-rs/jieba 包内的 dict.txt（jieba 项目，MIT）提供词频与词性
 *   - pinyin-pro（MIT）提供注音，多音字按词上下文取音
 *
 * 产出格式：
 *   window.CINPUT_DATA = { chars: [[字, [读音...], 频次], ...], words: [[词, "yin jie", 频次], ...] }
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinyin } from 'pinyin-pro';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DICT = process.argv[2] || path.join(ROOT, 'node_modules/@node-rs/jieba/dict.txt');
const OUT = path.join(ROOT, 'js/lexicon.js');

/* 人名 / 其他专名不进词库，否则高频专名会把常用词挤掉 */
const DROP_POS = /^(nr|nz)/;

/* ① 这套设定里必须存在的词 */
const domain = [
  ['输入法', 9000], ['中文输入法', 6000], ['平行时空', 8200], ['时空', 7000],
  ['时间线', 7600], ['反切', 7000], ['切韵', 6400], ['候选', 6800],
  ['候选窗', 4200], ['上屏', 5200], ['词频', 4800], ['字频', 3600],
  ['简拼', 4600], ['全拼', 4200], ['词库', 5000], ['键位', 3600],
  ['键盘', 6200], ['汉字', 7200], ['拼音', 7400], ['声母', 4400],
  ['韵母', 4300], ['声调', 3800], ['部件', 4600], ['字根', 3400],
  ['源码', 3200], ['假说', 3000], ['档案', 3600], ['纪元', 3000],
  ['观测', 3200], ['延迟', 3000], ['同步率', 2400], ['本机词频', 2000],
  ['首选率', 2000], ['演示', 3400], ['浏览器', 3200], ['不需要', 3000],
  ['中国', 30000], ['中国人', 9000],
  /* 平输的招牌例子与正字词 */
  ['双床', 8000], ['平输', 9000], ['正字', 6000], ['省写', 5000],
  ['正字法', 4200], ['零声母', 3800], ['整体认读', 3000], ['旧拼音', 2600]
];

/* ② 口语短语：语料库偏书面，这些手写补进来 */
const phrases = [
  ['谢谢', 12000], ['谢谢你', 9000], ['明天见', 7000], ['不客气', 6000],
  ['对不起', 8000], ['没关系', 7000], ['再见', 6000], ['你好', 9000],
  ['大家好', 5000], ['早上好', 5000], ['晚上好', 4000], ['请问', 6000],
  ['为什么', 8000], ['怎么样', 7000], ['什么时候', 6000], ['在哪里', 5000],
  ['我爱你', 5000], ['我想你', 4000], ['不知道', 6000], ['没问题', 5000],
  ['好的', 5000], ['可以', 5000], ['一起', 5000], ['加油', 4000],
  ['辛苦了', 4000], ['生日快乐', 3000], ['新年快乐', 3000], ['一路顺风', 2000],
  ['好久不见', 3000], ['我来了', 3000], ['你还好吗', 2500], ['吃饭了吗', 2000],
  ['谢谢大家', 3000], ['请稍等', 2500], ['马上到', 2000], ['说不定', 3000],
  ['差不多', 4000], ['有意思', 3500], ['没意思', 2500], ['怎么办', 5000],
  ['怎么回事', 3000]
];

/* ---------------------------------------------------------------- 读取 */

const raw = fs.readFileSync(DICT, 'utf8').split('\n');
const rows = [];
for (const line of raw) {
  const t = line.trim();
  if (!t) continue;
  const [w, f, pos] = t.split(' ');
  if (!w || !/^[\u4e00-\u9fa5]+$/.test(w)) continue;
  if (pos && DROP_POS.test(pos)) continue;
  const freq = parseInt(f, 10);
  if (!Number.isFinite(freq) || freq <= 0) continue;
  rows.push([w, freq]);
}
rows.sort((a, b) => b[1] - a[1]);

const pick = (len, n) => rows.filter(([w]) => w.length === len).slice(0, n);

/* ③ 单字必须覆盖到的：平输演示里要用的例子字，语料排名靠后也要补进来 */
const charExtras = [
  '永', '乌', '哇', '喔', '翁', '鸭', '哟', '吟', '嘤', '吆', '窝',
  '思', '丝', '窘', '穷', '捐', '圈', '宣', '需', '居', '轻', '请',
  '双', '床', '鱼', '月', '云', '元', '自', '几', '只',
  '烟', '盐', '乌', '屋',
  /* 平输正字里必须有字可打的音节（sen / eng / en / ng …），
     缺一个字，那个音节就会退化成「死 + 嗯」这种假切分 */
  '森', '恩', '鞥', '嗯', '呣', '噷', '哼', '欸', '哦', '羊', '昂',
  '嫩', '囊', '剖', '咯', '唷'
];

const w2 = pick(2, 4200);
const w3 = pick(3, 500);
const w4 = pick(4, 260);

/* 单字在词里出现过，才算「活字」；单字频次本身噪声太大 */
const strong = new Set();
const evidence = new Map();
for (const [w, f] of [...w2, ...w3, ...w4]) {
  for (const ch of w) {
    strong.add(ch);
    evidence.set(ch, (evidence.get(ch) || 0) + f);
  }
}

const charMap = new Map();
for (const [w, f] of pick(1, 1800)) {
  if (!strong.has(w) && f < 8000) continue;
  charMap.set(w, f);
}

/* 单字表按「字频」取，但 jieba 的单字行缺失了不少常用字（连、金、司、江…）。
   这些字在词里高频出现，却因此打不出来，也反查不到——按词证据补回来。 */
for (const [ch, ev] of evidence) {
  if (charMap.has(ch)) continue;
  charMap.set(ch, Math.min(ev, 30000) / 3);
}

for (const w of charExtras) if (!charMap.has(w)) charMap.set(w, 900);

/* 排序：字频 + 词里出现的证据（封顶，避免个别字被词频灌爆） */
const charScore = ([w, f]) => f + Math.min(evidence.get(w) || 0, 400000) / 6;
const chars = [...charMap.entries()].sort((a, b) => charScore(b) - charScore(a));

/* -------------------------------------------------------------- 组装 */

const out = { chars: [], words: [] };

for (const [w, f] of chars) {
  const pys = pinyin(w, { toneType: 'none', multiple: true, type: 'array', v: true });
  const uniq = [...new Set(pys.filter((p) => /^[a-z]+$/.test(p)))];
  if (!uniq.length) continue;
  out.chars.push([w, uniq, f]);
}

const pushWord = (w, f) => {
  const pys = pinyin(w, { toneType: 'none', type: 'array', v: true });
  if (!pys.every((p) => /^[a-z]+$/.test(p))) return;
  const exist = out.words.find((row) => row[0] === w);
  if (exist) exist[2] = Math.max(exist[2], f);
  else out.words.push([w, pys.join(' '), f]);
};

for (const [w, f] of [...w2, ...w3, ...w4]) pushWord(w, f);
for (const [w, f] of [...domain, ...phrases]) pushWord(w, f);

out.chars.sort((a, b) => b[2] - a[2]);
out.words.sort((a, b) => b[2] - a[2]);

const header = `// 词库数据（构建产物，请勿手改）
// 来源：jieba dict.txt 词频（已剔除专名） + pinyin-pro 注音 + 手工口语短语
// 由 scripts/build-lexicon.mjs 生成，生成时间：${new Date().toISOString().slice(0, 10)}
// 条目：单字 ${out.chars.length}，词 ${out.words.length}
`;

const body = `${header}
window.CINPUT_DATA = {
  chars: ${JSON.stringify(out.chars)},
  words: ${JSON.stringify(out.words)}
};
`;

fs.writeFileSync(OUT, body, 'utf8');

const syl = new Set();
for (const [, p] of out.words) p.split(' ').forEach((s) => syl.add(s));
for (const [, ps] of out.chars) ps.forEach((s) => syl.add(s));

console.log(
  `chars ${out.chars.length} · words ${out.words.length} · syllables ${syl.size} · ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`
);

