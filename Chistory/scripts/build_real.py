# -*- coding: utf-8 -*-
"""
Chistory 真实时空的现代政区图
把 Natural Earth 的国界逐国栅格化成 0.5° 网格，再按两张"国家 → 政权"表着色：
  20 世纪（取 1945 年前后，二战后早期去殖民断面）与 21 世纪（当代）。
输出 js/real.js，结构与 js/hist.js 的世纪表相同。

用法： python scripts/build_real.py
"""
import json, os, math, sys
from collections import deque
import numpy as np
import shapely
from shapely.geometry import shape, box, Polygon, MultiPolygon
from shapely import contains_xy

HERE = os.path.dirname(os.path.abspath(__file__))
GEO = os.path.join(HERE, "geodata")
OUT = os.path.join(HERE, "..", "js", "real.js")

CELL = 0.5
LON0, LAT0 = -180.0, 84.0
COLS, ROWS = 720, 280
BLANK = 255

# ---------------------------------------------------------------- 几何
def _explode(items):
    out = []
    for g in items:
        if g is None or g.is_empty:
            continue
        if g.geom_type == "Polygon":
            out.append(g)
        elif g.geom_type in ("MultiPolygon", "GeometryCollection"):
            out.extend([p for p in g.geoms if p.geom_type == "Polygon"])
    return out


def fix_dateline(p):
    if p.bounds[2] - p.bounds[0] <= 300:
        return [p]
    rings = [p.exterior] + list(p.interiors)
    shifted = [[(x + 360.0 if x < 0 else x, y) for x, y in r.coords] for r in rings]
    try:
        q = Polygon(shifted[0], shifted[1:])
        if not q.is_valid:
            q = shapely.make_valid(q)
    except Exception:
        return [p]
    out = []
    for part in _explode([q]):
        east = _explode([part.intersection(box(-360, -90, 180, 90))])
        west = _explode([part.intersection(box(180, -90, 360, 90))])
        out.extend(east)
        for w in west:
            out.extend(_explode([shapely.affinity.translate(w, xoff=-360.0)]))
    return out or [p]


def load_by_name(path):
    topo = json.load(open(path, encoding="utf-8"))
    tr = topo.get("transform")
    sx, sy = tr["scale"] if tr else (1, 1)
    tx, ty = tr["translate"] if tr else (0, 0)

    def decode_arc(arc):
        pts, x, y = [], 0, 0
        for dx, dy in arc:
            x += dx
            y += dy
            pts.append((round(x * sx + tx, 6), round(y * sy + ty, 6)))
        return pts

    arcs = [decode_arc(a) for a in topo["arcs"]]

    def stitch(ring):
        pts = []
        for idx in ring:
            seg = arcs[~idx][::-1] if idx < 0 else arcs[idx]
            pts.extend(seg[1:] if pts and pts[-1] == seg[0] else seg)
        return pts

    out = {}
    for g in topo["objects"]["countries"]["geometries"]:
        name = g["properties"]["name"]
        ringsets = [g["arcs"]] if g["type"] == "Polygon" else g["arcs"]
        polys = []
        for ringset in ringsets:
            rings = [stitch(r) for r in ringset]
            rings = [r for r in rings if len(r) >= 4]
            if not rings:
                continue
            try:
                p = Polygon(rings[0], rings[1:])
                if not p.is_valid:
                    for q in _explode([shapely.make_valid(p)]):
                        polys.extend(fix_dateline(q))
                    continue
                polys.extend(fix_dateline(p))
            except Exception:
                continue
        polys = [p for p in polys
                 if not (p.bounds[2] - p.bounds[0] > 300 and p.bounds[3] - p.bounds[1] < 12)]
        if polys:
            if name in out:
                out[name] = MultiPolygon(_explode([out[name]]) + polys)
            else:
                out[name] = polys[0] if len(polys) == 1 else MultiPolygon(polys)
    return out


# ---------------------------------------------------------------- 21 世纪国名
CN = {
    "Afghanistan": "阿富汗", "Albania": "阿尔巴尼亚", "Algeria": "阿尔及利亚",
    "Andorra": "安道尔", "Angola": "安哥拉", "Antigua and Barb.": "安提瓜",
    "Argentina": "阿根廷", "Armenia": "亚美尼亚", "Australia": "澳大利亚",
    "Austria": "奥地利", "Azerbaijan": "阿塞拜疆", "Bahamas": "巴哈马",
    "Bahrain": "巴林", "Bangladesh": "孟加拉", "Barbados": "巴巴多斯",
    "Belarus": "白俄罗斯", "Belgium": "比利时", "Belize": "伯利兹",
    "Benin": "贝宁", "Bhutan": "不丹", "Bolivia": "玻利维亚",
    "Bosnia and Herz.": "波黑", "Botswana": "博茨瓦纳", "Brazil": "巴西",
    "Brunei": "文莱", "Bulgaria": "保加利亚", "Burkina Faso": "布基纳法索",
    "Burundi": "布隆迪", "Cabo Verde": "佛得角", "Cambodia": "柬埔寨",
    "Cameroon": "喀麦隆", "Canada": "加拿大", "Central African Rep.": "中非",
    "Chad": "乍得", "Chile": "智利", "China": "中国", "Colombia": "哥伦比亚",
    "Comoros": "科摩罗", "Congo": "刚果布", "Costa Rica": "哥斯达黎加",
    "Croatia": "克罗地亚", "Cuba": "古巴", "Cyprus": "塞浦路斯",
    "Czechia": "捷克", "Côte d'Ivoire": "科特迪瓦", "Dem. Rep. Congo": "刚果金",
    "Denmark": "丹麦", "Djibouti": "吉布提", "Dominica": "多米尼克",
    "Dominican Rep.": "多米尼加", "Ecuador": "厄瓜多尔", "Egypt": "埃及",
    "El Salvador": "萨尔瓦多", "Eq. Guinea": "赤道几内亚", "Eritrea": "厄立特里亚",
    "Estonia": "爱沙尼亚", "Ethiopia": "埃塞俄比亚", "Falkland Is.": "福克兰",
    "Fiji": "斐济", "Finland": "芬兰", "France": "法国", "Gabon": "加蓬",
    "Gambia": "冈比亚", "Georgia": "格鲁吉亚", "Germany": "德国",
    "Ghana": "加纳", "Greece": "希腊", "Grenada": "格林纳达",
    "Guatemala": "危地马拉", "Guinea": "几内亚", "Guinea-Bissau": "几内亚比绍",
    "Guyana": "圭亚那", "Haiti": "海地", "Honduras": "洪都拉斯",
    "Hungary": "匈牙利", "Iceland": "冰岛", "India": "印度",
    "Indonesia": "印尼", "Iran": "伊朗", "Iraq": "伊拉克", "Ireland": "爱尔兰",
    "Israel": "以色列", "Italy": "意大利", "Jamaica": "牙买加", "Japan": "日本",
    "Jordan": "约旦", "Kazakhstan": "哈萨克斯坦", "Kenya": "肯尼亚",
    "Kiribati": "基里巴斯", "Kosovo": "科索沃", "Kuwait": "科威特",
    "Kyrgyzstan": "吉尔吉斯", "Laos": "老挝", "Latvia": "拉脱维亚",
    "Lebanon": "黎巴嫩", "Lesotho": "莱索托", "Liberia": "利比里亚",
    "Libya": "利比亚", "Liechtenstein": "列支敦士登", "Lithuania": "立陶宛",
    "Luxembourg": "卢森堡", "Macedonia": "北马其顿", "Madagascar": "马达加斯加",
    "Hong Kong": "中国", "Macao": "中国",
    "Malawi": "马拉维", "Malaysia": "马来西亚", "Maldives": "马尔代夫",
    "Mali": "马里", "Malta": "马耳他", "Marshall Is.": "马绍尔",
    "Mauritania": "毛里塔尼亚", "Mauritius": "毛里求斯", "Mexico": "墨西哥",
    "Micronesia": "密克罗尼西亚", "Moldova": "摩尔多瓦", "Monaco": "摩纳哥",
    "Mongolia": "蒙古", "Montenegro": "黑山", "Morocco": "摩洛哥",
    "Mozambique": "莫桑比克", "Myanmar": "缅甸", "N. Cyprus": "塞浦路斯",
    "Namibia": "纳米比亚", "Nauru": "瑙鲁", "Nepal": "尼泊尔",
    "Netherlands": "荷兰", "New Zealand": "新西兰", "Nicaragua": "尼加拉瓜",
    "Niger": "尼日尔", "Nigeria": "尼日利亚", "North Korea": "朝鲜",
    "Norway": "挪威", "Oman": "阿曼", "Pakistan": "巴基斯坦", "Palau": "帕劳",
    "Palestine": "巴勒斯坦", "Panama": "巴拿马", "Papua New Guinea": "巴新",
    "Paraguay": "巴拉圭", "Peru": "秘鲁", "Philippines": "菲律宾",
    "Poland": "波兰", "Portugal": "葡萄牙", "Qatar": "卡塔尔",
    "Romania": "罗马尼亚", "Russia": "俄罗斯", "Rwanda": "卢旺达",
    "S. Sudan": "南苏丹", "Saint Lucia": "圣卢西亚", "Samoa": "萨摩亚",
    "San Marino": "圣马力诺", "Saudi Arabia": "沙特", "Senegal": "塞内加尔",
    "Serbia": "塞尔维亚", "Seychelles": "塞舌尔", "Siachen Glacier": "印度",
    "Sierra Leone": "塞拉利昂", "Singapore": "新加坡", "Slovakia": "斯洛伐克",
    "Slovenia": "斯洛文尼亚", "Solomon Is.": "所罗门", "Somalia": "索马里",
    "Somaliland": "索马里", "South Africa": "南非", "South Korea": "韩国",
    "Spain": "西班牙", "Sri Lanka": "斯里兰卡", "St. Kitts and Nevis": "圣基茨",
    "St. Vin. and Gren.": "圣文森特", "Sudan": "苏丹", "Suriname": "苏里南",
    "Sweden": "瑞典", "Switzerland": "瑞士", "Syria": "叙利亚",
    "Taiwan": "中国", "Tajikistan": "塔吉克斯坦", "Tanzania": "坦桑尼亚",
    "Thailand": "泰国", "Timor-Leste": "东帝汶", "Togo": "多哥",
    "Tonga": "汤加", "Trinidad and Tobago": "特立尼达", "Tunisia": "突尼斯",
    "Turkey": "土耳其", "Turkmenistan": "土库曼斯坦", "Uganda": "乌干达",
    "Ukraine": "乌克兰", "United Arab Emirates": "阿联酋",
    "United Kingdom": "英国", "United States of America": "美国",
    "Uruguay": "乌拉圭", "Uzbekistan": "乌兹别克", "Vanuatu": "瓦努阿图",
    "Vatican": "梵蒂冈", "Venezuela": "委内瑞拉", "Vietnam": "越南",
    "W. Sahara": "西撒哈拉", "Yemen": "也门", "Zambia": "赞比亚",
    "Zimbabwe": "津巴布韦", "eSwatini": "斯威士兰",
    "São Tomé and Principe": "圣多美", "Curaçao": "荷兰", "Sint Maarten": "荷兰",
    "Aruba": "荷兰", "Greenland": "丹麦", "Faeroe Is.": "丹麦", "Åland": "芬兰",
    "Puerto Rico": "美国", "Guam": "美国", "U.S. Virgin Is.": "美国",
    "N. Mariana Is.": "美国", "American Samoa": "美国",
    "Bermuda": "英国", "Anguilla": "英国", "British Virgin Is.": "英国",
    "Cayman Is.": "英国", "Montserrat": "英国", "Turks and Caicos Is.": "英国",
    "Saint Helena": "英国", "Pitcairn Is.": "英国", "Guernsey": "英国",
    "Jersey": "英国", "Isle of Man": "英国", "Br. Indian Ocean Ter.": "英国",
    "New Caledonia": "法国", "Fr. Polynesia": "法国",
    "Wallis and Futuna Is.": "法国", "St-Barthélemy": "法国",
    "St-Martin": "法国", "St. Pierre and Miquelon": "法国",
    "Cook Is.": "新西兰", "Niue": "新西兰", "Norfolk Island": "澳大利亚",
    "Ashmore and Cartier Is.": "澳大利亚", "Indian Ocean Ter.": "澳大利亚",
    "Heard I. and McDonald Is.": "澳大利亚", "S. Geo. and the Is.": "英国",
    "Fr. S. Antarctic Lands": "法国", "Antarctica": None,
}

SKIP = set(k for k, v in CN.items() if v is None)

# ---------------------------------------------------------------- 1945 年前后政权
# 二战结束、早期去殖民断面（1945—1949 前后）：只列与当代主权名不同、
# 或仍在宗主国/占领军名下的地方；未列者沿用当代主权名。
# 殖民地与宗主国同色，但分属不同区域：殖民地一律"X属Y"命名，
# 按当时的殖民辖区拆分（英属印度、法属西非、比属刚果……），不再并成宗主国一块。
N1945 = {
    # 苏联（十五个加盟共和国）
    "Russia": "苏联", "Ukraine": "苏联", "Belarus": "苏联", "Moldova": "苏联",
    "Estonia": "苏联", "Latvia": "苏联", "Lithuania": "苏联", "Georgia": "苏联",
    "Armenia": "苏联", "Azerbaijan": "苏联", "Kazakhstan": "苏联",
    "Uzbekistan": "苏联", "Turkmenistan": "苏联", "Tajikistan": "苏联",
    "Kyrgyzstan": "苏联",
    # 欧洲：战后占领区与联合政权
    "Germany": "盟国占领德国", "Austria": "盟国占领奥地利",
    "Czechia": "捷克斯洛伐克", "Slovakia": "捷克斯洛伐克",
    "Serbia": "南斯拉夫", "Croatia": "南斯拉夫", "Slovenia": "南斯拉夫",
    "Bosnia and Herz.": "南斯拉夫", "Montenegro": "南斯拉夫",
    "Macedonia": "南斯拉夫", "Kosovo": "南斯拉夫",
    # 东亚：日本被盟军占领，朝鲜半岛以三八线分占；中国为国共对立格局
    "Japan": "盟国占领日本", "North Korea": "苏占朝鲜", "South Korea": "美占朝鲜",
    "China": "中华民国", "Taiwan": "中华民国",
    # ── 英属殖民地（与英国本土同色，分属不同区域）
    "India": "英属印度", "Pakistan": "英属印度", "Bangladesh": "英属印度",
    "Sri Lanka": "英属印度", "Bhutan": "英属印度", "Siachen Glacier": "英属印度",
    "Myanmar": "英属缅甸",
    "Malaysia": "英属马来亚", "Singapore": "英属马来亚", "Brunei": "英属马来亚",
    "Palestine": "英属巴勒斯坦", "Hong Kong": "英属香港",
    "Cyprus": "英属塞浦路斯", "N. Cyprus": "英属塞浦路斯", "Malta": "英属马耳他",
    "Kuwait": "英属海湾", "Bahrain": "英属海湾", "Qatar": "英属海湾",
    "United Arab Emirates": "英属海湾",
    # 英属非洲：西非、东非、苏丹、索马里分辖区
    "Nigeria": "英属西非", "Ghana": "英属西非", "Gambia": "英属西非",
    "Sierra Leone": "英属西非",
    "Kenya": "英属东非", "Uganda": "英属东非", "Tanzania": "英属东非",
    "Malawi": "英属东非", "Zambia": "英属东非", "Zimbabwe": "英属东非",
    "Botswana": "英属东非", "Lesotho": "英属东非", "eSwatini": "英属东非",
    "Mauritius": "英属东非", "Seychelles": "英属东非",
    "Sudan": "英属苏丹", "S. Sudan": "英属苏丹",
    "Somalia": "英属索马里", "Somaliland": "英属索马里", "Eritrea": "英属索马里",
    "Libya": "英属利比亚",
    # 英属加勒比与太平洋
    "Guyana": "英属加勒比", "Belize": "英属加勒比", "Jamaica": "英属加勒比",
    "Trinidad and Tobago": "英属加勒比", "Barbados": "英属加勒比",
    "Bahamas": "英属加勒比", "Falkland Is.": "英属加勒比",
    "Fiji": "英属太平洋", "Solomon Is.": "英属太平洋", "Tonga": "英属太平洋",
    "Kiribati": "英属太平洋", "Pitcairn Is.": "英属太平洋",
    # ── 法属殖民地
    "Morocco": "法属北非", "Algeria": "法属北非", "Tunisia": "法属北非",
    "Senegal": "法属西非", "Mauritania": "法属西非", "Mali": "法属西非",
    "Niger": "法属西非", "Burkina Faso": "法属西非", "Guinea": "法属西非",
    "Côte d'Ivoire": "法属西非", "Benin": "法属西非", "Togo": "法属西非",
    "Chad": "法属赤道非洲", "Central African Rep.": "法属赤道非洲",
    "Gabon": "法属赤道非洲", "Congo": "法属赤道非洲", "Cameroon": "法属赤道非洲",
    "Madagascar": "法属马达加斯加", "Comoros": "法属马达加斯加", "Djibouti": "法属马达加斯加",
    "Vietnam": "法属印度支那", "Laos": "法属印度支那", "Cambodia": "法属印度支那",
    "New Caledonia": "法属太平洋", "Fr. Polynesia": "法属太平洋",
    "Wallis and Futuna Is.": "法属太平洋",
    # ── 荷、比、葡、西、美、澳、新属地
    "Indonesia": "荷属东印度", "Suriname": "荷属苏里南",
    "Dem. Rep. Congo": "比属刚果", "Rwanda": "比属刚果", "Burundi": "比属刚果",
    "Angola": "葡属非洲", "Mozambique": "葡属非洲", "Guinea-Bissau": "葡属非洲",
    "Cabo Verde": "葡属非洲", "São Tomé and Principe": "葡属非洲",
    "Timor-Leste": "葡属帝汶", "Macao": "葡属澳门",
    "Eq. Guinea": "西属几内亚", "W. Sahara": "西属撒哈拉",
    "Namibia": "西南非(南非委任)",
    "Micronesia": "美属太平洋", "Marshall Is.": "美属太平洋", "Palau": "美属太平洋",
    "Papua New Guinea": "澳属巴布亚", "Nauru": "澳属太平洋", "Norfolk Island": "澳属太平洋",
    "Cook Is.": "新西兰领地", "Niue": "新西兰领地", "Samoa": "新西兰领地",
    "Vanuatu": "英法共管",
}

NOTE1945 = {
    "盟国占领德国": "苏美英法四国分区占领，1949 年分立两德",
    "盟国占领奥地利": "四国分区占领，1955 年恢复独立",
    "盟国占领日本": "盟军单独占领，1952 年和约生效",
    "苏占朝鲜": "三八线以北，苏军受降",
    "美占朝鲜": "三八线以南，美军受降",
    "英国": "联合王国本土",
    "法国": "法兰西本土",
    "苏联": "十五个加盟共和国",
    "中华民国": "国共对立，解放区与国统区并存",
    "中共解放区": "敌后抗日根据地，1945 年扩至华北、西北",
    "荷兰": "荷兰本土",
    "英属印度": "英属印度次大陆，含今印巴与斯里兰卡，1947 年分立",
    "法属印度支那": "越老柬三国，二战后重启战争",
    "比属刚果": "比利时殖民地，今刚果金与卢旺达、布隆迪",
    "西南非(南非委任)": "国际联盟委任统治，南非代管",
    "英法共管": "新赫布里底群岛，英法联合管理",
}

# 标签锚点：跨洲属地会把中位数拉到殖民地
LABEL_AT = {
    "英国": (-2.0, 54.0), "法国": (2.3, 47.0), "葡萄牙": (-8.2, 39.6),
    "西班牙": (-3.7, 40.0), "荷兰": (5.6, 52.2), "丹麦": (9.5, 56.0),
    "美国": (-98.0, 39.0), "苏联": (55.0, 55.0), "澳大利亚": (134.0, -25.0),
    "新西兰": (172.0, -42.0), "南非": (24.0, -29.0), "意大利": (12.5, 42.5),
    # 比利时本土很小，最大连通块在刚果，标签会被拽到赤道
    "比利时": (4.35, 50.85), "俄罗斯": (37.6, 55.75),
    "中国": (104.0, 35.0), "日本": (138.0, 36.0), "蒙古": (103.0, 46.5),
    "盟国占领德国": (10.0, 51.0), "盟国占领奥地利": (14.0, 47.0),
    "盟国占领日本": (138.0, 36.0), "苏占朝鲜": (127.0, 40.5), "美占朝鲜": (127.0, 36.0),
    "中华民国": (104.0, 35.0), "中共解放区": (113.0, 38.0),
    # 殖民地锚点：标签压在本辖区中心，不被海外属地拽走
    "英属印度": (78.0, 22.0), "英属缅甸": (96.0, 20.0), "英属马来亚": (102.0, 4.0),
    "英属巴勒斯坦": (35.0, 32.0), "英属香港": (114.2, 22.3),
    "英属塞浦路斯": (33.0, 35.0), "英属马耳他": (14.4, 35.9),
    "英属海湾": (48.0, 24.0), "英属西非": (-1.0, 8.0), "英属东非": (37.0, -3.0),
    "英属苏丹": (30.0, 13.0), "英属索马里": (46.0, 6.0), "英属利比亚": (17.0, 27.0),
    "英属加勒比": (-60.0, 18.0), "英属太平洋": (160.0, -18.0),
    "法属北非": (3.0, 30.0), "法属西非": (-2.0, 14.0), "法属赤道非洲": (18.0, 6.0),
    "法属马达加斯加": (47.0, -18.0), "法属印度支那": (105.0, 16.0),
    "法属太平洋": (165.0, -18.0),
    "荷属东印度": (114.0, -2.0), "荷属苏里南": (-55.0, 4.0),
    "比属刚果": (22.0, -3.0), "葡属非洲": (18.0, -12.0), "葡属帝汶": (126.0, -9.0),
    "葡属澳门": (113.5, 22.0), "西属几内亚": (10.0, 2.0), "西属撒哈拉": (-12.0, 24.0),
    "西南非(南非委任)": (17.0, -22.0), "美属太平洋": (150.0, 7.0),
    "澳属巴布亚": (145.0, -6.0), "澳属太平洋": (167.0, -20.0), "新西兰领地": (-172.0, -13.8),
}

# 手绘叠加地块：现代国界几何里没有的内战/根据地格局，按多边形补画。
# 1945 年华北—西北的中共解放区（敌后抗日根据地连成的农村区块）。
OVERLAY = {
    "中共解放区": [[105.0, 38.5], [110.0, 40.5], [116.0, 41.5], [122.0, 40.0],
                  [121.0, 36.5], [115.0, 34.5], [109.0, 34.8], [105.5, 36.5]],
}

# 大区归属：按国名硬编，不靠经纬度猜。经纬度兜底（classify）只用于表里没有的新国名。
# 与 js/data.js 的 109 区口径对齐：北非（摩洛哥—利比亚—埃及—苏丹）入"天方"，
# 高加索入"天方"，中亚入"印度"（南亚组），大洋洲与东南亚同组。
GROUP = {
    # 欧罗巴
    "苏联": "EU", "俄罗斯": "EU", "乌克兰": "EU", "白俄罗斯": "EU", "摩尔多瓦": "EU",
    "立陶宛": "EU", "拉脱维亚": "EU", "爱沙尼亚": "EU", "芬兰": "EU", "瑞典": "EU",
    "挪威": "EU", "丹麦": "EU", "冰岛": "EU", "爱尔兰": "EU", "英国": "EU",
    "法国": "EU", "荷兰": "EU", "比利时": "EU", "卢森堡": "EU", "德国": "EU",
    "波兰": "EU", "捷克": "EU", "斯洛伐克": "EU", "捷克斯洛伐克": "EU",
    "奥地利": "EU", "瑞士": "EU", "匈牙利": "EU", "罗马尼亚": "EU",
    "保加利亚": "EU", "希腊": "EU", "阿尔巴尼亚": "EU", "塞尔维亚": "EU",
    "克罗地亚": "EU", "斯洛文尼亚": "EU", "波黑": "EU", "黑山": "EU",
    "北马其顿": "EU", "南斯拉夫": "EU", "科索沃": "EU", "意大利": "EU",
    "西班牙": "EU", "葡萄牙": "EU", "塞浦路斯": "EU", "马耳他": "EU",
    "盟国占领德国": "EU", "盟国占领奥地利": "EU",
    # 天方（西亚北非）
    "土耳其": "ME", "叙利亚": "ME", "黎巴嫩": "ME", "以色列": "ME",
    "巴勒斯坦": "ME", "约旦": "ME", "伊拉克": "ME", "伊朗": "ME",
    "沙特": "ME", "也门": "ME", "阿曼": "ME", "阿联酋": "ME", "卡塔尔": "ME",
    "科威特": "ME", "巴林": "ME", "埃及": "ME", "苏丹": "ME", "南苏丹": "ME",
    "利比亚": "ME", "突尼斯": "ME", "阿尔及利亚": "ME", "摩洛哥": "ME",
    "西撒哈拉": "ME", "亚美尼亚": "ME", "格鲁吉亚": "ME", "阿塞拜疆": "ME",
    # 非洲
    "毛里塔尼亚": "AF", "马里": "AF", "尼日尔": "AF", "乍得": "AF",
    "塞内加尔": "AF", "冈比亚": "AF", "几内亚比绍": "AF", "几内亚": "AF",
    "塞拉利昂": "AF", "利比里亚": "AF", "科特迪瓦": "AF", "加纳": "AF",
    "多哥": "AF", "贝宁": "AF", "达荷美": "AF", "布基纳法索": "AF",
    "上沃尔特": "AF", "尼日利亚": "AF", "喀麦隆": "AF", "中非": "AF",
    "赤道几内亚": "AF", "加蓬": "AF", "刚果布": "AF", "刚果金": "AF",
    "安哥拉": "AF", "赞比亚": "AF", "马拉维": "AF", "莫桑比克": "AF",
    "津巴布韦": "AF", "博茨瓦纳": "AF", "纳米比亚": "AF", "南非": "AF",
    "莱索托": "AF", "斯威士兰": "AF", "马达加斯加": "AF", "毛里求斯": "AF",
    "科摩罗": "AF", "塞舌尔": "AF", "坦桑尼亚": "AF", "肯尼亚": "AF",
    "乌干达": "AF", "卢旺达": "AF", "布隆迪": "AF", "索马里": "AF",
    "吉布提": "AF", "埃塞俄比亚": "AF", "厄立特里亚": "AF", "佛得角": "AF",
    "圣多美": "AF",
    # 印度（南亚与中亚）
    "印度": "SA", "巴基斯坦": "SA", "孟加拉": "SA", "斯里兰卡": "SA",
    "锡兰": "SA", "尼泊尔": "SA", "不丹": "SA", "阿富汗": "SA",
    "哈萨克斯坦": "SA", "乌兹别克": "SA", "土库曼斯坦": "SA",
    "塔吉克斯坦": "SA", "吉尔吉斯": "SA", "马尔代夫": "SA",
    # 东亚
    "中国": "EA", "蒙古": "EA", "朝鲜": "EA", "韩国": "EA", "日本": "EA",
    "盟国占领日本": "EA", "苏占朝鲜": "EA", "美占朝鲜": "EA",
    "中华民国": "EA", "中共解放区": "EA",
    # 东南亚与大洋洲
    "越南": "SE", "老挝": "SE", "柬埔寨": "SE", "泰国": "SE", "缅甸": "SE",
    "马来西亚": "SE", "马来亚": "SE", "新加坡": "SE", "印尼": "SE",
    "菲律宾": "SE", "文莱": "SE", "东帝汶": "SE", "巴新": "SE",
    "澳大利亚": "SE", "新西兰": "SE", "斐济": "SE", "所罗门": "SE",
    "瓦努阿图": "SE", "萨摩亚": "SE", "基里巴斯": "SE", "英法共管": "SE",
    "汤加": "SE", "瑙鲁": "SE", "密克罗尼西亚": "SE",
    # 美洲
    "加拿大": "AM", "美国": "AM", "墨西哥": "AM", "危地马拉": "AM",
    "伯利兹": "AM", "洪都拉斯": "AM", "萨尔瓦多": "AM", "尼加拉瓜": "AM",
    "哥斯达黎加": "AM", "巴拿马": "AM", "古巴": "AM", "海地": "AM",
    "多米尼加": "AM", "牙买加": "AM", "巴哈马": "AM", "特立尼达": "AM",
    "圣文森特": "AM", "哥伦比亚": "AM", "委内瑞拉": "AM", "圭亚那": "AM",
    "苏里南": "AM", "厄瓜多尔": "AM", "秘鲁": "AM", "玻利维亚": "AM",
    "巴西": "AM", "巴拉圭": "AM", "乌拉圭": "AM", "阿根廷": "AM",
    "智利": "AM", "福克兰": "AM",
    # 1945 殖民地辖区（与宗主国同色，分属不同区域）
    "英属印度": "SA", "英属缅甸": "SE", "英属马来亚": "SE", "英属巴勒斯坦": "ME",
    "英属香港": "EA", "英属塞浦路斯": "ME", "英属马耳他": "EU", "英属海湾": "ME",
    "英属西非": "AF", "英属东非": "AF", "英属苏丹": "ME", "英属索马里": "AF",
    "英属利比亚": "ME", "英属加勒比": "AM", "英属太平洋": "SE",
    "法属北非": "ME", "法属西非": "AF", "法属赤道非洲": "AF", "法属马达加斯加": "AF",
    "法属印度支那": "SE", "法属太平洋": "SE",
    "荷属东印度": "SE", "荷属苏里南": "AM", "比属刚果": "AF",
    "葡属非洲": "AF", "葡属帝汶": "SE", "葡属澳门": "EA",
    "西属几内亚": "AF", "西属撒哈拉": "ME", "西南非(南非委任)": "AF",
    "美属太平洋": "SE", "澳属巴布亚": "SE", "澳属太平洋": "SE", "新西兰领地": "SE",
}


def classify(lon, lat):
    """经纬度兜底，只在 GROUP 表里查不到国名时才用。"""
    if lon < -25:
        return "AM"
    if lon >= 92 and lat <= -8:
        return "SE"
    if 92 <= lon < 155 and -12 < lat < 24:
        return "SE"
    if 25 <= lon < 63 and 12 < lat < 40:      # 西亚、伊朗、尼罗河、阿拉伯
        return "ME"
    if -20 <= lon < 25 and 12 <= lat < 37:    # 北非地中海沿岸
        return "ME"
    if -20 <= lon < 52 and lat < 12:
        return "AF"
    if 60 <= lon < 92 and 5 <= lat < 30:
        return "SA"
    if 45 <= lon < 92 and 30 <= lat < 56:     # 中亚
        return "SA"
    if -25 <= lon < 45 and lat >= 36:
        return "EU"
    if lon >= 60:
        return "EA"
    return "AF"


def group_of(name, lon, lat):
    return GROUP.get(name) or classify(lon, lat)


def main():
    geoms = load_by_name(os.path.join(GEO, "countries-50m.json"))
    # world-atlas 的俄罗斯整体多边形在 180° 处断得不对（会多出一条横贯北冰洋的带子），
    # 用一级行政区拼回来，办法同 build_map.py
    try:
        a1 = json.load(open(os.path.join(GEO, "admin1.geojson"), encoding="utf-8"))
        parts = []
        for f in a1["features"]:
            if f["properties"].get("adm0_a3") != "RUS":
                continue
            try:
                g = shape(f["geometry"])
            except Exception:
                continue
            for q in _explode([g]):
                parts.extend(fix_dateline(q))
        if parts:
            geoms["Russia"] = MultiPolygon(parts)
            print("俄罗斯改用一级行政区拼回，", len(parts), "块")
    except Exception as exc:
        print("  !! 俄罗斯拼回失败", exc, file=sys.stderr)
    missing = [n for n in geoms if n not in CN]
    if missing:
        print("  !! 未命名的国家", missing, file=sys.stderr)

    names = sorted(n for n in geoms if n in CN and CN[n])
    idx = {n: i + 1 for i, n in enumerate(names)}
    GRID = np.zeros((ROWS, COLS), dtype=np.int16)
    lons = LON0 + (np.arange(COLS) + 0.5) * CELL
    lats = LAT0 - (np.arange(ROWS) + 0.5) * CELL

    for n in names:
        g = geoms[n]
        minx, miny, maxx, maxy = g.bounds
        c0 = max(0, int((minx - LON0) / CELL)); c1 = min(COLS, int((maxx - LON0) / CELL) + 1)
        r0 = max(0, int((LAT0 - maxy) / CELL)); r1 = min(ROWS, int((LAT0 - miny) / CELL) + 1)
        if c1 <= c0 or r1 <= r0:
            continue
        sub = g.simplify(0.02)
        X, Y = np.meshgrid(lons[c0:c1], lats[r0:r1])
        mask = contains_xy(sub, X, Y)
        GRID[r0:r1, c0:c1][mask] = idx[n]

    print("栅格化完成，着格", int((GRID > 0).sum()))

    # 南极等无主地块：算陆地，但不着色
    EXTRA = np.zeros((ROWS, COLS), dtype=bool)
    for n in SKIP:
        if n not in geoms:
            continue
        g = geoms[n]
        minx, miny, maxx, maxy = g.bounds
        c0 = max(0, int((minx - LON0) / CELL)); c1 = min(COLS, int((maxx - LON0) / CELL) + 1)
        r0 = max(0, int((LAT0 - maxy) / CELL)); r1 = min(ROWS, int((LAT0 - miny) / CELL) + 1)
        if c1 <= c0 or r1 <= r0:
            continue
        X, Y = np.meshgrid(lons[c0:c1], lats[r0:r1])
        EXTRA[r0:r1, c0:c1] |= contains_xy(g.simplify(0.02), X, Y)

    cell_km2 = (CELL * 111.32) ** 2 * np.cos(np.radians(lats))

    def largest_block_mask(cells):
        """取最大连通块，避免标签被海外属地拽走"""
        s = set(cells)
        seen = set()
        best = []
        for c in cells:
            if c in seen:
                continue
            q = deque([c]); seen.add(c); comp = []
            while q:
                r, cc = q.popleft(); comp.append((r, cc))
                for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nb = (r + dr, cc + dc)
                    if nb in s and nb not in seen:
                        seen.add(nb); q.append(nb)
            if len(comp) > len(best):
                best = comp
        return best

    def emit_map(state_of, century, overlay=None):
        states = {}
        ov_set = {c for cells in (overlay or {}).values() for c in cells}
        ys, xs = np.nonzero(GRID)
        for r, c in zip(ys, xs):
            if (int(r), int(c)) in ov_set:
                continue
            cn = names[GRID[r, c] - 1]
            st = state_of(cn)
            if not st:
                continue
            states.setdefault(st, []).append((int(r), int(c)))
        if overlay:
            for st, cells in overlay.items():
                states.setdefault(st, []).extend(cells)
        order = sorted(states, key=lambda s: -len(states[s]))
        sid = {s: i + 1 for i, s in enumerate(order)}
        out = np.zeros((ROWS, COLS), dtype=np.uint8)
        for s, cells in states.items():
            for r, c in cells:
                out[r, c] = sid[s]
        # 陆地未着色处标 255（南极、无主地）
        land = np.zeros((ROWS, COLS), dtype=bool)
        land[ys, xs] = True
        land |= EXTRA
        out[land & (out == 0)] = BLANK
        regions = []
        for s in order:
            cells = states[s]
            big = largest_block_mask(cells)
            rr = int(np.median([p[0] for p in big])); cc = int(np.median([p[1] for p in big]))
            lon = round(LON0 + (cc + 0.5) * CELL, 2)
            lat = round(LAT0 - (rr + 0.5) * CELL, 2)
            if s in LABEL_AT:
                lon, lat = LABEL_AT[s]
            km2 = float(cell_km2[[p[0] for p in cells]].sum())
            if century == 20:
                if s in NOTE1945:
                    full = NOTE1945[s]
                elif any(k in s for k in ("属", "委任", "共管")):
                    full = "宗主国属地"
                else:
                    full = "独立国"
            else:
                full = "独立国"
            regions.append({
                "id": sid[s], "n": s, "g": group_of(s, lon, lat), "s": "",
                "f": full, "lon": lon, "lat": lat,
                "cells": len(cells), "km2": int(round(km2, -3)),
            })
        rle = []
        for row in out:
            run, cnt, prev = [], 0, row[0]
            for v in row:
                if v == prev:
                    cnt += 1
                else:
                    run.append("%d:%d" % (prev, cnt)); prev, cnt = v, 1
            run.append("%d:%d" % (prev, cnt))
            rle.append(",".join(run))
        return {"n": len(order), "rle": ",".join(rle), "regions": regions}

    def overlay_cells():
        out = {}
        for st, ring in OVERLAY.items():
            poly = Polygon(ring)
            minx, miny, maxx, maxy = poly.bounds
            c0 = max(0, int((minx - LON0) / CELL)); c1 = min(COLS, int((maxx - LON0) / CELL) + 1)
            r0 = max(0, int((LAT0 - maxy) / CELL)); r1 = min(ROWS, int((LAT0 - miny) / CELL) + 1)
            X, Y = np.meshgrid(lons[c0:c1], lats[r0:r1])
            mask = contains_xy(poly, X, Y)
            rr, cc = np.where(mask)
            out[st] = [(int(r0 + i), int(c0 + j)) for i, j in zip(rr, cc)
                       if GRID[r0 + i, c0 + j] > 0]
        return out

    m21 = emit_map(lambda n: CN.get(n), 21)
    m20 = emit_map(lambda n: N1945.get(n) or CN.get(n), 20, overlay_cells())

    js = ("// 由 scripts/build_real.py 生成，请勿手工编辑\n"
          "window.CReal = %s;\n" % json.dumps({"20": m20, "21": m21}, ensure_ascii=False,
                                              separators=(",", ":")))
    open(OUT, "w", encoding="utf-8").write(js)
    for k, m in (("20", m20), ("21", m21)):
        print("%s 世纪: %d 个政权, 着色 %d 格" % (k, m["n"], int((np.count_nonzero(GRID) > 0))))
    print("写出", os.path.abspath(OUT), os.path.getsize(OUT) // 1024, "KB")


if __name__ == "__main__":
    main()
