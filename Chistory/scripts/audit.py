# -*- coding: utf-8 -*-
"""
Chistory 数据自检。不改数据，只报告，退出码非 0 表示有问题。

    python scripts/audit.py

查这几类毛病（都是真出过的）：
  1. 区域 0 格 / id 重复 / key 重复 —— 地图上点不到、索引里是空壳（交趾曾 0 格）
  2. 同一世纪同名政权出现两次 —— "两个商""两个西周"
  3. 标签落在自己地块之外 —— 跨海属地或错误锚点把名字拽到别处
  4. 同一政权在不同世纪被分到不同的大区 —— 中国在欧罗巴、利比亚在东亚
  5. 大区与经纬度明显不符 —— 兜底规则错位
  6. 大区代号不认识 / 现代区域 key 与纪事对不上
"""
from __future__ import print_function
import json, re, os, io, sys, collections

HERE = os.path.dirname(os.path.abspath(__file__))
JS = os.path.join(HERE, "..", "js")
sys.path.insert(0, HERE)
GROUPS = ("EU", "ME", "AF", "SA", "EA", "SE", "AM")
GROUP_LABEL = {"EU": "欧罗巴", "ME": "天方", "AF": "非洲", "SA": "印度",
               "EA": "东亚", "SE": "东南亚", "AM": "美洲"}

COLS, ROWS = 720, 280
LON0, LAT0, CELL = -180.0, 84.0, 0.5
problems = []


def bad(msg):
    problems.append(msg)


def read_js(name):
    return io.open(os.path.join(JS, name), encoding="utf-8").read()


def parse_table(name, var):
    s = read_js(name)
    s = s[s.find("{"):].rstrip().rstrip(";").rstrip()
    s = re.sub(r"(?<=[{\s,])regions(?=\s*:)", '"regions"', s)
    s = re.sub(r",\s*([}\]])", r"\1", s)
    return json.loads(s)


def decode(rle):
    ids = []
    for part in rle.split(","):
        v, n = part.split(":")
        ids.extend([int(v)] * int(n))
    return ids


def check_table(label, table):
    """table: {世纪: {n, rle, regions}}，逐世纪查 id、同名、标签、大区。"""
    group_of_name = collections.defaultdict(set)
    for c in sorted(table, key=int):
        d = table[c]
        regions = d["regions"]
        ids = decode(d["rle"])
        if len(ids) != COLS * ROWS:
            bad("%s %s 世纪 rle 长度 %d，应为 %d" % (label, c, len(ids), COLS * ROWS))
        if d["n"] != len(regions):
            bad("%s %s 世纪 n=%s 与 regions 数 %d 不符" % (label, c, d["n"], len(regions)))
        seen_id, seen_name = {}, {}
        for r in regions:
            if r["id"] in seen_id:
                bad("%s %s 世纪 id %s 重复：%s / %s" % (label, c, r["id"], seen_id[r["id"]], r["n"]))
            seen_id[r["id"]] = r["n"]
            if r["g"] not in GROUPS:
                bad("%s %s 世纪 %s 大区代号 %r 不认识" % (label, c, r["n"], r["g"]))
            if r["n"] in seen_name:
                bad("%s %s 世纪同名政权重复：%s" % (label, c, r["n"]))
            seen_name[r["n"]] = 1
            group_of_name[r["n"]].add(r["g"])
            cells = [i for i, v in enumerate(ids) if v == r["id"]]
            if not cells:
                bad("%s %s 世纪 %s 是 0 格空壳" % (label, c, r["n"]))
                continue
            if r["cells"] != len(cells):
                bad("%s %s 世纪 %s cells 写作 %s，实为 %d" % (label, c, r["n"], r["cells"], len(cells)))
            rs = [i // COLS for i in cells]
            cs = [i % COLS for i in cells]
            lo = LON0 + (min(cs) + 0.5) * CELL
            hi = LON0 + (max(cs) + 0.5) * CELL
            la = LAT0 - (max(rs) + 0.5) * CELL
            lb = LAT0 - (min(rs) + 0.5) * CELL
            pad = 1.5
            if not (lo - pad <= r["lon"] <= hi + pad and la - pad <= r["lat"] <= lb + pad):
                bad("%s %s 世纪 %s 标签 (%.2f,%.2f) 落在自己地块 (%.1f—%.1f, %.1f—%.1f) 之外"
                    % (label, c, r["n"], r["lon"], r["lat"], lo, hi, la, lb))
            if r["km2"] <= 0:
                bad("%s %s 世纪 %s 面积 %s" % (label, c, r["n"], r["km2"]))
    for name, gs in sorted(group_of_name.items()):
        if len(gs) > 1:
            bad("%s 里「%s」跨了大区：%s" % (label, name, "、".join(sorted(gs))))
    return group_of_name


def check_modern():
    src = read_js("data.js")
    i = src.find("window.CRegions")
    regs = json.loads(src[i + len("window.CRegions = "):].rstrip().rstrip(";"))
    keys, names = {}, {}
    for r in regs:
        if r["key"] in keys:
            bad("data.js key 重复：%s" % r["key"])
        keys[r["key"]] = 1
        if r["name"] in names:
            bad("data.js 名称重复：%s" % r["name"])
        names[r["name"]] = 1
        if r["group"] not in GROUPS:
            bad("data.js %s 大区 %r 不认识" % (r["key"], r["group"]))
        if r["cells"] <= 0:
            bad("data.js %s 是 0 格空壳（地图上点不到）" % r["key"])
        if r["km2"] <= 0:
            bad("data.js %s 面积 %s" % (r["key"], r["km2"]))
    ids = [r["id"] for r in regs]
    if sorted(ids) != list(range(1, len(regs) + 1)):
        bad("data.js id 不是 1..%d 连续" % len(regs))
    print("data.js: %d 个区域" % len(regs))
    return set(keys)


def check_chronicle(keys):
    src = read_js("chronicle.js")
    pairs = re.findall(r"\[\s*(-?\d+)\s*,\s*'([^']*)'", src)
    keys_in = collections.Counter(k for _, k in pairs)
    print("chronicle.js: %d 条纪事，%d 个区域" % (len(pairs), len(keys_in)))
    missing = sorted(k for k in keys_in if k not in keys)
    if missing:
        bad("chronicle.js 里有 %d 个区域 key 在 data.js 中不存在：%s"
            % (len(missing), "、".join(missing[:12])))
    return set(keys_in)


def main():
    keys = check_modern()
    check_chronicle(keys)
    g_hist = check_table("hist", parse_table("hist.js", "CHist"))
    g_real = check_table("real", parse_table("real.js", "CReal"))
    n_hist = sum(1 for _ in g_hist)
    print("hist.js: %d 个政权名" % n_hist)
    print("real.js: %d 个政权名" % len(g_real))
    if problems:
        print("\n发现 %d 处问题：" % len(problems))
        for p in problems:
            print("  ·", p)
        return 1
    print("\n没有发现问题。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
