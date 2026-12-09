# -*- coding: utf-8 -*-
"""
把 js/base.js 的基准陆海掩膜套到所有已有断面：js/data.js、js/hist.js、js/real.js。
只改"水 / 陆"的归属，不动任何政权的名字、颜色与地块归属：
  · 基准是水的格 -> 0（水域）
  · 基准是陆、原来是水的格 -> 255（无国陆地）
同时按新格子数重算每个政权的 cells / km2，并在 real.js 的 21 世纪补上马尔代夫。

用法： python scripts/apply_base.py [--dry]
"""
import json, os, re, sys, base64

import numpy as np
import json5   # js/hist.js、js/real.js 是 JS 对象字面量（键没引号），用 json5 读

HERE = os.path.dirname(os.path.abspath(__file__))
JS = os.path.join(HERE, "..", "js")
CELL, LON0, LAT0, COLS, ROWS = 0.5, -180.0, 84.0, 720, 280
VOID = 255
N = COLS * ROWS
LATS = LAT0 - (np.arange(ROWS) + 0.5) * CELL
CELL_KM2 = np.repeat(((CELL * 111.32) ** 2 * np.cos(np.radians(LATS)))[:, None], COLS, axis=1)

DRY = "--dry" in sys.argv


def read(name):
    return open(os.path.join(JS, name), encoding="utf-8").read()


def load_base():
    src = read("base.js")
    b64 = re.search(r'window\.CBase = "([^"]+)"', src).group(1)
    return np.frombuffer(base64.b64decode(b64), dtype=np.uint8).reshape(ROWS, COLS)


def decode_rle(s):
    out = np.zeros(N, dtype=np.uint8)
    i = 0
    for part in s.split(","):
        if not part:
            continue
        k, c = part.split(":")
        k = int(k); c = int(c)
        out[i:i + c] = k
        i += c
    assert i == N, i
    return out


def encode_rle(a):
    out = []
    prev = int(a[0]); cnt = 1
    for v in a[1:]:
        v = int(v)
        if v == prev:
            cnt += 1
        else:
            out.append("%d:%d" % (prev, cnt)); prev = v; cnt = 1
    out.append("%d:%d" % (prev, cnt))
    return ",".join(out)


def apply_mask(arr, base):
    a = arr.reshape(-1).copy()
    water = base.reshape(-1) == 0
    land = base.reshape(-1) == 1
    a[water] = 0
    a[land & (a == 0)] = VOID
    return a.reshape(arr.shape)


def recount(regions, arr):
    flat = arr.reshape(-1)
    km = CELL_KM2.reshape(-1)
    for r in regions:
        m = flat == r["id"]
        n = int(m.sum())
        r["cells"] = n
        r["km2"] = int(round(float(km[m].sum()), -3)) if n else 0


def patch_data(base):
    src = read("data.js")
    b64 = re.search(r'window\.CData = "([^"]+)"', src).group(1)
    arr = np.frombuffer(base64.b64decode(b64), dtype=np.uint8).reshape(ROWS, COLS)
    new = apply_mask(arr, base)
    regs = json.loads(re.search(r'window\.CRegions = (\[.*?\]);', src, re.S).group(1))
    recount(regs, new)
    b64n = base64.b64encode(new.tobytes()).decode("ascii")
    out = src.replace(b64, b64n)
    out = re.sub(r'window\.CRegions = \[.*?\];',
                 "window.CRegions = %s;" % json.dumps(regs, ensure_ascii=False), out, flags=re.S)
    diff = int((arr != new).sum())
    print("data.js: 改 %d 格，区域 %d 个" % (diff, len(regs)))
    if not DRY:
        open(os.path.join(JS, "data.js"), "w", encoding="utf-8").write(out)


def patch_table_file(name, var, base):
    src = read(name)
    body = re.search(r'window\.%s = (\{.*\});' % var, src, re.S).group(1)
    tables = json5.loads(body)
    total = 0
    for k, t in tables.items():
        arr = decode_rle(t["rle"])
        new = apply_mask(arr, base)
        total += int((arr != new).sum())
        recount(t["regions"], new)
        t["n"] = len(t["regions"])
        t["rle"] = encode_rle(new)
    print("%s: %d 个断面，改 %d 格" % (name, len(tables), total))
    return tables


def write_table_file(name, var, tables):
    src = read(name)
    head = src[:src.index("window.%s" % var)]
    open(os.path.join(JS, name), "w", encoding="utf-8").write(
        head + "window.%s = %s;\n" % (var, json.dumps(tables, ensure_ascii=False, separators=(",", ":"))))


def add_maldives(tables, base):
    """real.js 的 21 世纪补马尔代夫：从无国陆地/海洋里切出 3 格给它（重复运行不会重复添加）"""
    t = tables["21"]
    if any(r["n"] == "马尔代夫" for r in t["regions"]):
        return tables
    arr = decode_rle(t["rle"])
    cells = []
    for lon, lat in ((73.4, 6.8), (73.4, 4.2), (73.2, 0.6)):
        r = int((LAT0 - lat) / CELL); c = int((lon - LON0) / CELL)
        i = r * COLS + c
        if base[r, c] == 1:
            cells.append(i)
    if not cells:
        print("!! 马尔代夫没有可用的陆地格")
        return tables
    new_id = max(r["id"] for r in t["regions"]) + 1
    for i in cells:
        arr[i] = new_id
    t["regions"].append({
        "id": new_id, "n": "马尔代夫", "g": "SA", "s": "马累",
        "f": "马尔代夫共和国", "lon": 73.4, "lat": 4.2,
        "cells": len(cells), "km2": int(round(float(CELL_KM2.reshape(-1)[np.array(cells)].sum()), -3)),
    })
    t["regions"].sort(key=lambda r: r["id"])
    t["n"] = len(t["regions"])
    t["rle"] = encode_rle(arr)
    print("real.js 21 世纪：新增 马尔代夫 id=%d，%d 格，共 %d 个政权" % (new_id, len(cells), t["n"]))
    return tables


def main():
    base = load_base()
    print("基准：陆地 %d 格 / 水域 %d 格" % (int(base.sum()), int((base == 0).sum())))
    patch_data(base)
    hist = patch_table_file("hist.js", "CHist", base)
    real = patch_table_file("real.js", "CReal", base)
    before = len(real["21"]["regions"])
    real = add_maldives(real, base)
    print("real.js: 21 世纪政权 %d -> %d" % (before, len(real["21"]["regions"])))
    if not DRY:
        write_table_file("hist.js", "CHist", hist)
        write_table_file("real.js", "CReal", real)


if __name__ == "__main__":
    main()
