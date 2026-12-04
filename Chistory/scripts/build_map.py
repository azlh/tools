# -*- coding: utf-8 -*-
"""
Chistory 底图构建脚本
把 Natural Earth / world-atlas 的国界与一级行政区数据，栅格化成 0.5° 的像素网格，
并把每个陆地格子归入 109 个"历史区域"之一，输出 js/data.js。

用法： python scripts/build_map.py
依赖： shapely, pycountry
"""
import json, os, base64, math, sys
from collections import defaultdict, Counter
import numpy as np
import shapely
from shapely.geometry import shape, box, Polygon, MultiPolygon
from shapely import contains_xy
import pycountry

HERE = os.path.dirname(os.path.abspath(__file__))
GEO = os.path.join(HERE, "geodata")
OUT = os.path.join(HERE, "..", "js", "data.js")

CELL = 0.5
LON0, LAT0 = -180.0, 84.0
COLS, ROWS = 720, 280   # lat 84 -> -56


def uu(*items):
    """把若干几何拼成一个 MultiPolygon。
    这里刻意不用 GEOS 的 union：国界数据含跨 180° 经线的环，
    布尔并会把这些几何揉成空或极小的碎块。拼接对栅格化没有损失。
    """
    polys = []
    for it in items:
        if it is None:
            continue
        if isinstance(it, (list, tuple)):
            polys.extend(_explode(it))
        else:
            polys.extend(_explode([it]))
    if not polys:
        return Polygon()
    if len(polys) == 1:
        return polys[0]
    return MultiPolygon(polys)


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


# ---------------------------------------------------------------- 基础数据
def decode_topo(path):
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

    geoms = {}
    for g in topo["objects"]["countries"]["geometries"]:
        num = str(g.get("id"))
        if num == "None":  # world-atlas 里少数实体没有数字码，用名字兜底
            num = "NAME:" + g["properties"]["name"]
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
                    # make_valid 比 buffer(0) 稳：不会把自我相交的大陆环吞成空洞
                    fixed = _explode([shapely.make_valid(p)])
                    for q in fixed:
                        polys.extend(fix_dateline(q))
                    continue
                if not p.is_empty:
                    polys.extend(fix_dateline(p))
            except Exception as exc:
                print("  !! 多边形解析失败", num, exc, file=sys.stderr)
        if polys:
            # 尾部保险：仍然横贯全球又很薄的，一定是伪影
            polys = [p for p in polys
                     if not (p.bounds[2] - p.bounds[0] > 300 and p.bounds[3] - p.bounds[1] < 12)]
        if polys:
            # 同一 id 可能对应多块（如澳大利亚与海外小岛），合并而不是覆盖
            geoms[num] = uu(geoms[num], polys) if num in geoms else uu(polys)
    return geoms


def load_countries():
    raw = decode_topo(os.path.join(GEO, "countries-50m.json"))
    by3 = {}
    for c in pycountry.countries:
        if getattr(c, "numeric", None):
            by3["%03d" % int(c.numeric)] = c.alpha_3
    by3["NAME:Kosovo"] = "XKX"
    by3["NAME:Somaliland"] = "SOM"
    by3["NAME:N. Cyprus"] = "CYP"
    by3["NAME:Siachen Glacier"] = "PAK"
    by3["NAME:Indian Ocean Ter."] = "AUS"
    out = {}
    for num, geom in raw.items():
        iso = by3.get(num)
        if iso is None:
            continue
        out[iso] = uu([out[iso], geom]) if iso in out else geom
    return out


def fix_dateline(p):
    """把跨越 180° 经线的多边形切开。
    源数据里这种环会从 +179 直接连到 -179，平面上看就是一条横贯全图的带子，
    栅格化后会出现一条假的"纬度线"。做法是把西经坐标整体 +360 后再按 180 裁开。"""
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


def load_admin1():
    d = json.load(open(os.path.join(GEO, "admin1.geojson"), encoding="utf-8"))
    out = defaultdict(dict)
    for f in d["features"]:
        p = f["properties"]
        try:
            g = shape(f["geometry"])
        except Exception:
            continue
        parts = []
        for q in _explode([g]):
            parts.extend(fix_dateline(q))
        if parts:
            out[p["adm0_a3"]][p["name"]] = uu(parts)
    return out


def main_lon(g):
    """取最大一块的经度中心：跨越 180° 经线的州（如楚科奇）整体 centroid 会落在 0° 附近"""
    parts = _explode([g])
    if not parts:
        return 0.0
    return max(parts, key=lambda p: p.area).centroid.x


COUNTRIES = load_countries()
ADMIN1 = load_admin1()
GRID = np.zeros((ROWS, COLS), dtype=np.int32)


def box_geo(lon1, lat1, lon2, lat2):
    return box(lon1, lat1, lon2, lat2)


def ctry(*codes):
    return uu([COUNTRIES[c] for c in codes if c in COUNTRIES])


def norm(s):
    import unicodedata
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().replace("'", "").lower()


def states(code, *names):
    m = ADMIN1.get(code, {})
    nmap = {norm(k): k for k in m}
    gs = []
    for n in names:
        real = n if n in m else nmap.get(norm(n))
        if real:
            gs.append(m[real])
        else:
            print("  !! 缺少行政区", code, n, file=sys.stderr)
    return uu(gs) if gs else Polygon()


def clip(geom, b):
    """逐块与矩形求交，避免整块几何布尔运算时炸掉"""
    out = []
    for part in _explode([geom]):
        try:
            out.extend(_explode([part.intersection(b)]))
        except Exception as exc:
            print("  !! 裁剪失败", exc, file=sys.stderr)
    return uu(out)


# 外东北（俄罗斯远东的黑龙江下游与日本海沿岸）
OUTER_NAMES = ("Primor'ye", "Khabarovsk", "Amur", "Yevrey", "Sakhalin")
OUTER_MANCHURIA = states("RUS", *OUTER_NAMES)

russia_units = ADMIN1["RUS"]
# world-atlas 的俄罗斯整体多边形在 180° 处断得不对（会多出一条横贯北冰洋的带子），
# 直接用 85 个一级行政区拼回来。
COUNTRIES["RUS"] = uu(list(russia_units.values()))
RUS_EU = uu([g for n, g in russia_units.items()
             if main_lon(g) < 60 and n not in ("Crimea", "Sevastopol")])
CRIMEA = uu([russia_units[n] for n in ("Crimea", "Sevastopol") if n in russia_units])

# 库尔德地区（土耳其东南 / 伊拉克北部 / 伊朗西部 / 叙利亚东北）
KURD = uu([
    clip(COUNTRIES["TUR"], box_geo(38.0, 37.0, 44.8, 38.6)),
    clip(COUNTRIES["IRQ"], box_geo(40.8, 33.0, 46.5, 37.5)),
    clip(COUNTRIES["IRN"], box_geo(44.0, 33.0, 47.0, 38.0)),
    clip(COUNTRIES["SYR"], box_geo(38.5, 35.5, 42.5, 37.2)),
])

# 巴基斯坦按经纬分块
PAK = COUNTRIES["PAK"]
PAK_PUNJAB = clip(PAK, box_geo(69.4, 27.5, 75.6, 34.6))
PAK_KPK = clip(PAK, box_geo(68.0, 33.4, 74.5, 37.5))

MEX_YUC = clip(COUNTRIES["MEX"], box_geo(-94.9, 14.2, -86.3, 21.7))
PEN_MALAY = box_geo(99.0, 0.8, 105.0, 7.8)
JPN_SOUTH = clip(COUNTRIES["JPN"], box_geo(122.0, 24.0, 146.5, 37.0))
VNM_NORTH = clip(COUNTRIES["VNM"], box_geo(102.0, 20.0, 108.6, 23.5))

# 中国江北 / 江南（淮河—苏北一线）
JIANGSU_ANHUI = states("CHN", "Jiangsu", "Anhui", "Shanghai")
JIANG_NORTH = clip(JIANGSU_ANHUI, box_geo(114.0, 32.6, 122.2, 35.6))
JIANG_SOUTH = clip(JIANGSU_ANHUI, box_geo(114.0, 27.5, 122.2, 32.6))
CHUAN_EAST = uu(states("CHN", "Chongqing"),
                clip(states("CHN", "Sichuan"), box_geo(105.0, 26.0, 109.5, 34.5)))


# ---------------------------------------------------------------- 区域定义
# (key, 名称, 构成说明, 中心, 洲组)
REGIONS = [
    # 欧洲
    ("大罗斯", "大罗斯", "俄罗斯欧洲部分", "莫斯科", "EU"),
    ("鲁塞尼亚", "鲁塞尼亚", "乌克兰、白俄罗斯", "基辅", "EU"),
    ("伊比利亚", "伊比利亚", "西班牙、葡萄牙", "马德里", "EU"),
    ("高卢", "高卢", "法国", "巴黎", "EU"),
    ("日耳曼", "日耳曼", "德国、瑞士", "柏林", "EU"),
    ("不列颠", "不列颠", "英国、爱尔兰", "伦敦", "EU"),
    ("亚平宁", "亚平宁", "意大利半岛", "罗马", "EU"),
    ("东南欧", "东南欧", "罗马尼亚、摩尔多瓦、保加利亚", "索非亚", "EU"),
    ("低地", "低地", "荷兰、比利时、卢森堡", "阿姆斯特丹", "EU"),
    ("大波兰", "大波兰", "波兰", "华沙", "EU"),
    ("卡尔玛", "卡尔玛", "冰岛、丹麦、挪威、瑞典、芬兰", "哥本哈根", "EU"),
    ("哈布斯", "哈布斯", "奥地利、匈牙利、捷克、斯洛伐克", "维也纳", "EU"),
    ("南巴尔干", "南巴尔干", "希腊、阿尔巴尼亚、前南六国", "雅典", "EU"),
    # 近东与北非
    ("埃及", "埃及", "埃及", "开罗", "ME"),
    ("安纳托利亚", "安纳托利亚", "土耳其", "君士坦丁堡", "ME"),
    ("苏丹", "苏丹", "苏丹、南苏丹", "喀土穆", "ME"),
    ("阿尔及利亚", "阿尔及利亚", "阿尔及利亚", "阿尔及尔", "ME"),
    ("摩洛哥", "摩洛哥", "摩洛哥、西撒哈拉", "非斯", "ME"),
    ("突利", "突尼斯", "突尼斯、利比亚", "迦太基", "ME"),
    ("黎凡特", "黎凡特", "叙利亚、黎巴嫩、巴勒斯坦、约旦", "大马士革", "ME"),
    ("阿拉伯", "阿拉伯", "阿拉伯半岛东岸诸国", "利雅得", "ME"),
    ("也门", "也门", "也门、阿曼", "萨那", "ME"),
    ("伊拉克", "伊拉克", "伊拉克", "巴格达", "ME"),
    ("高加索", "高加索", "格鲁吉亚、亚美尼亚、阿塞拜疆", "第比利斯", "ME"),
    ("库尔德", "库尔德", "土东南、伊北、伊西、叙东北", "迪亚巴克尔", "ME"),
    ("伊朗", "伊朗", "伊朗", "伊斯法罕", "ME"),
    # 南亚
    ("孟加拉", "孟加拉", "孟加拉国、西孟加拉邦", "达卡", "SA"),
    ("德里", "德里", "德里、北方邦、哈里亚纳", "德里", "SA"),
    ("拉贾斯坦", "拉贾斯坦", "拉贾斯坦邦", "斋浦尔", "SA"),
    ("中央邦", "中央邦", "中央邦", "乌贾因", "SA"),
    ("古吉拉特", "古吉拉特", "古吉拉特邦", "艾哈迈达巴德", "SA"),
    ("比哈尔", "比哈尔", "比哈尔邦", "华氏城", "SA"),
    ("加贾帕提", "加贾帕提", "奥里萨、贾坎德、恰蒂斯加尔", "布巴内斯瓦尔", "SA"),
    ("马哈拉", "马哈拉", "马哈拉施特拉、果阿", "浦那", "SA"),
    ("卡纳塔克", "卡纳塔克", "卡纳塔克邦", "哈勒比德", "SA"),
    ("安得拉", "安得拉", "安得拉、特伦甘纳", "阿马拉瓦蒂", "SA"),
    ("泰米尔", "泰米尔", "泰米尔纳德、喀拉拉", "马杜赖", "SA"),
    ("旁遮普", "旁遮普", "巴基斯坦旁遮普、印度旁遮普、克什米尔", "拉合尔", "SA"),
    ("信德", "信德", "信德、俾路支", "卡拉奇", "SA"),
    ("斯里兰卡", "斯里兰卡", "斯里兰卡、马尔代夫", "阿努拉德普勒", "SA"),
    ("尼泊尔", "喜马拉雅", "尼泊尔、不丹", "加德满都", "SA"),
    ("阿富汗", "阿富汗", "阿富汗、开伯尔-普什图", "喀布尔", "SA"),
    ("中亚北", "中亚北", "哈萨克斯坦", "讹答剌", "SA"),
    ("中亚南", "中亚南", "乌兹别克、土库曼、塔吉克、吉尔吉斯", "撒马尔罕", "SA"),
    ("印度东部七邦", "阿洪姆", "阿萨姆等东北七邦", "高哈蒂", "SA"),
    # 东南亚与大洋洲
    ("暹罗", "暹罗", "泰国、老挝", "阿瑜陀耶", "SE"),
    ("缅甸", "缅甸", "缅甸", "蒲甘", "SE"),
    ("高棉", "高棉", "柬埔寨", "吴哥", "SE"),
    ("占城", "占城", "越南南部", "毗阇耶", "SE"),
    ("马来", "马来", "马来半岛、新加坡", "马六甲", "SE"),
    ("吕宋", "吕宋", "菲律宾吕宋", "马尼拉", "SE"),
    ("宿雾", "宿雾", "菲律宾米沙鄢、棉兰老", "宿雾", "SE"),
    ("巨港", "巨港", "苏门答腊", "巨港", "SE"),
    ("爪洼", "爪洼", "爪哇、巴厘", "马打蓝", "SE"),
    ("兰芳", "兰芳", "加里曼丹", "坤甸", "SE"),
    ("录乌", "录乌", "苏拉威西", "望加锡", "SE"),
    ("大洋洲", "大洋洲", "澳大利亚及太平洋诸岛", "悉尼", "SE"),
    # 美洲
    ("北美西部", "西海岸", "美国西部十三州、加拿大西部", "旧金山", "AM"),
    ("地盾", "地盾", "加拿大地盾区", "温尼伯", "AM"),
    ("北美东部", "东海岸", "美国东部与中西部", "纽约", "AM"),
    ("墨西哥", "墨西哥", "墨西哥（尤卡坦除外）", "墨西哥城", "AM"),
    ("尤卡坦", "尤卡坦", "尤卡坦半岛、中美洲五国", "梅里达", "AM"),
    ("大哥伦比亚", "大哥伦比亚", "哥斯达黎加、巴拿马、哥伦比亚、厄瓜多尔", "波哥大", "AM"),
    ("加勒比", "加勒比", "加勒比海诸岛", "哈瓦那", "AM"),
    ("圭亚那", "圭亚那", "委内瑞拉、圭亚那、苏里南、法属圭亚那", "乔治敦", "AM"),
    ("巴西", "巴西", "巴西", "萨尔瓦多", "AM"),
    ("印加", "印加", "秘鲁、玻利维亚", "库斯科", "AM"),
    ("阿根廷", "阿根廷", "阿根廷、智利、乌拉圭、巴拉圭", "布宜诺斯艾利斯", "AM"),
    # 非洲
    ("埃塞俄比亚", "埃塞俄比亚", "埃塞俄比亚、厄立特里亚、索马里", "阿克苏姆", "AF"),
    ("桑海", "桑海", "毛里塔尼亚、马里、布基纳法索、尼日尔", "加奥", "AF"),
    ("西非海岸", "西非海岸", "塞内加尔至贝宁诸国", "库马西", "AF"),
    ("尼日利亚", "尼日利亚", "尼日利亚", "贝宁城", "AF"),
    ("刚果", "刚果", "刚果河流域", "姆班扎刚果", "AF"),
    ("卢旺达", "卢旺达", "大湖区四国", "基加利", "AF"),
    ("津巴布韦", "津巴布韦", "津巴布韦、赞比亚、马拉维、莫桑比克", "大津巴布韦", "AF"),
    ("南非", "南非", "南非、莱索托、斯威士兰、纳米比亚", "开普敦", "AF"),
    ("安哥拉", "安哥拉·博茨瓦纳", "安哥拉、博茨瓦纳", "罗安达", "AF"),
    ("马达加斯加", "马达加斯加", "马达加斯加及印度洋诸岛", "塔那那利佛", "AF"),
    ("中非", "中非", "中非共和国、乍得", "班吉", "AF"),
    # 东亚
    ("日本北部", "阿伊努", "北海道、东北、关东东北部", "仙台", "EA"),
    ("日本南部", "日本", "本州中西部、四国、九州", "京都", "EA"),
    ("高丽", "高丽", "朝鲜半岛", "汉城", "EA"),
    ("塞北", "塞北", "内蒙古、蒙古", "哈拉和林", "EA"),
    ("西伯利亚", "西伯利亚", "俄罗斯亚洲部分（外东北除外）", "托博尔斯克", "EA"),
    ("西域", "西域", "新疆", "喀什", "EA"),
    ("青藏", "青藏", "青海、西藏", "拉萨", "EA"),
    ("黑宁", "黑宁", "黑龙江流域与外东北", "海参崴", "EA"),
    ("松宁", "松宁", "吉林与松花江流域", "吉林", "EA"),
    ("河北", "河北", "河北、北京、天津", "北京", "EA"),
    ("河南", "河南", "河南", "郑州", "EA"),
    ("山东", "山东", "山东", "济南", "EA"),
    ("山西", "山西", "山西", "太原", "EA"),
    ("陇东", "陇东", "陕西", "西安", "EA"),
    ("陇西", "陇西", "甘肃、宁夏", "兰州", "EA"),
    ("辽宁", "辽宁", "辽宁", "沈阳", "EA"),
    ("江北", "江北", "苏北、皖北淮海之地", "徐州", "EA"),
    ("江南", "江南", "苏南、皖南、上海", "南京", "EA"),
    ("浙江", "浙江", "浙江", "杭州", "EA"),
    ("川西", "川西", "四川西部", "成都", "EA"),
    ("川东", "川东", "重庆与川东", "重庆", "EA"),
    ("湖北", "湖北", "湖北", "武汉", "EA"),
    ("湖南", "湖南", "湖南", "长沙", "EA"),
    ("江西", "江西", "江西", "南昌", "EA"),
    ("广东", "广东", "广东、海南、港澳", "广州", "EA"),
    ("广西", "广西", "广西", "桂林", "EA"),
    ("贵遵", "贵遵", "贵州", "贵阳", "EA"),
    ("云南", "云南", "云南", "昆明", "EA"),
    ("交趾", "交趾", "越南北部", "昇龙", "EA"),
    ("闽台", "闽台", "福建、台湾", "泉州", "EA"),
]

ID = {k: i + 1 for i, (k, *_rest) in enumerate(REGIONS)}


# ---------------------------------------------------------------- 归属规则
# 纯"涂色"顺序：后写的覆盖先写的。所有区块都从整块国土上"挖"出来，
# 因此这里不做布尔减运算——先铺大区，再铺小区。
RULES = [
    # —— 欧洲
    ("西伯利亚", ctry("RUS")),          # 先铺整个俄罗斯，后面几笔挖出欧洲部分与外东北
    ("大罗斯", RUS_EU),
    ("黑宁", uu(states("CHN", "Heilongjiang"), OUTER_MANCHURIA)),
    ("鲁塞尼亚", uu(ctry("UKR", "BLR"), CRIMEA)),
    ("伊比利亚", ctry("ESP", "PRT", "AND")),
    ("高卢", ctry("FRA", "MCO")),
    ("日耳曼", ctry("DEU", "CHE", "LIE")),
    ("不列颠", ctry("GBR", "IRL", "IMN", "JEY", "GGY")),
    ("亚平宁", ctry("ITA", "SMR", "VAT", "MLT")),
    ("高卢", clip(COUNTRIES["FRA"], box_geo(8.4, 41.3, 9.6, 43.1))),   # 科西嘉归高卢
    ("东南欧", ctry("ROU", "MDA", "BGR")),
    ("低地", ctry("NLD", "BEL", "LUX")),
    ("大波兰", ctry("POL")),
    ("卡尔玛", ctry("ISL", "DNK", "NOR", "SWE", "FIN", "FRO", "EST", "LVA", "LTU")),
    ("哈布斯", ctry("AUT", "HUN", "CZE", "SVK")),
    ("南巴尔干", ctry("GRC", "ALB", "SVN", "HRV", "BIH", "SRB", "MNE", "MKD", "XKX")),
    # —— 近东
    ("安纳托利亚", ctry("TUR", "CYP")),
    ("埃及", ctry("EGY")),
    ("苏丹", ctry("SDN", "SSD")),
    ("阿尔及利亚", ctry("DZA")),
    ("摩洛哥", ctry("MAR", "ESH")),
    ("突利", ctry("TUN", "LBY")),
    ("黎凡特", ctry("SYR", "LBN", "ISR", "PSE", "JOR")),
    ("阿拉伯", ctry("SAU", "ARE", "QAT", "KWT", "BHR")),
    ("也门", ctry("YEM", "OMN")),
    ("伊拉克", ctry("IRQ")),
    ("高加索", ctry("GEO", "ARM", "AZE")),
    ("伊朗", ctry("IRN")),
    ("库尔德", KURD),
    # —— 南亚
    ("孟加拉", uu([ctry("BGD"), states("IND", "West Bengal", "Sikkim")])),
    ("德里", states("IND", "Delhi", "Uttar Pradesh", "Haryana", "Uttarakhand", "Himachal Pradesh")),
    ("拉贾斯坦", states("IND", "Rajasthan")),
    ("中央邦", states("IND", "Madhya Pradesh")),
    ("古吉拉特", states("IND", "Gujarat", "Dadra and Nagar Haveli and Daman and Diu")),
    ("比哈尔", states("IND", "Bihar")),
    ("加贾帕提", states("IND", "Odisha", "Jharkhand", "Chhattisgarh")),
    ("马哈拉", states("IND", "Maharashtra", "Goa")),
    ("卡纳塔克", states("IND", "Karnataka")),
    ("安得拉", states("IND", "Andhra Pradesh", "Telangana", "Puducherry", "Chandigarh")),
    ("泰米尔", states("IND", "Tamil Nadu", "Kerala", "Lakshadweep", "Andaman and Nicobar")),
    ("印度东部七邦", states("IND", "Arunachal Pradesh", "Assam", "Manipur", "Meghalaya",
                        "Mizoram", "Nagaland", "Tripura")),
    ("信德", PAK),                      # 先铺整个巴基斯坦
    ("旁遮普", uu(PAK_PUNJAB, states("IND", "Punjab", "Jammu and Kashmir", "Ladakh"))),
    ("阿富汗", uu(ctry("AFG"), PAK_KPK)),
    ("斯里兰卡", ctry("LKA", "MDV")),
    ("尼泊尔", ctry("NPL", "BTN")),
    ("中亚北", ctry("KAZ")),
    ("中亚南", ctry("UZB", "TKM", "TJK", "KGZ")),
    # —— 东南亚
    ("暹罗", ctry("THA", "LAO")),
    ("缅甸", ctry("MMR")),
    ("高棉", ctry("KHM")),
    # 占城铺满整个越南，交趾必须后画才不会被吃掉（顺序写反过，交趾曾 0 格）
    ("占城", ctry("VNM")),
    ("交趾", VNM_NORTH),
    ("兰芳", uu(ctry("MYS", "BRN"),
               states("IDN", "Kalimantan Barat", "Kalimantan Tengah", "Kalimantan Selatan",
                      "Kalimantan Timur", "Kalimantan Utara"))),
    ("马来", clip(ctry("MYS", "SGP"), PEN_MALAY)),
    ("巨港", states("IDN", "Aceh", "Sumatera Utara", "Sumatera Barat", "Riau", "Jambi",
                 "Sumatera Selatan", "Bengkulu", "Lampung", "Bangka-Belitung", "Kepulauan Riau")),
    ("爪洼", states("IDN", "Banten", "Jakarta Raya", "Jawa Barat", "Jawa Tengah",
                 "Yogyakarta", "Jawa Timur", "Bali")),
    ("录乌", states("IDN", "Sulawesi Utara", "Gorontalo", "Sulawesi Tengah", "Sulawesi Barat",
                 "Sulawesi Selatan", "Sulawesi Tenggara")),
    ("宿雾", ctry("PHL")),
    ("吕宋", clip(COUNTRIES["PHL"], box_geo(116.0, 12.5, 127.0, 21.5))),
    ("大洋洲", uu([
        ctry("AUS", "NZL", "PNG", "TLS", "FJI", "SLB", "VUT", "WSM", "TON", "KIR", "FSM",
             "PLW", "MHL", "NRU", "TUV", "PYF", "NCL", "GUM", "ASM", "MNP", "COK", "NIU", "WLF"),
        states("IDN", "Papua", "Papua Barat", "Maluku", "Maluku Utara",
               "Nusa Tenggara Timur", "Nusa Tenggara Barat")])),
    # —— 美洲
    ("北美东部", ctry("GRL")),          # 格陵兰归东海岸
    ("北美东部", uu(ctry("USA"), ctry("BMU"),
                 states("CAN", "New Brunswick", "Nova Scotia", "Prince Edward Island"))),
    ("北美西部", uu([
        states("USA", "Alaska", "Washington", "Oregon", "California", "Nevada", "Idaho",
               "Montana", "Wyoming", "Utah", "Arizona", "New Mexico", "Texas", "Colorado"),
        states("CAN", "British Columbia", "Yukon", "Northwest Territories", "Alberta", "Saskatchewan")])),
    ("地盾", states("CAN", "Nunavut", "Manitoba", "Ontario", "Quebec", "Newfoundland and Labrador")),
    ("墨西哥", ctry("MEX")),
    ("尤卡坦", uu(MEX_YUC, ctry("GTM", "BLZ", "SLV", "HND", "NIC"))),
    ("大哥伦比亚", ctry("CRI", "PAN", "COL", "ECU")),
    ("加勒比", ctry("CUB", "DOM", "HTI", "JAM", "PRI", "BHS", "TTO", "BRB", "ATG", "DMA",
                   "GRD", "KNA", "LCA", "VCT", "ABW", "CUW", "CYM", "TCA", "VGB", "VIR",
                   "AIA", "MSR", "GLP", "MTQ", "BLM", "MAF", "SXM", "BES")),
    ("圭亚那", ctry("VEN", "GUY", "SUR", "GUF")),
    ("圭亚那", clip(COUNTRIES["FRA"], box_geo(-55.0, 1.9, -51.0, 6.0))),   # 法属圭亚那从高卢划入圭亚那
    ("巴西", ctry("BRA")),
    ("印加", ctry("PER", "BOL")),
    ("阿根廷", ctry("ARG", "CHL", "URY", "PRY", "FLK")),
    # —— 非洲
    ("埃塞俄比亚", ctry("ETH", "ERI", "DJI", "SOM")),
    ("桑海", ctry("MRT", "MLI", "BFA", "NER")),
    ("西非海岸", ctry("SEN", "GMB", "GNB", "GIN", "SLE", "LBR", "CIV", "GHA", "TGO", "BEN", "CPV")),
    ("尼日利亚", ctry("NGA")),
    ("刚果", ctry("COD", "COG", "GAB", "EQG", "CMR", "STP")),
    ("中非", ctry("CAF", "TCD")),
    ("卢旺达", ctry("RWA", "BDI", "UGA", "TZA", "KEN")),
    ("津巴布韦", ctry("ZWE", "ZMB", "MWI", "MOZ")),
    ("南非", ctry("ZAF", "LSO", "SWZ", "NAM")),
    ("安哥拉", ctry("AGO", "BWA")),
    ("马达加斯加", ctry("MDG", "MUS", "COM", "SYC", "MYT", "REU")),
    # —— 东亚
    ("日本南部", ctry("JPN")),
    ("日本北部", clip(COUNTRIES["JPN"], box_geo(135.0, 37.0, 146.5, 46.0))),
    ("高丽", ctry("PRK", "KOR")),
    ("塞北", uu([ctry("MNG"), states("CHN", "Inner Mongol")])),
    ("西域", states("CHN", "Xinjiang")),
    ("青藏", states("CHN", "Qinghai", "Xizang")),
    ("黑宁", uu([states("CHN", "Heilongjiang"), OUTER_MANCHURIA])),
    ("松宁", uu([states("CHN", "Jilin")])),
    ("河北", states("CHN", "Hebei", "Beijing", "Tianjin")),
    ("河南", states("CHN", "Henan")),
    ("山东", states("CHN", "Shandong")),
    ("山西", states("CHN", "Shanxi")),
    ("陇东", states("CHN", "Shaanxi")),
    ("陇西", states("CHN", "Gansu", "Ningxia")),
    ("辽宁", states("CHN", "Liaoning")),
    ("江北", JIANG_NORTH),
    ("江南", JIANG_SOUTH),
    ("浙江", states("CHN", "Zhejiang")),
    ("川西", states("CHN", "Sichuan")),
    ("川东", CHUAN_EAST),
    ("湖北", states("CHN", "Hubei")),
    ("湖南", states("CHN", "Hunan")),
    ("江西", states("CHN", "Jiangxi")),
    ("广东", uu([states("CHN", "Guangdong", "Hainan"), ctry("HKG", "MAC")])),
    ("广西", states("CHN", "Guangxi")),
    ("贵遵", states("CHN", "Guizhou")),
    ("云南", states("CHN", "Yunnan")),
    ("闽台", uu(states("CHN", "Fujian"), ctry("TWN"))),
]


def rasterize():
    lons = LON0 + (np.arange(COLS) + 0.5) * CELL
    lats = LAT0 - (np.arange(ROWS) + 0.5) * CELL
    for key, geom in RULES:
        if geom is None or geom.is_empty:
            print("  !! 空几何", key, file=sys.stderr)
            continue
        rid = ID[key]
        minx, miny, maxx, maxy = geom.bounds
        c0 = max(0, int((minx - LON0) / CELL))
        c1 = min(COLS, int((maxx - LON0) / CELL) + 1)
        r0 = max(0, int((LAT0 - maxy) / CELL))
        r1 = min(ROWS, int((LAT0 - miny) / CELL) + 1)
        if c1 <= c0 or r1 <= r0:
            continue
        sub = geom.simplify(0.02)
        xs = lons[c0:c1]
        ys = lats[r0:r1]
        X, Y = np.meshgrid(xs, ys)
        mask = contains_xy(sub, X, Y)
        block = GRID[r0:r1, c0:c1]
        block[mask] = rid


def report_unassigned():
    # 用陆地几何找漏掉的陆地格
    land = json.load(open(os.path.join(GEO, "land.geojson"), encoding="utf-8"))
    gs = []
    for f in land["features"]:
        try:
            gs.append(shape(f["geometry"]).simplify(0.02))
        except Exception:
            pass
    landg = uu(gs)
    lons = LON0 + (np.arange(COLS) + 0.5) * CELL
    lats = LAT0 - (np.arange(ROWS) + 0.5) * CELL
    X, Y = np.meshgrid(lons, lats)
    lm = contains_xy(landg, X, Y)
    holes = lm & (GRID == 0)
    ys, xs = np.nonzero(holes)
    print("未归属陆地格:", len(ys), "格")
    # 粗略聚类并按经纬输出
    pts = sorted([(round(lats[r], 1), round(lons[c], 1)) for r, c in zip(ys, xs)])
    clusters = []
    for lat, lon in pts:
        if clusters and abs(clusters[-1][0][-1][0] - lat) <= 3 and abs(clusters[-1][0][-1][1] - lon) <= 5:
            clusters[-1][0].append((lat, lon))
        else:
            clusters.append([[(lat, lon)]])
    clusters.sort(key=lambda c: -len(c[0]))
    for cl in clusters[:25]:
        print("   %3d 格  例: lat=%.1f lon=%.1f" % (len(cl[0]), cl[0][0][0], cl[0][0][1]))
    return ys.size


def land_mask():
    """陆地掩膜＝所有国家的并集。
    比 Natural Earth 的 land 图层可靠：land 图层在个别纬度上有整行的毛刺。"""
    lons = LON0 + (np.arange(COLS) + 0.5) * CELL
    lats = LAT0 - (np.arange(ROWS) + 0.5) * CELL
    X, Y = np.meshgrid(lons, lats)
    m = np.zeros((ROWS, COLS), dtype=bool)
    for iso, g in COUNTRIES.items():
        minx, miny, maxx, maxy = g.bounds
        if maxy < lats[-1] or miny > lats[0]:
            continue
        m |= contains_xy(g, X, Y)
    return m


def fill_land(lm):
    """把漏掉的陆地格按最近的已归属格补齐（跨日界线的楚科奇、小岛往往漏在这里）"""
    from collections import deque
    holes = lm & (GRID == 0)
    n = int(holes.sum())
    if n == 0:
        return 0
    q = deque()
    seen = np.zeros_like(holes)
    ys, xs = np.nonzero(holes)
    for r, c in zip(ys, xs):
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nr, nc = r + dy, c + dx
            if 0 <= nr < ROWS and 0 <= nc < COLS and GRID[nr, nc] > 0:
                q.append((r, c, int(GRID[nr, nc])))
                seen[r, c] = True
                break
    while q:
        r, c, rid = q.popleft()
        GRID[r, c] = rid
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nr, nc = r + dy, c + dx
            if 0 <= nr < ROWS and 0 <= nc < COLS and holes[nr, nc] and not seen[nr, nc]:
                seen[nr, nc] = True
                q.append((nr, nc, rid))
    return n


def emit():
    ids = np.clip(GRID, 0, len(REGIONS)).astype(np.uint8)
    b64 = base64.b64encode(ids.tobytes()).decode("ascii")
    # 每格的近似面积（平方公里）：0.5° 见方，按纬度收缩
    lats = LAT0 - (np.arange(ROWS) + 0.5) * CELL
    cell_km2 = (CELL * 111.32) ** 2 * np.cos(np.radians(lats))
    centro = {}
    for i, (key, *_r) in enumerate(REGIONS, start=1):
        ys, xs = np.nonzero(GRID == i)
        if len(ys) == 0:
            continue
        # 中位数比均值稳，避免长条形区域被拖走
        r = int(np.median(ys))
        c = int(np.median(xs))
        centro[i] = [round(LON0 + (c + 0.5) * CELL, 2), round(LAT0 - (r + 0.5) * CELL, 2)]
    # 跨大洲飞地的标签锚点：按中位数会落到飞地上，这里手工钉回主体
    LABEL_AT = {"北美东部": (-78.0, 38.5)}   # 格陵兰并入后标签会被拉到北极圈
    for i, (key, *_r) in enumerate(REGIONS, start=1):
        if key in LABEL_AT:
            centro[i] = list(LABEL_AT[key])
    regs = []
    for i, (key, name, full, seat, group) in enumerate(REGIONS, start=1):
        ys, xs = np.nonzero(GRID == i)
        lon, lat = centro.get(i, [0, 0])
        km2 = float(cell_km2[ys].sum()) if len(ys) else 0.0
        regs.append({"id": i, "key": key, "name": name, "full": full, "seat": seat,
                     "group": group, "lon": lon, "lat": lat,
                     "cells": int(len(ys)), "km2": int(round(km2, -3))})

    lines = ["// 由 scripts/build_map.py 生成，请勿手工编辑",
             "// 网格 %dx%d，每格 %.1f°，经度 -180→180，纬度 84→-56" % (COLS, ROWS, CELL),
             "window.CGrid = { cols: %d, rows: %d, lon0: %s, lat0: %s, cell: %s };"
             % (COLS, ROWS, LON0, LAT0, CELL),
             "window.CData = \"%s\";" % b64,
             "window.CRegions = %s;" % json.dumps(regs, ensure_ascii=False),
             ""]
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, "w", encoding="utf-8").write("\n".join(lines))
    print("写出", os.path.abspath(OUT), os.path.getsize(OUT) // 1024, "KB,", len(regs), "区域")


if __name__ == "__main__":
    rasterize()
    lm = land_mask()
    print("未归属陆地格:", int((lm & (GRID == 0)).sum()), "格")
    filled = fill_land(lm)
    print("按最近邻补齐:", filled, "格")
    left = int((lm & (GRID == 0)).sum())
    print("仍空缺:", left, "格")
    emit()
    covered = np.count_nonzero(GRID)
    print("已归属格子:", covered, "占比 %.1f%%" % (100.0 * covered / GRID.size))


