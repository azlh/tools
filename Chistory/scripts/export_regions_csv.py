# -*- coding: utf-8 -*-
"""导出 C28（C 时空 21 世纪 / modern 区域图）区域表为 CSV，供表格软件复核。"""
import base64, re, json, csv, os, colorsys, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
t = open(os.path.join(ROOT, "js", "data.js"), encoding="utf-8").read()
b = base64.b64decode(re.search(r'window\.CData\s*=\s*"([^"]+)"', t).group(1))
regs = json.loads(re.search(r"window\.CRegions\s*=\s*(\[.*\]);", t, re.S).group(1))

GROUPS = {
    "EU": (203, 27, 52), "ME": (104, 25, 45), "SA": (268, 26, 48),
    "SE": (330, 33, 47), "AM": (46, 38, 52), "AF": (70, 10, 46), "EA": (14, 42, 46),
}
AM_WEST = {"北美西部", "墨西哥", "尤卡坦", "大哥伦比亚", "印加", "阿根廷"}
AM_EAST = {"巴西", "圭亚那", "加勒比", "北美东部", "地盾"}

def hsl(h, s, l):
    h = ((h % 360) + 360) % 360 / 360
    r, g, bl = colorsys.hls_to_rgb(h, l / 100, s / 100)
    return "#%02x%02x%02x" % (round(r * 255), round(g * 255), round(bl * 255))

ordc = collections.Counter()
rows = []
for r in regs:
    g = r["group"]
    if g == "AM":
        pal = (40, 42, 53) if r["key"] in AM_WEST else (66, 28, 43) if r["key"] in AM_EAST else GROUPS["AM"]
    else:
        pal = GROUPS.get(g, GROUPS["EU"])
    ordc[g] += 1
    o = ordc[g]
    dh = (((o * 137.5) % 360) / 360 - 0.5) * 26
    ds = (((o * 97) % 100) / 100 - 0.5) * 16
    dl = (((o * 61) % 100) / 100 - 0.5) * 17
    color = hsl(pal[0] + dh, max(12, pal[1] + ds), max(30, min(64, pal[2] + dl)))
    rows.append({
        "id": r["id"], "key": r["key"], "name": r["name"], "full": r["full"],
        "seat": r["seat"], "group": g, "lon": r["lon"], "lat": r["lat"],
        "cells": r["cells"], "km2": r["km2"], "color": color,
    })

out = os.path.join(ROOT, "docs", "c28-regions.csv")
with open(out, "w", encoding="utf-8-sig", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)
print("saved", out, len(rows), "regions")
