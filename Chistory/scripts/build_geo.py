# -*- coding: utf-8 -*-
"""生成世界地貌图 js/geo.js

输入：
  js/base.js                            全局陆海基准（0 水 / 1 陆）
  scripts/geodata/ne_10m_geography_regions_polys.shp   地貌区（山脉/高原/盆地/沙漠/平原）
  scripts/geodata/ne_10m_rivers_lake_centerlines.shp   河流中线

输出 window.CGeo：
  grid     每格所属地貌区编号的 base64（0 = 水域）
  regions  [{id, n 名称, c 类别, lon, lat, cells, km2}]
  rivers   [{n 名称, p [[lon,lat]...]}]

规则：
  1. 先把 Natural Earth 的地貌多边形按类别刷到网格上（平原 < 盆地 < 高原 < 沙漠 < 山脉，后者覆盖前者）。
  2. 没被覆盖的陆地，先向四周长 4 格补齐边界毛刺。
  3. 仍空着的陆地按最近的河流归属，成为“某某河流域”。
  4. 陆地必须全部有归属，水域一律 0。
"""
import base64, json, math, os, re, collections
import numpy as np
import shapefile
from shapely.geometry import shape, Polygon, MultiPolygon

try:                      # 可选：把 Natural Earth 的繁体中文名统一成简体（没有也能跑）
    import zhconv
    def simp(s):
        return zhconv.convert(s, "zh-cn")
except Exception:
    def simp(s):
        return s

VER = 4                   # 数据版本：geo.js 一改，编辑器里的 C 地理地图副本会按新版重建

COLS, ROWS = 720, 280
LON0, LAT0, CELL = -180.0, 84.0, 0.5
CELL_KM2 = (CELL * 111.32) * (CELL * 111.32) * 0.75   # 与项目其它脚本口径一致（粗略）

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
GEO = os.path.join(HERE, "geodata")

# 类别：m 山脉 / p 高原 / b 盆地 / d 沙漠 / l 平原 / r 河流域
CAT_ORDER = {"l": 1, "b": 2, "p": 3, "d": 4, "m": 5}
CAT_LABEL = {"m": "山脉", "p": "高原", "b": "盆地", "d": "沙漠", "l": "平原", "r": "流域"}

FEATURE_CAT = {
    "Range/mtn": "m", "Foothills": "m", "Gorge": "m",
    "Plateau": "p",
    "Basin": "b", "Depression": "b",
    "Desert": "d",
    "Plain": "l", "Lowland": "l", "Delta": "l", "Valley": "l",
    "Pen/cape": "l", "Peninsula": "l", "Isthmus": "l",
    "Tundra": "l", "Wetlands": "l",
}
# 大岛按“平原”收录（格陵兰、马达加斯加、日本之类），免得整块陆地没主；
# 太小的岛不单列，交给后面的就近补齐。
ISLAND_CLASSES = {"Island", "Island group"}
ISLAND_MIN_CELLS = 20
# 小岛一律不单列，但这几个大岛要单独成块（否则会被海峡对岸的山脉/平原吞掉）
FORCE_ISLANDS = {"台湾": "台湾岛", "海南岛": "海南岛",
                 "九州": "九州岛", "四国": "四国岛", "本州": "本州岛", "北海道": "北海道岛",
                 "日本": "日本诸岛"}
# 大陆、海岸带、湖、阿拉斯加这类大而空的面不参与分类
SKIP = {"Continent", "Coast", "Geoarea", "Lake", "Dragons-be-here"}
PRI_ISLAND = 0.5          # 低于所有正式地貌，正式地貌优先覆盖

# Natural Earth 少数要素没有中文名，手补
NAME_FIX = {
    "Borohoro Mountains": "婆罗科努山",
    "Atherton Tableland": "阿瑟顿台地",
}

# Natural Earth 的河流只收到少数量级，这几条中国/东南亚大河不在榜上，按名称放行
EXTRA_RIVERS = {"红河", "松花江", "淮河", "湄公河", "澜沧江",
                "Red", "Hong", "Songhua", "Sungari", "Huai", "Mekong", "Lancang"}
RIVER_RENAME = {"湄公河": "澜沧江·湄公河"}

# Natural Earth 里没有、但要画出来的河（手绘主干，经纬度点）
MANUAL_RIVERS = []

# 这几条河的河谷走廊直接切穿平原，否则整条河都落在平原区块里、形不成流域
CARVE_RIVERS = {"红河", "松花江", "淮河", "澜沧江·湄公河"}

# 太大的一块拆成几块（按经度带），免得一个「平原」横跨半个欧洲
SPLITS = {
    "北欧平原": [(-20.0, 6.0, "西欧低地"),
                 (6.0, 14.0, "北德平原"),
                 (14.0, 24.0, "波兰平原"),
                 (24.0, 32.0, "波列西耶低地"),
                 (32.0, 45.0, "东欧中部低地"),
                 (45.0, 99.0, "东俄低地")],
}

# 海域标注（不参与陆地分区，只画字）：o 大洋 / s 海、湾
SEAS = [
    ("太平洋", -150.0, 8.0, "o"), ("大西洋", -32.0, 12.0, "o"),
    ("印度洋", 76.0, -26.0, "o"), ("北冰洋", 40.0, 80.0, "o"),
    ("地中海", 18.0, 34.5, "s"), ("黑海", 34.5, 43.0, "s"),
    ("里海", 51.0, 42.0, "s"), ("红海", 38.5, 19.0, "s"),
    ("波斯湾", 51.5, 27.0, "s"), ("阿拉伯海", 63.0, 16.0, "s"),
    ("孟加拉湾", 88.0, 14.0, "s"), ("南海", 114.0, 14.0, "s"),
    ("东海", 125.5, 28.5, "s"), ("黄海", 123.5, 35.0, "s"),
    ("日本海", 135.5, 40.0, "s"), ("鄂霍次克海", 150.0, 54.0, "s"),
    ("白令海", 179.0, 58.0, "s"), ("北海", 3.0, 56.0, "s"),
    ("波罗的海", 19.0, 57.5, "s"), ("加勒比海", -75.0, 15.0, "s"),
    ("墨西哥湾", -90.0, 25.0, "s"), ("哈得孙湾", -86.0, 60.0, "s"),
    ("几内亚湾", 4.0, 0.5, "s"), ("亚丁湾", 48.5, 12.5, "s"),
]


def load_base():
    src = open(os.path.join(ROOT, "js", "base.js"), encoding="utf-8").read()
    b64 = re.search(r'window\.CBase\s*=\s*"([^"]+)"', src).group(1)
    raw = np.frombuffer(base64.b64decode(b64), dtype=np.uint8)
    assert raw.size == COLS * ROWS, raw.size
    return raw.reshape(ROWS, COLS).astype(bool)


def raster_polygon(coords, mask, value):
    """扫描线填充一个外环（网格坐标），把落在格心的格子置 value。"""
    pts = [((x - LON0) / CELL, (LAT0 - y) / CELL) for x, y in coords]
    ys = [p[1] for p in pts]
    y0 = max(0, int(math.floor(min(ys))))
    y1 = min(ROWS - 1, int(math.ceil(max(ys))))
    n = len(pts)
    for gy in range(y0, y1 + 1):
        yc = gy + 0.5
        xs = []
        for i in range(n):
            x1, y1_ = pts[i]
            x2, y2_ = pts[(i + 1) % n]
            if (y1_ <= yc < y2_) or (y2_ <= yc < y1_):
                xs.append(x1 + (yc - y1_) * (x2 - x1) / (y2_ - y1_))
        if len(xs) < 2:
            continue
        xs.sort()
        for k in range(0, len(xs) - 1, 2):
            a = max(0, int(math.ceil(xs[k] - 0.5)))
            b = min(COLS - 1, int(math.floor(xs[k + 1] - 0.5)))
            if b >= a:
                mask[gy, a:b + 1] = value


def raster_geom(geom, mask, value):
    if geom.is_empty:
        return
    gs = [geom] if isinstance(geom, Polygon) else list(getattr(geom, "geoms", []))
    for g in gs:
        if not isinstance(g, Polygon):
            continue
        if g.area < 0.02:
            continue
        raster_polygon(list(g.exterior.coords), mask, value)


def main():
    land = load_base()
    print("基准陆地 %d 格" % land.sum())

    # ── 1. 地貌区 ────────────────────────────────────────────────
    shp = shapefile.Reader(os.path.join(GEO, "ne_10m_geography_regions_polys.shp"), encoding="utf-8")
    fields = [f[0] for f in shp.fields[1:]]
    feats = []
    for sr in shp.iterShapeRecords():
        rec = dict(zip(fields, sr.record))
        cls = rec["FEATURECLA"]
        if cls in SKIP:
            continue
        if cls in FEATURE_CAT:
            cat, pri = FEATURE_CAT[cls], CAT_ORDER[FEATURE_CAT[cls]]
        elif cls in ISLAND_CLASSES:
            cat, pri = "l", PRI_ISLAND
        else:
            continue
        raw = (rec.get("NAME_ZH") or "").strip() or (rec.get("NAME_EN") or rec.get("NAME") or "").strip()
        if not raw:
            continue
        name = simp(NAME_FIX.get(raw, raw))
        try:
            geom = shape(sr.shape.__geo_interface__)
        except Exception:
            continue
        if geom.is_empty:
            continue
        # 统计真正落在陆地上的格数：太小的岛不单列
        m = np.zeros((ROWS, COLS), dtype=bool)
        raster_geom(geom, m, True)
        m &= land
        ncell = int(m.sum())
        if ncell == 0:
            continue
        if cls in ISLAND_CLASSES and ncell < ISLAND_MIN_CELLS and name not in FORCE_ISLANDS:
            continue
        name = FORCE_ISLANDS.get(name, name)
        feats.append({"cls": cls, "cat": cat, "name": name,
                      "en": (rec.get("NAME_EN") or "").strip(), "geom": geom,
                      "area": geom.area, "cells": ncell, "pri": pri})
    print("可用地貌要素 %d" % len(feats))

    # 同一类别里：正式地貌按面积大→小先铺，岛类垫底
    def paint_key(f):
        return (f["pri"], -f["area"])

    cat_grid = np.zeros((ROWS, COLS), dtype=np.uint8)   # 0 = 未分类
    for f in sorted(feats, key=paint_key):
        raster_geom(f["geom"], cat_grid, CAT_ORDER[f["cat"]] if f["pri"] > 1 else 1)
    cat_grid[~land] = 0
    print("刷完地貌：剩余未分类陆地 %d 格" % int((land & (cat_grid == 0)).sum()))

    # 落格、按 (类别, 名称) 合并成区域；后画的覆盖先画的
    assigned = np.zeros((ROWS, COLS), dtype=np.uint16)   # 区域 id，0 = 未定
    regions, rid_of = {}, {}
    for f in sorted(feats, key=paint_key):
        m = np.zeros((ROWS, COLS), dtype=bool)
        raster_geom(f["geom"], m, True)
        m &= land
        if f["pri"] > 1:
            m &= (cat_grid == CAT_ORDER[f["cat"]])
        if not m.any():
            continue
        key = (f["cat"], f["name"])
        rid = rid_of.get(key)
        if rid is None:
            rid = len(rid_of) + 1
            rid_of[key] = rid
            regions[rid] = {"id": rid, "cat": f["cat"], "name": f["name"], "en": f["en"]}
        assigned[m] = rid
    print("地貌区域 %d 个" % len(regions))

    # 「日本」岛群多边形剩下的零散小岛（对马、隐岐、佐渡、琉球…）不单列：
    # 它们散在 127—137°E 上，会变成一个跨十度的怪标签，直接归给最近的大岛区块
    ABSORB = "日本诸岛"
    ABSORB_INTO = ("本州岛", "九州岛", "四国岛", "北海道岛", "台湾岛")
    aid = next((k for k, v in regions.items() if v["name"] == ABSORB), None)
    if aid is not None:
        tids = [k for k, v in regions.items() if v["name"] in ABSORB_INTO]
        ty, tx = np.nonzero(np.isin(assigned, tids))
        ay, ax = np.nonzero(assigned == aid)
        for y, x in zip(ay, ax):
            j = int(np.argmin((ty - y) ** 2 + (tx - x) ** 2))
            assigned[y, x] = assigned[ty[j], tx[j]]
        print("「%s」的 %d 格小岛并入最近的大岛" % (ABSORB, len(ay)))
        regions.pop(aid, None)
        rid_of = {k: v for k, v in rid_of.items() if v != aid}

    # ── 2. 河流 ──────────────────────────────────────────────────
    rshp = shapefile.Reader(os.path.join(GEO, "ne_10m_rivers_lake_centerlines.shp"), encoding="utf-8")
    rfields = [f[0] for f in rshp.fields[1:]]
    rivers, river_cells, river_label = [], np.zeros((ROWS, COLS), dtype=bool), np.zeros((ROWS, COLS), dtype=np.int32)
    rkey = {}

    def add_river(label, pts_all):
        if label not in rkey:
            rkey[label] = len(rkey) + 1
        lid = rkey[label]
        rivers.append({"n": label, "p": pts_all})
        for pts in pts_all:
            for (x1, y1), (x2, y2) in zip(pts[:-1], pts[1:]):
                steps = max(1, int(max(abs(x2 - x1), abs(y2 - y1)) / 0.12))
                for s in range(steps + 1):
                    t = s / steps
                    lon = x1 + (x2 - x1) * t
                    lat = y1 + (y2 - y1) * t
                    x = int((lon - LON0) / CELL)
                    y = int((LAT0 - lat) / CELL)
                    if 0 <= x < COLS and 0 <= y < ROWS:
                        river_cells[y, x] = True
                        river_label[y, x] = lid

    for sr in rshp.iterShapeRecords():
        rec = dict(zip(rfields, sr.record))
        rzh = simp((rec.get("name_zh") or "").strip())
        ren = (rec.get("name_en") or rec.get("name") or "").strip()
        rank = rec["scalerank"] if rec["scalerank"] is not None else 99
        if rank > 5 and (rzh not in EXTRA_RIVERS and ren not in EXTRA_RIVERS):
            continue
        pts_all = []
        shp_pts = sr.shape.points
        parts = list(sr.shape.parts) + [len(shp_pts)]
        for a, b in zip(parts[:-1], parts[1:]):
            seg = shp_pts[a:b]
            if len(seg) < 2:
                continue
            line = shape({"type": "LineString", "coordinates": [[p[0], p[1]] for p in seg]})
            line = line.simplify(0.18, preserve_topology=False)
            pts = [[round(x, 1), round(y, 1)] for x, y in line.coords]
            if len(pts) >= 2:
                pts_all.append(pts)
        if not pts_all:
            continue
        name = rzh or simp(ren)
        # 北美红河与越南红河同名，分开叫
        if name == "红河" and max(p[0] for seg in pts_all for p in seg) < 0:
            name = "红河（北美）"
        name = RIVER_RENAME.get(name, name)
        add_river(name or "无名河", pts_all)

    for name, coords in MANUAL_RIVERS:
        add_river(name, [[[round(x, 1), round(y, 1)] for x, y in coords]])
    print("河流 %d 条 / 落格 %d 格" % (len(rivers), int(river_cells.sum())))

    # ── 3. 河谷走廊：河流沿线先占 2 格，让“某某河流域”沿河成带 ────
    rcorr = np.where(river_cells & land, river_label, 0).astype(np.int32)
    for _ in range(2):
        newc = rcorr.copy()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            src = np.roll(np.roll(rcorr, dy, axis=0), dx, axis=1)
            if dy == 1:
                src[0, :] = 0
            elif dy == -1:
                src[-1, :] = 0
            if dx == 1:
                src[:, 0] = 0
            elif dx == -1:
                src[:, -1] = 0
            fill = (newc == 0) & (src > 0) & land
            newc[fill] = src[fill]
        rcorr = newc
    print("河谷走廊 %d 格" % int(((rcorr > 0) & land).sum()))

    carve_lids = [lid for lbl, lid in rkey.items() if lbl in CARVE_RIVERS]
    # 这几条河再放宽一圈，流域才不至于只剩一条细线
    if carve_lids:
        for _ in range(1):
            newc = rcorr.copy()
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                src = np.roll(np.roll(rcorr, dy, axis=0), dx, axis=1)
                if dy == 1:
                    src[0, :] = 0
                elif dy == -1:
                    src[-1, :] = 0
                if dx == 1:
                    src[:, 0] = 0
                elif dx == -1:
                    src[:, -1] = 0
                fill = (newc == 0) & (src > 0) & land & np.isin(src, carve_lids)
                newc[fill] = src[fill]
            rcorr = newc

    # 大河的河谷直接切穿平原：否则整条河都陷在平原区块里，形不成“某某河流域”
    if carve_lids:
        plain_ids = [rid for rid, r in regions.items() if r["cat"] == "l"]
        m = (rcorr > 0) & land & np.isin(assigned, plain_ids) & np.isin(rcorr, carve_lids)
        assigned = np.where(m, 0, assigned).astype(np.uint16)
        print("河谷切穿平原 %d 格" % int(m.sum()))

    # ── 4. 地貌区边界补齐：向空白陆地长 4 格 ────────────────────
    for _ in range(4):
        new = assigned.copy()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            src = np.roll(np.roll(assigned, dy, axis=0), dx, axis=1)
            if dy == 1:
                src[0, :] = 0
            elif dy == -1:
                src[-1, :] = 0
            if dx == 1:
                src[:, 0] = 0
            elif dx == -1:
                src[:, -1] = 0
            fill = (new == 0) & (src > 0) & land & (rcorr == 0)
            new[fill] = src[fill]
        assigned = new
    print("补齐后剩余未分类陆地 %d 格" % int((land & (assigned == 0) & (rcorr == 0)).sum()))

    # ── 4. 剩余陆地按最近来源归属 ────────────────────────────────
    # 多源 BFS：地貌区与河流同时向外扩散，谁近归谁。
    # 先限 8 步（免得跨洋抢地），再把落单的（孤岛、极地）无条件就近合并。
    lab = assigned.astype(np.int32).copy()
    for y, x in zip(*np.nonzero((rcorr > 0) & (assigned == 0))):
        lab[y, x] = -rcorr[y, x]

    def spread(depth_cap):
        q = collections.deque((int(y), int(x), 0) for y, x in zip(*np.nonzero(lab != 0)))
        while q:
            y, x, d = q.popleft()
            if d >= depth_cap:
                continue
            v = lab[y, x]
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                yy, xx = y + dy, x + dx
                if 0 <= yy < ROWS and 0 <= xx < COLS and lab[yy, xx] == 0:
                    lab[yy, xx] = v
                    q.append((yy, xx, d + 1))

    spread(8)
    print("8 步扩散后无归属陆地 %d 格" % int((land & (lab == 0)).sum()))
    spread(10 ** 6)
    assigned = np.where(lab > 0, lab, 0).astype(np.uint16)
    river_lab = np.where(lab < 0, -lab, 0)
    print("扩散后无归属陆地 %d 格" % int((land & (assigned == 0) & (river_lab == 0)).sum()))

    # 河流编号 → 流域区域
    next_id = max(regions) + 1 if regions else 1
    river_region = {}
    for label, lid in sorted(rkey.items(), key=lambda kv: kv[1]):
        cells = int(((river_lab == lid) & land).sum())
        if cells == 0:
            continue
        river_region[lid] = next_id
        regions[next_id] = {"id": next_id, "cat": "r", "name": label + "流域", "en": label}
        next_id += 1
    mask_r = (assigned == 0) & (river_lab > 0) & land
    lut = np.zeros(max(river_region) + 2 if river_region else 2, dtype=np.int32)
    for k, v in river_region.items():
        lut[k] = v
    assigned = np.where(mask_r, lut[np.clip(river_lab, 0, len(lut) - 1)], assigned)
    assigned[~land] = 0

    # 万一还有洞，塞给相邻区域
    left = land & (assigned == 0)
    if left.any():
        print("!! 还有 %d 格没有归属，按邻格硬填" % int(left.sum()))
        for _ in range(8):
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                src = np.roll(np.roll(assigned, dy, axis=0), dx, axis=1)
                fill = (assigned == 0) & (src > 0) & land
                assigned[fill] = src[fill]
            if not (land & (assigned == 0)).any():
                break

    # ── 4b. 过大的区块按经度带拆开 ──────────────────────────────
    for sname, bands in SPLITS.items():
        rid = next((k for k, v in regions.items() if v["name"] == sname), None)
        if not rid or not (assigned == rid).any():
            continue
        ys, xs = np.nonzero(assigned == rid)
        lons = LON0 + (xs + 0.5) * CELL
        cat = regions[rid]["cat"]
        done = 0
        for lo, hi, sub in bands:
            sel = (lons >= lo) & (lons < hi)
            if not sel.any():
                continue
            nid = max(regions) + 1
            regions[nid] = {"id": nid, "cat": cat, "name": sub, "en": sub}
            assigned[ys[sel], xs[sel]] = nid
            done += 1
            print("  拆分 %s ← %d 格（%g—%g°E）" % (sub, int(sel.sum()), lo, hi))
        print("拆分「%s」为 %d 块" % (sname, done))

    # ── 5. 统计、锚点、输出 ─────────────────────────────────────
    keep = set(np.unique(assigned)) - {0}
    out_regions = []
    for rid in sorted(keep):
        r = regions.get(rid)
        if not r:
            continue
        ys, xs = np.nonzero(assigned == rid)
        cx = float(np.median(xs)); cy = float(np.median(ys))
        out_regions.append({
            "id": int(rid), "n": r["name"], "c": r["cat"],
            "lon": round(LON0 + (cx + 0.5) * CELL, 2),
            "lat": round(LAT0 - (cy + 0.5) * CELL, 2),
            "cells": int(len(xs)), "km2": int(round(len(xs) * CELL_KM2)),
        })
    # 名称去重
    seen = {}
    for r in out_regions:
        n = r["n"]
        if n in seen:
            seen[n] += 1
            r["n"] = "%s%d" % (n, seen[n])
        else:
            seen[n] = 1

    grid = assigned.astype(np.uint16)          # 区域数超过 255，用 16 位
    assert grid.max() < 65535
    b64 = base64.b64encode(grid.astype("<u2").tobytes()).decode("ascii")
    cats = collections.Counter(r["c"] for r in out_regions)
    print("区域 %d 个：" % len(out_regions) + "、".join("%s %d" % (CAT_LABEL[k], cats[k]) for k in "mpbdlr" if cats[k]))
    for r in sorted(out_regions, key=lambda r: -r["cells"])[:10]:
        print("   %-10s %-4s %6d 格" % (r["n"], CAT_LABEL[r["c"]], r["cells"]))
    tiny = sum(1 for r in out_regions if r["cells"] < 5)
    print("   （不足 5 格的小块 %d 个）" % tiny)

    # 海域标注：落在水面上的才留（免得标签压到陆地上）
    # Natural Earth 给的坐标只是大致中心，窄海（红海、波斯湾）容易压到岸上，
    # 这里在附近找“离岸最远”的水格，把标签挪到海心。
    wd = np.full((ROWS, COLS), 99, dtype=np.int16)
    wd[land] = 0
    reached = land.copy()
    for step in range(1, 30):
        nxt = np.zeros_like(reached)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            s = np.roll(np.roll(reached, dy, axis=0), dx, axis=1)
            if dy == 1:
                s[0, :] = False
            elif dy == -1:
                s[-1, :] = False
            if dx == 1:
                s[:, 0] = False
            elif dx == -1:
                s[:, -1] = False
            nxt |= s
        nxt &= ~reached
        if not nxt.any():
            break
        wd[nxt] = step
        reached |= nxt

    def sea_center(lon, lat, radius=8):
        x0 = int((lon - LON0) / CELL); y0 = int((LAT0 - lat) / CELL)
        best, bestk = (lon, lat), -1e9
        for y in range(max(0, y0 - radius), min(ROWS, y0 + radius + 1)):
            for x in range(max(0, x0 - radius), min(COLS, x0 + radius + 1)):
                if land[y, x]:
                    continue
                k = min(int(wd[y, x]), 8) - 0.06 * (abs(x - x0) + abs(y - y0))
                if k > bestk:
                    bestk = k
                    best = (round(LON0 + (x + 0.5) * CELL, 2), round(LAT0 - (y + 0.5) * CELL, 2))
        return best

    seas = []
    for nm, lo, la, kind in SEAS:
        x = int((lo - LON0) / CELL); y = int((LAT0 - la) / CELL)
        if not (0 <= x < COLS and 0 <= y < ROWS):
            print("   !! 海域标注「%s」在网格外" % nm)
            continue
        if land[y, x]:
            lo, la = sea_center(lo, la, 8)
        else:
            lo, la = sea_center(lo, la, 3)
        seas.append({"n": nm, "lon": lo, "lat": la, "k": kind})

    payload = {
        "ver": VER,
        "cols": COLS, "rows": ROWS, "lon0": LON0, "lat0": LAT0, "cell": CELL,
        "bits": 16, "grid": b64, "regions": out_regions, "rivers": rivers, "seas": seas,
    }
    out = os.path.join(ROOT, "js", "geo.js")
    with open(out, "w", encoding="utf-8") as f:
        f.write("// 由 scripts/build_geo.py 生成，勿手改\n")
        f.write("// 世界地貌图：山脉 / 高原 / 盆地 / 沙漠 / 平原 / 河流域，水域为 0\n")
        f.write("window.CGeo = ")
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print("写入 %s（%.0f KB）" % (out, os.path.getsize(out) / 1024))

    # 预览图
    try:
        from PIL import Image, ImageDraw
        img = Image.new("RGB", (COLS, ROWS), (10, 15, 20))
        px = img.load()
        gray = {"m": 150, "p": 120, "b": 88, "d": 140, "l": 108, "r": 72}
        for y in range(ROWS):
            for x in range(COLS):
                v = int(grid[y, x])
                if not v:
                    continue
                g = gray.get(next((r["c"] for r in out_regions if r["id"] == v), "l"), 100)
                px[x, y] = (g, g, g)
        dr = ImageDraw.Draw(img)
        for rv in rivers:
            for pts in rv["p"]:
                dr.line([((x - LON0) / CELL, (LAT0 - y) / CELL) for x, y in pts], fill=(70, 130, 200), width=1)
        img.resize((COLS * 2, ROWS * 2), Image.NEAREST).save(os.path.join(HERE, "_geo_preview.png"))
        print("预览 scripts/_geo_preview.png")
    except Exception as e:
        print("预览跳过:", e)


if __name__ == "__main__":
    main()

