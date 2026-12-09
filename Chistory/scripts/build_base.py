# -*- coding: utf-8 -*-
"""
Chistory 基准陆海图构建脚本

生成 js/base.js 里的 window.CBase —— 一张 720x280 的 0/1 掩膜：
  0 = 水域（海、湖、内陆海）
  1 = 陆地
它只描述"哪里是陆地、哪里是水"，与任何时代、任何政权无关，是所有时间点的底层。

做法：
  1. 用 Natural Earth 50m land 栅格化成初始陆地（湖泊在内陆，因此先算成陆地）；
  2. 补洞：把离海 3 格以上、被陆地整圈包围的空洞填成陆地
     （北非沙漠、马达加斯加、尼泊尔这类单点漏格都是这么来的）；
  3. 挖湖：Natural Earth 50m lakes 里面积够大的湖一律记成水域
     （五大湖、贝加尔、维多利亚、坦噶尼喀、马拉维、青海湖、鄱阳湖……）；
  4. 手工补点：Maldives 这类在 0.5° 网格上会被漏掉的低平岛国。

用法： python scripts/build_base.py
依赖： shapely, numpy
"""
import json, os, base64, sys
from collections import deque

import numpy as np
from shapely.geometry import shape
from shapely import contains_xy

HERE = os.path.dirname(os.path.abspath(__file__))
GEO = os.path.join(HERE, "geodata")
OUT = os.path.join(HERE, "..", "js", "base.js")

CELL, LON0, LAT0, COLS, ROWS = 0.5, -180.0, 84.0, 720, 280
LONS = LON0 + (np.arange(COLS) + 0.5) * CELL
LATS = LAT0 - (np.arange(ROWS) + 0.5) * CELL
X, Y = np.meshgrid(LONS, LATS)

# 离海多少格以内的空洞算"海岸缝隙"（保留成水）；更深的空洞算漏格，填成陆地
HOLE_DEPTH = 3
# 湖泊最小面积（平方度）：0.12 ≈ 1.5 万 km²，再小的湖泊在 0.5° 网格里撑不满一格
LAKE_MIN_AREA = 0.12

# 手工补的陆地格：(经度, 纬度)，落在哪个格就补哪个格
FORCE_LAND = [
    (73.4, 6.8),    # 马尔代夫 北部环礁
    (73.4, 4.2),    # 马尔代夫 马累
    (73.2, 0.6),    # 马尔代夫 阿杜环礁
    (55.5, -21.1),  # 留尼汪
    (57.5, -20.2),  # 毛里求斯
    (55.5, -4.6),   # 塞舌尔 马埃岛
]
# 手工挖掉的水域格：(经度, 纬度)
FORCE_WATER = []


def mask_from_geojson(path, min_area=0.0):
    """把 geojson 里所有多边形栅格化成布尔掩膜"""
    d = json.load(open(path, encoding="utf-8"))
    m = np.zeros((ROWS, COLS), dtype=bool)
    n = 0
    for f in d["features"]:
        g = shape(f["geometry"])
        polys = list(g.geoms) if g.geom_type == "MultiPolygon" else [g]
        for p in polys:
            if p.area < min_area:
                continue
            minx, miny, maxx, maxy = p.bounds
            if maxy < LATS[-1] or miny > LATS[0]:
                continue
            c0 = max(0, int((minx - LON0) / CELL) - 1)
            c1 = min(COLS, int((maxx - LON0) / CELL) + 2)
            r0 = max(0, int((LAT0 - maxy) / CELL) - 1)
            r1 = min(ROWS, int((LAT0 - miny) / CELL) + 2)
            if c1 <= c0 or r1 <= r0:
                continue
            m[r0:r1, c0:c1] |= contains_xy(p.simplify(0.01), X[r0:r1, c0:c1], Y[r0:r1, c0:c1])
            n += 1
    print("  %s: %d 个多边形" % (os.path.basename(path), n))
    return m


def ocean_distance(land):
    """每格到最近水域的曼哈顿步数（多源 BFS）"""
    dist = np.full((ROWS, COLS), 10 ** 6, dtype=np.int32)
    q = deque()
    for r in range(ROWS):
        for c in range(COLS):
            if not land[r, c]:
                dist[r, c] = 0
                q.append((r, c))
    while q:
        r, c = q.popleft()
        d = dist[r, c] + 1
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nr, nc = r + dr, c + dc
            if 0 <= nr < ROWS and 0 <= nc < COLS and dist[nr, nc] > d:
                dist[nr, nc] = d
                q.append((nr, nc))
    return dist


def fill_deep_holes(land):
    """把被陆地包围、且离海超过 HOLE_DEPTH 格的水格填成陆地"""
    dist = ocean_distance(land)
    holes = (~land) & (dist > HOLE_DEPTH)
    n = int(holes.sum())
    if n:
        land = land | holes
    return land, n


def carve_lakes(land, lake_mask, lake_tiny):
    """湖一律算水域；面积不够撑满一格的小湖，占住它中心所在的格"""
    water = lake_mask | lake_tiny
    holes = land & water
    return land & ~water, int(holes.sum())


def small_lake_cells():
    """给撑不满一格的小湖保底：面积 >= 0.05 且栅格化后没有格子的湖，取中心格"""
    d = json.load(open(os.path.join(GEO, "ne_50m_lakes.geojson"), encoding="utf-8"))
    m = np.zeros((ROWS, COLS), dtype=bool)
    names = []
    for f in d["features"]:
        g = shape(f["geometry"])
        polys = list(g.geoms) if g.geom_type == "MultiPolygon" else [g]
        area = sum(p.area for p in polys)
        if area < LAKE_MIN_AREA:
            continue
        sub = np.zeros((ROWS, COLS), dtype=bool)
        for p in polys:
            # 细长、偏小的湖（坦噶尼喀、马拉维、贝加尔、鄱阳湖）常常撑不满一格，
            # 先外扩一点再栅格化；大湖本身够宽，不必扩，免得把湖画胖一圈
            if area < 1.0:
                p = p.buffer(0.1)
            minx, miny, maxx, maxy = p.bounds
            c0 = max(0, int((minx - LON0) / CELL) - 1)
            c1 = min(COLS, int((maxx - LON0) / CELL) + 2)
            r0 = max(0, int((LAT0 - maxy) / CELL) - 1)
            r1 = min(ROWS, int((LAT0 - miny) / CELL) + 2)
            if c1 <= c0 or r1 <= r0:
                continue
            sub[r0:r1, c0:c1] |= contains_xy(p.simplify(0.01), X[r0:r1, c0:c1], Y[r0:r1, c0:c1])
        if not sub.any():
            # 取中心点所在格
            cen = max(polys, key=lambda p: p.area).centroid
            r = int((LAT0 - cen.y) / CELL)
            c = int((cen.x - LON0) / CELL)
            if 0 <= r < ROWS and 0 <= c < COLS:
                sub[r, c] = True
                names.append(f["properties"].get("name"))
        m |= sub
    return m, names


def main():
    print("栅格化：")
    land = mask_from_geojson(os.path.join(GEO, "land.geojson"))
    print("  初始陆地格:", int(land.sum()))
    land, holes = fill_deep_holes(land)
    print("  补深层空洞:", holes, "格 ->", int(land.sum()))
    lake_mask, small = small_lake_cells()
    land, carved = carve_lakes(land, lake_mask, np.zeros_like(land))
    print("  挖湖:", carved, "格 ->", int(land.sum()), "（%d 个湖）" % len(small))
    for lon, lat in FORCE_LAND:
        r = int((LAT0 - lat) / CELL)
        c = int((lon - LON0) / CELL)
        land[r, c] = True
    for lon, lat in FORCE_WATER:
        r = int((LAT0 - lat) / CELL)
        c = int((lon - LON0) / CELL)
        land[r, c] = False
    print("  手工补点:", len(FORCE_LAND), "格 ->", int(land.sum()))

    ids = land.astype(np.uint8)
    b64 = base64.b64encode(ids.tobytes()).decode("ascii")
    lines = ["// 由 scripts/build_base.py 生成，请勿手工编辑",
             "// 720x280 基准陆海掩膜：0 = 水域（海 / 湖），1 = 陆地",
             "// 与时代无关，是所有时间点的底层；编辑器「基准图」读它",
             "window.CBase = \"%s\";" % b64,
             ""]
    open(OUT, "w", encoding="utf-8").write("\n".join(lines))
    print("写出", os.path.abspath(OUT), os.path.getsize(OUT) // 1024, "KB")


if __name__ == "__main__":
    main()
