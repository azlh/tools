# -*- coding: utf-8 -*-
"""18 世纪（1735 年前后）断面。

仿 hist1850.py：Natural Earth 现代国界几何做真实轮廓栅格化，
美洲、非洲、南亚、东南亚、大洋洲按现代国界近似 1735 边界；
现代几何拆不出来的政权（普鲁士、波兰—立陶宛、印度内部诸邦、
意大利诸邦、越南南北、琉球）用手绘多边形后叠覆盖。

对外只暴露 build(land)，返回与 hist.js 世纪表相同结构的记录。
"""
import json, os, sys
from collections import deque
import numpy as np
from shapely.geometry import Polygon
from shapely import contains_xy

from hist1850 import (
    load_geoms, COLS, ROWS, LON0, LAT0, CELL, BLANK, _largest_block,
)

# ── 现代国名 → 1735 政权 ──────────────────────────────────────────────
M = {
    # 欧罗巴
    "Russia": "俄罗斯帝国", "Moldova": "俄罗斯帝国",
    "Estonia": "俄罗斯帝国", "Latvia": "俄罗斯帝国",
    "Sweden": "瑞典王国", "Finland": "瑞典王国",
    "Denmark": "丹麦-挪威", "Greenland": "丹麦-挪威", "Faeroe Is.": "丹麦-挪威",
    "Norway": "丹麦-挪威", "Iceland": "丹麦-挪威",
    "United Kingdom": "大不列颠王国", "Ireland": "大不列颠王国",
    "France": "法兰西王国", "Monaco": "法兰西王国", "Andorra": "法兰西王国",
    "Netherlands": "荷兰共和国",
    "Belgium": "奥地利属尼德兰", "Luxembourg": "奥地利属尼德兰",
    "Germany": "神圣罗马帝国", "Switzerland": "神圣罗马帝国",
    "Austria": "奥地利哈布斯堡", "Hungary": "奥地利哈布斯堡",
    "Czechia": "奥地利哈布斯堡", "Slovakia": "奥地利哈布斯堡",
    "Slovenia": "奥地利哈布斯堡", "Croatia": "奥地利哈布斯堡",
    "Poland": "波兰立陶宛联邦", "Ukraine": "波兰立陶宛联邦",
    "Belarus": "波兰立陶宛联邦", "Lithuania": "波兰立陶宛联邦",
    "Spain": "西班牙波旁", "Portugal": "葡萄牙王国",
    "Italy": "那不勒斯王国",
    # 天方（西亚北非）
    "Turkey": "奥斯曼帝国", "Syria": "奥斯曼帝国", "Iraq": "奥斯曼帝国",
    "Palestine": "奥斯曼帝国", "Jordan": "奥斯曼帝国", "Lebanon": "奥斯曼帝国",
    "Serbia": "奥斯曼帝国", "Bosnia and Herz.": "奥斯曼帝国",
    "Montenegro": "奥斯曼帝国", "Albania": "奥斯曼帝国", "Bulgaria": "奥斯曼帝国",
    "Romania": "奥斯曼帝国", "N. Cyprus": "奥斯曼帝国", "Cyprus": "奥斯曼帝国",
    "Tunisia": "奥斯曼帝国", "Libya": "奥斯曼帝国", "Algeria": "奥斯曼帝国",
    "Egypt": "埃及", "Sudan": "丰吉苏丹国", "S. Sudan": "丰吉苏丹国",
    "Iran": "萨法维波斯", "Afghanistan": "萨法维波斯",
    "Georgia": "萨法维波斯", "Armenia": "萨法维波斯", "Azerbaijan": "萨法维波斯",
    "Oman": "阿曼苏丹国", "Yemen": "也门宰德派",
    "Saudi Arabia": "奥斯曼帝国", "Kuwait": "奥斯曼帝国", "Qatar": "奥斯曼帝国",
    "Bahrain": "奥斯曼帝国", "United Arab Emirates": "奥斯曼帝国",
    "Morocco": "摩洛哥", "W. Sahara": "摩洛哥",
    # 非洲
    "Nigeria": "奥约帝国", "Benin": "贝宁王国", "Togo": "贝宁王国",
    "Ghana": "阿散蒂", "Côte d'Ivoire": "阿散蒂",
    "Chad": "博尔努尔国",
    "Sierra Leone": "英属西非海岸", "Gambia": "英属西非海岸",
    "Senegal": "法属塞内加尔", "Guinea-Bissau": "葡属几内亚比绍",
    "Cabo Verde": "葡属几内亚比绍",
    "Angola": "葡属安哥拉", "Mozambique": "葡属莫桑比克",
    "Dem. Rep. Congo": "刚果王国", "Congo": "刚果王国", "Gabon": "刚果王国",
    "Central African Rep.": "刚果王国", "Eq. Guinea": "刚果王国",
    "São Tomé and Principe": "刚果王国",
    "Ethiopia": "埃塞俄比亚", "Eritrea": "埃塞俄比亚", "Djibouti": "埃塞俄比亚",
    "Somalia": "埃塞俄比亚", "Somaliland": "埃塞俄比亚",
    "Madagascar": "梅里纳王国",
    "South Africa": "荷属开普", "Lesotho": "荷属开普", "eSwatini": "荷属开普",
    # 印度（南亚与中亚）
    "India": "莫卧儿帝国", "Pakistan": "莫卧儿帝国", "Sri Lanka": "莫卧儿帝国",
    "Maldives": "莫卧儿帝国", "Siachen Glacier": "莫卧儿帝国",
    "Uzbekistan": "布哈拉汗国", "Tajikistan": "布哈拉汗国",
    "Turkmenistan": "希瓦汗国", "Kyrgyzstan": "希瓦汗国",
    # 东亚
    "China": "清", "Taiwan": "清", "Mongolia": "清",
    "Hong Kong": "清", "Macao": "清",
    "North Korea": "朝鲜王朝", "South Korea": "朝鲜王朝", "Japan": "江户幕府",
    # 东南亚与大洋洲
    "Vietnam": "后黎朝", "Laos": "后黎朝", "Cambodia": "后黎朝",
    "Thailand": "阿瑜陀耶王国", "Myanmar": "东吁王朝",
    "Malaysia": "柔佛苏丹国", "Singapore": "柔佛苏丹国", "Brunei": "柔佛苏丹国",
    "Indonesia": "荷属东印度", "Timor-Leste": "葡属帝汶",
    "Philippines": "西属菲律宾",
    "Tonga": "汤加",
    # 美洲
    "Canada": "法属加拿大",
    "Mexico": "西属新西班牙", "Guatemala": "西属新西班牙", "Honduras": "西属新西班牙",
    "El Salvador": "西属新西班牙", "Nicaragua": "西属新西班牙",
    "Costa Rica": "西属新西班牙", "Belize": "西属新西班牙", "Cuba": "西属新西班牙",
    "Bahamas": "英属加勒比", "Jamaica": "英属加勒比", "Barbados": "英属加勒比",
    "Trinidad and Tobago": "英属加勒比",
    "Dominican Rep.": "西属新西班牙", "Haiti": "法属圣多明各",
    "Puerto Rico": "西属新西班牙",
    "Colombia": "西属新格拉纳达", "Venezuela": "西属新格拉纳达", "Panama": "西属新格拉纳达",
    "Ecuador": "西属秘鲁总督区", "Peru": "西属秘鲁总督区", "Bolivia": "西属秘鲁总督区",
    "Chile": "西属秘鲁总督区", "Argentina": "西属秘鲁总督区", "Paraguay": "西属秘鲁总督区",
    "Uruguay": "西属秘鲁总督区",
    "Brazil": "葡属巴西",
    "Guyana": "荷属圭亚那", "Suriname": "荷属圭亚那",
}

G = {
    "俄罗斯帝国": "EU", "瑞典王国": "EU", "丹麦-挪威": "EU", "大不列颠王国": "EU",
    "法兰西王国": "EU", "荷兰共和国": "EU", "奥地利哈布斯堡": "EU",
    "奥地利属尼德兰": "EU", "神圣罗马帝国": "EU", "西班牙波旁": "EU",
    "葡萄牙王国": "EU", "波兰立陶宛联邦": "EU", "撒丁王国": "EU",
    "普鲁士王国": "EU", "教皇国": "EU", "那不勒斯王国": "EU", "威尼斯共和国": "EU",
    "奥斯曼帝国": "ME", "埃及": "ME", "萨法维波斯": "ME", "阿曼苏丹国": "ME",
    "也门宰德派": "ME", "克里米亚汗国": "EU",
    "摩洛哥": "AF", "奥约帝国": "AF", "贝宁王国": "AF", "阿散蒂": "AF",
    "丰吉苏丹国": "AF",
    "博尔努尔国": "AF", "刚果王国": "AF", "埃塞俄比亚": "AF", "梅里纳王国": "AF",
    "葡属安哥拉": "AF", "葡属莫桑比克": "AF", "荷属开普": "AF",
    "英属西非海岸": "AF", "法属塞内加尔": "AF", "葡属几内亚比绍": "AF",
    "莫卧儿帝国": "SA", "马拉塔联盟": "SA", "海得拉巴尼扎姆": "SA", "迈索尔": "SA",
    "孟加拉纳瓦布": "SA", "奥德纳瓦布": "SA", "布哈拉汗国": "SA", "希瓦汗国": "SA",
    "清": "EA", "朝鲜王朝": "EA", "江户幕府": "EA", "琉球": "EA",
    "后黎朝": "SE", "阿瑜陀耶王国": "SE", "东吁王朝": "SE", "柔佛苏丹国": "SE",
    "荷属东印度": "SE", "西属菲律宾": "SE", "葡属帝汶": "SE",
    "阮主": "SE",
    "夏威夷王国": "SE", "汤加": "SE",
    "法属加拿大": "AM", "西属新西班牙": "AM", "西属新格拉纳达": "AM",
    "西属秘鲁总督区": "AM", "葡属巴西": "AM", "荷属圭亚那": "AM",
    "法属圣多明各": "AM", "英属加勒比": "AM",
    "英属北美": "AM", "法属路易斯安那": "AM",
}

SEAT = {
    "清": "北京", "朝鲜王朝": "汉城", "江户幕府": "江户", "琉球": "首里",
    "俄罗斯帝国": "圣彼得堡", "瑞典王国": "斯德哥尔摩", "丹麦-挪威": "哥本哈根",
    "大不列颠王国": "伦敦", "法兰西王国": "巴黎", "荷兰共和国": "海牙",
    "奥地利哈布斯堡": "维也纳", "奥地利属尼德兰": "布鲁塞尔",
    "神圣罗马帝国": "法兰克福", "西班牙波旁": "马德里", "葡萄牙王国": "里斯本",
    "波兰立陶宛联邦": "华沙", "撒丁王国": "都灵", "普鲁士王国": "柏林",
    "教皇国": "罗马", "那不勒斯王国": "那不勒斯", "威尼斯共和国": "威尼斯",
    "奥斯曼帝国": "伊斯坦布尔", "埃及": "开罗", "萨法维波斯": "伊斯法罕",
    "阿曼苏丹国": "马斯喀特", "也门宰德派": "萨那", "克里米亚汗国": "巴赫奇萨赖",
    "摩洛哥": "非斯", "丰吉苏丹国": "森纳尔",
    "莫卧儿帝国": "德里", "马拉塔联盟": "浦那", "海得拉巴尼扎姆": "海得拉巴",
    "迈索尔": "塞林伽巴丹", "孟加拉纳瓦布": "达卡", "奥德纳瓦布": "勒克瑙",
    "布哈拉汗国": "布哈拉", "希瓦汗国": "希瓦",
    "阿瑜陀耶王国": "阿瑜陀耶", "东吁王朝": "阿瓦", "柔佛苏丹国": "新山",
    "荷属东印度": "巴达维亚", "西属菲律宾": "马尼拉", "葡属帝汶": "帝力",
    "后黎朝": "升龙", "阮主": "顺化",
    "奥约帝国": "奥约", "贝宁王国": "贝宁城", "阿散蒂": "库马西",
    "博尔努尔国": "库卡瓦", "刚果王国": "姆班扎刚果", "埃塞俄比亚": "贡德尔",
    "梅里纳王国": "塔那那利佛", "荷属开普": "开普敦",
    "葡属安哥拉": "罗安达", "葡属莫桑比克": "洛伦索马贵斯",
    "法属塞内加尔": "圣路易", "英属西非海岸": "海岸角", "葡属几内亚比绍": "比绍",
    "法属加拿大": "魁北克", "西属新西班牙": "墨西哥城", "西属新格拉纳达": "波哥大",
    "西属秘鲁总督区": "利马", "葡属巴西": "萨尔瓦多", "荷属圭亚那": "帕拉马里博",
    "法属圣多明各": "太子港", "英属加勒比": "西班牙镇",
    "英属北美": "费城", "法属路易斯安那": "新奥尔良",
    "夏威夷王国": "檀香山", "汤加": "努库阿洛法",
}

NOTE = {
    "清": "雍正—乾隆初年，疆域含满蒙藏，台湾已入版图",
    "莫卧儿帝国": "穆罕默德沙朝，皇权下移，地方总督割据",
    "萨法维波斯": "萨法维王朝末叶，阿富汗叛乱四起",
    "奥斯曼帝国": "郁金香时期，巴尔干、阿拉伯与北非藩属并立",
    "波兰立陶宛联邦": "大贵族共和，屡遭俄普奥蚕食前夕",
    "神圣罗马帝国": "哈布斯堡与选帝侯并立的松散联合体",
    "荷属开普": "荷兰东印度公司的好望角殖民地",
    "西属秘鲁总督区": "含今智利、玻利维亚、阿根廷，拉普拉塔尚未分置",
}

LABEL_AT = {
    "俄罗斯帝国": (37.6, 55.75), "大不列颠王国": (-2.0, 54.0),
    "法兰西王国": (2.3, 47.0), "西班牙波旁": (-3.7, 40.0),
    "葡萄牙王国": (-8.2, 39.6), "荷兰共和国": (5.6, 52.2),
    "奥斯曼帝国": (35.25, 38.75), "萨法维波斯": (54.75, 32.75),
    "清": (104.0, 35.0), "江户幕府": (138.0, 36.0),
    "莫卧儿帝国": (74.0, 28.0), "荷属东印度": (114.0, -2.0),
    "葡属巴西": (-52.75, -9.25), "法属加拿大": (-75.0, 50.0),
    "西属新西班牙": (-102.0, 24.0), "西属秘鲁总督区": (-70.0, -15.0),
    "荷属开普": (24.0, -29.0), "奥地利哈布斯堡": (17.25, 48.25),
}

# 手绘叠加：现代几何里拆不出来的内部诸邦，后画者盖过先画者。
OVERLAY = {
    # 普鲁士（勃兰登堡—东普鲁士）
    "普鲁士王国": [[11.0, 55.6], [23.0, 55.6], [23.0, 50.4], [11.0, 50.4]],
    # 印度内部：马拉塔联盟（西—德干）
    "马拉塔联盟": [[72.0, 21.5], [82.0, 23.0], [84.0, 18.0], [76.0, 15.5], [71.5, 17.5]],
    # 海得拉巴尼扎姆（德干东部）
    "海得拉巴尼扎姆": [[76.5, 19.5], [83.5, 19.5], [83.5, 14.5], [76.5, 14.5]],
    # 迈索尔（西南德干）
    "迈索尔": [[74.0, 15.5], [78.5, 15.5], [78.5, 10.5], [74.0, 10.5]],
    # 孟加拉纳瓦布（东北印度）
    "孟加拉纳瓦布": [[86.0, 26.5], [92.5, 26.5], [92.5, 21.0], [86.0, 21.0]],
    # 奥德纳瓦布（恒河中游）
    "奥德纳瓦布": [[79.0, 27.5], [84.0, 27.5], [84.0, 24.0], [79.0, 24.0]],
    # 撒丁王国（皮埃蒙特）
    "撒丁王国": [[6.4, 45.6], [10.6, 45.6], [10.6, 43.4], [6.4, 43.4]],
    # 教皇国（中意大利）
    "教皇国": [[10.0, 43.6], [14.6, 43.6], [14.6, 41.4], [10.0, 41.4]],
    # 威尼斯共和国（北意滨海）
    "威尼斯共和国": [[11.5, 45.8], [14.8, 45.8], [14.8, 43.8], [11.5, 43.8]],
    # 越南南北：阮主（南越）
    "阮主": [[106.0, 17.5], [110.0, 17.5], [110.0, 10.5], [106.0, 10.5]],
    # 克里米亚汗国（黑海北岸，奥斯曼藩属）
    "克里米亚汗国": [[32.5, 46.2], [36.5, 46.2], [36.5, 44.5], [32.5, 44.5]],
    # 英属北美：大西洋沿岸十三殖民地
    "英属北美": [[-85.0, 46.0], [-66.0, 46.0], [-66.0, 31.0], [-85.0, 31.0]],
    # 法属路易斯安那：密西西比河流域
    "法属路易斯安那": [[-103.0, 37.0], [-89.0, 37.0], [-89.0, 28.5], [-103.0, 28.5]],
    # 琉球
    "琉球": [[128.5, 28.6], [131.6, 28.6], [131.6, 24.4], [128.5, 24.4]],
    # 夏威夷群岛
    "夏威夷王国": [[-160.2, 22.4], [-154.5, 22.4], [-154.5, 18.5], [-160.2, 18.5]],
}

ALIAS = {
    "清": ["河北", "江苏"], "朝鲜王朝": ["高丽"], "江户幕府": ["日本"],
    "琉球": ["日本"], "后黎朝": ["交趾"], "阿瑜陀耶王国": ["暹罗"],
    "东吁王朝": ["缅甸"], "柔佛苏丹国": ["马来"],
    "莫卧儿帝国": ["德里"], "萨法维波斯": ["伊朗"],
    "布哈拉汗国": ["中亚南"], "希瓦汗国": ["中亚南"],
    "奥斯曼帝国": ["安纳托利亚", "阿拉伯"], "埃及": ["埃及"], "摩洛哥": ["摩洛哥"],
    "俄罗斯帝国": ["大罗斯"], "丹麦-挪威": ["丹麦"], "大不列颠王国": ["不列颠"],
    "法兰西王国": ["法兰西", "高卢"], "荷兰共和国": ["低地"], "奥地利哈布斯堡": ["哈布斯"],
    "西班牙波旁": ["伊比利亚"], "葡萄牙王国": ["伊比利亚"],
    "波兰立陶宛联邦": ["大波兰"],
    "孟加拉纳瓦布": ["孟加拉"], "萨法维波斯": ["伊朗", "阿富汗"],
    "英属北美": ["北美东部"], "西属新西班牙": ["北美西部"],
    "奥约帝国": ["尼日利亚"], "贝宁王国": ["尼日利亚"], "阿散蒂": ["西非海岸"],
    "刚果王国": ["刚果"], "埃塞俄比亚": ["埃塞俄比亚"], "梅里纳王国": ["马达加斯加"],
    "荷属开普": ["南非"], "葡属安哥拉": ["安哥拉"], "葡属莫桑比克": ["津巴布韦"],
    "法属加拿大": ["加拿大"], "西属新西班牙": ["墨西哥"], "西属新格拉纳达": ["大哥伦比亚"],
    "西属秘鲁总督区": ["印加"], "葡属巴西": ["巴西"], "荷属圭亚那": ["圭亚那"],
    "荷属东印度": ["爪洼"], "西属菲律宾": ["吕宋"],
    "马拉塔联盟": ["马哈拉"], "迈索尔": ["卡纳塔克"],
}


def build(land):
    geoms = load_geoms()
    missing = [n for n in M if n not in geoms]
    if missing:
        print("  !! 1735 未找到几何:", missing, file=sys.stderr)

    pol_names = sorted(set(M.values()) | set(OVERLAY))
    pid = {n: i + 1 for i, n in enumerate(pol_names)}
    grid = np.zeros((ROWS, COLS), dtype=np.int16)

    lons = LON0 + (np.arange(COLS) + 0.5) * CELL
    lats = LAT0 - (np.arange(ROWS) + 0.5) * CELL

    def paint(g, val):
        minx, miny, maxx, maxy = g.bounds
        c0 = max(0, int((minx - LON0) / CELL)); c1 = min(COLS, int((maxx - LON0) / CELL) + 1)
        r0 = max(0, int((LAT0 - maxy) / CELL)); r1 = min(ROWS, int((LAT0 - miny) / CELL) + 1)
        if c1 <= c0 or r1 <= r0:
            return
        X, Y = np.meshgrid(lons[c0:c1], lats[r0:r1])
        mask = contains_xy(g.simplify(0.02), X, Y)
        grid[r0:r1, c0:c1][mask] = val

    for cn, pol in M.items():
        g = geoms.get(cn)
        if g is not None:
            paint(g, pid[pol])

    for pol, ring in OVERLAY.items():
        poly = Polygon(ring)
        minx, miny, maxx, maxy = poly.bounds
        c0 = max(0, int((minx - LON0) / CELL)); c1 = min(COLS, int((maxx - LON0) / CELL) + 1)
        r0 = max(0, int((LAT0 - maxy) / CELL)); r1 = min(ROWS, int((LAT0 - miny) / CELL) + 1)
        X, Y = np.meshgrid(lons[c0:c1], lats[r0:r1])
        mask = contains_xy(poly, X, Y)
        sub = grid[r0:r1, c0:c1]
        sub[mask] = pid[pol]

    grid = np.where(land, grid, 0).astype(grid.dtype)
    grid = np.where(land & (grid == 0), BLANK, grid)

    cell_km2 = (CELL * 111.32) ** 2 * np.cos(np.radians(lats))
    states = {}
    ys, xs = np.nonzero((grid > 0) & (grid != BLANK))
    for r, c in zip(ys, xs):
        states.setdefault(pol_names[grid[r, c] - 1], []).append((int(r), int(c)))

    order = sorted(states, key=lambda s: -len(states[s]))
    sid = {s: i + 1 for i, s in enumerate(order)}
    out = np.zeros((ROWS, COLS), dtype=np.int16)
    for s, cells in states.items():
        for r, c in cells:
            out[r, c] = sid[s]
    regs = []
    for s in order:
        cells = states[s]
        big = _largest_block(cells)
        rr = int(np.median([p[0] for p in big])); cc = int(np.median([p[1] for p in big]))
        lon = round(LON0 + (cc + 0.5) * CELL, 2)
        lat = round(LAT0 - (rr + 0.5) * CELL, 2)
        if s in LABEL_AT:
            lon, lat = LABEL_AT[s]
        km2 = float(cell_km2[[p[0] for p in cells]].sum())
        note = NOTE.get(s)
        if note is None:
            note = "宗主国属地" if any(k in s for k in
                  ("属", "委任", "共管")) else "独立国"
        reg = {
            "id": sid[s], "n": s, "g": G[s], "s": SEAT.get(s, ""),
            "f": note, "lon": lon, "lat": lat,
            "cells": len(cells), "km2": int(round(km2, -3)),
        }
        if s in ALIAS:
            reg["a"] = ALIAS[s]
        regs.append(reg)

    rle = []
    for row in out:
        run, cnt, prev = [], 0, int(row[0])
        for v in row:
            v = int(v)
            if v == prev:
                cnt += 1
            else:
                run.append("%d:%d" % (prev, cnt)); prev, cnt = v, 1
        run.append("%d:%d" % (prev, cnt))
        rle.append(",".join(run))

    return {"n": len(regs), "rle": ",".join(rle), "regions": regs}
