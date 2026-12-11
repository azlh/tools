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
# 大陆、海岸带、湖、阿拉斯加这类大而空的面不参与分类
SKIP = {"Continent", "Coast", "Geoarea", "Lake", "Dragons-be-here"}
PRI_ISLAND = 0.5          # 低于所有正式地貌，正式地貌优先覆盖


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
        name = (rec.get("NAME_ZH") or "").strip() or (rec.get("NAME_EN") or rec.get("NAME") or "").strip()
        if not name:
            continue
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
        if cls in ISLAND_CLASSES and ncell < ISLAND_MIN_CELLS:
            continue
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

    # ── 2. 河流 ──────────────────────────────────────────────────
    rshp = shapefile.Reader(os.path.join(GEO, "ne_10m_rivers_lake_centerlines.shp"), encoding="utf-8")
    rfields = [f[0] for f in rshp.fields[1:]]
    rivers, river_cells, river_label = [], np.zeros((ROWS, COLS), dtype=bool), np.zeros((ROWS, COLS), dtype=np.int32)
    rkey = {}
    for sr in rshp.iterShapeRecords():
        rec = dict(zip(rfields, sr.record))
        if rec["scalerank"] is None or rec["scalerank"] > 5:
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
        name = (rec.get("name_zh") or "").strip() or (rec.get("name_en") or rec.get("name") or "").strip()
        label = name or "无名河"
        if label not in rkey:
            rkey[label] = len(rkey) + 1
        lid = rkey[label]
        rivers.append({"n": label, "p": pts_all})
        # 采样到网格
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

    payload = {
        "cols": COLS, "rows": ROWS, "lon0": LON0, "lat0": LAT0, "cell": CELL,
        "bits": 16, "grid": b64, "regions": out_regions, "rivers": rivers,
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