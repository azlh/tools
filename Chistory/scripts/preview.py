# -*- coding: utf-8 -*-
"""把栅格结果导成 PNG 预览，用于人工核对底图是否正确"""
import sys, os, json, colorsys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw
import numpy as np
import build_map as bm

bm.rasterize()
bm.fill_land(bm.land_mask())
G = bm.GRID

HUE = {"EU": 0.56, "ME": 0.10, "SA": 0.24, "SE": 0.42, "OC": 0.75, "AM": 0.03, "AF": 0.14, "EA": 0.95}
cols = {}
per = {}
for i, (key, name, full, seat, group) in enumerate(bm.REGIONS, start=1):
    k = per.get(group, 0)
    per[group] = k + 1
    h = (HUE[group] + (k % 3 - 1) * 0.018 + (k // 3 % 4 - 1.5) * 0.012) % 1.0
    s = 0.42 + (k % 4) * 0.05
    l = 0.44 + ((k * 5) % 13) / 100.0
    r, g, b = colorsys.hls_to_rgb(h, l, s)
    cols[i] = (int(r * 255), int(g * 255), int(b * 255))

img = np.zeros((bm.ROWS, bm.COLS, 3), dtype=np.uint8)
img[:, :] = (16, 26, 40)
for i in range(1, len(bm.REGIONS) + 1):
    img[G == i] = cols[i]

im = Image.fromarray(img).resize((bm.COLS * 2, bm.ROWS * 2), Image.NEAREST)
im.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "preview-map.png"))
print("saved preview-map.png", im.size)
