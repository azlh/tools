# -*- coding: utf-8 -*-
"""19 世纪（1850 年前后）断面。

前几版用手画粗多边形拼势力圈，边界粗略、缺国漏殖民地。这一版改用
Natural Earth 现代国界几何做真实轮廓栅格化：美洲、非洲、南亚、东南亚、
大洋洲的独立国与殖民地，按现代国界近似 1850 边界；旧世界帝国、内陆汗国、
以及现代几何里拆不出来的政权（普鲁士、北意诸邦、阿拉斯加、琉球、夏威夷），
再用手绘多边形叠加，后画者盖过先画者。

对外只暴露 build(land)，返回与 hist.js 世纪表相同结构的记录。
"""
import json, os, sys
from collections import deque
import numpy as np
from shapely.geometry import Polygon, MultiPolygon
from shapely import contains_xy

HERE = os.path.dirname(os.path.abspath(__file__))
GEO = os.path.join(HERE, "geodata")
COLS, ROWS = 720, 280
LON0, LAT0, CELL = -180.0, 84.0, 0.5
BLANK = 255

# ── 现代国名 → 1850 政权 ──────────────────────────────────────────────
M = {
    # 欧罗巴
    "Russia": "俄罗斯帝国", "Ukraine": "俄罗斯帝国", "Belarus": "俄罗斯帝国",
    "Moldova": "俄罗斯帝国", "Estonia": "俄罗斯帝国", "Latvia": "俄罗斯帝国",
    "Lithuania": "俄罗斯帝国", "Finland": "俄罗斯帝国", "Poland": "俄罗斯帝国",
    "Georgia": "俄罗斯帝国", "Armenia": "俄罗斯帝国", "Azerbaijan": "俄罗斯帝国",
    "Kazakhstan": "俄罗斯帝国",
    "Sweden": "瑞典-挪威联盟", "Norway": "瑞典-挪威联盟",
    "Denmark": "丹麦王国", "Greenland": "丹麦王国", "Faeroe Is.": "丹麦王国",
    "Iceland": "丹麦王国", "Åland": "俄罗斯帝国",
    "United Kingdom": "大英帝国", "Ireland": "大英帝国", "Malta": "大英帝国",
    "Netherlands": "荷兰王国",
    "Belgium": "比利时", "Luxembourg": "比利时",
    "France": "法兰西王国", "Monaco": "法兰西王国", "Andorra": "法兰西王国",
    "St. Pierre and Miquelon": "法兰西王国",
    "Germany": "德意志邦联",
    "Austria": "奥地利帝国", "Hungary": "奥地利帝国", "Czechia": "奥地利帝国",
    "Slovakia": "奥地利帝国", "Slovenia": "奥地利帝国", "Croatia": "奥地利帝国",
    "Switzerland": "瑞士",
    "Italy": "两西西里王国",
    "Spain": "西班牙王国", "Portugal": "葡萄牙王国", "Greece": "希腊王国",
    # 天方（西亚北非）
    "Turkey": "奥斯曼帝国", "Syria": "奥斯曼帝国", "Iraq": "奥斯曼帝国",
    "Palestine": "奥斯曼帝国", "Jordan": "奥斯曼帝国", "Lebanon": "奥斯曼帝国",
    "Serbia": "奥斯曼帝国", "Bulgaria": "奥斯曼帝国", "Romania": "奥斯曼帝国",
    "Montenegro": "奥斯曼帝国", "Albania": "奥斯曼帝国", "Bosnia and Herz.": "奥斯曼帝国",
    "Kosovo": "奥斯曼帝国", "Macedonia": "奥斯曼帝国", "Israel": "奥斯曼帝国",
    "Tunisia": "奥斯曼帝国", "Libya": "奥斯曼帝国", "N. Cyprus": "奥斯曼帝国",
    "Cyprus": "奥斯曼帝国",
    "Iran": "波斯",
    "Egypt": "埃及", "Sudan": "埃及", "S. Sudan": "埃及",
    "Saudi Arabia": "沙特王国", "Kuwait": "沙特王国", "Qatar": "沙特王国",
    "Bahrain": "沙特王国", "United Arab Emirates": "沙特王国",
    "Oman": "阿曼·桑给巴尔", "Yemen": "阿曼·桑给巴尔",
    "Morocco": "摩洛哥", "W. Sahara": "摩洛哥",
    "Algeria": "法属阿尔及利亚",
    # 非洲
    "Nigeria": "索科托哈里发国", "Niger": "索科托哈里发国",
    "Burkina Faso": "索科托哈里发国",
    "Chad": "博尔努尔国",
    "Benin": "贝宁王国", "Togo": "贝宁王国",
    "Ghana": "阿散蒂", "Côte d'Ivoire": "阿散蒂",
    "Liberia": "利比里亚", "Sierra Leone": "英属塞拉利昂", "Gambia": "英属冈比亚",
    "Senegal": "法属塞内加尔", "Guinea-Bissau": "葡属几内亚比绍", "Cabo Verde": "葡属几内亚比绍",
    "Angola": "葡属安哥拉", "Mozambique": "葡属莫桑比克",
    "Dem. Rep. Congo": "刚果王国", "Congo": "刚果王国", "Gabon": "刚果王国",
    "Central African Rep.": "刚果王国", "Eq. Guinea": "刚果王国",
    "São Tomé and Principe": "刚果王国",
    "Ethiopia": "埃塞俄比亚", "Eritrea": "埃塞俄比亚", "Djibouti": "埃塞俄比亚",
    "Somalia": "埃塞俄比亚", "Somaliland": "埃塞俄比亚",
    "Madagascar": "梅里纳王国",
    "Mauritius": "英属毛里求斯", "Seychelles": "英属塞舌尔",
    "Comoros": "阿曼·桑给巴尔", "Tanzania": "阿曼·桑给巴尔",
    "South Africa": "英属开普", "Lesotho": "英属开普",
    "eSwatini": "英属开普", "Namibia": "英属开普",
    "Botswana": "英属开普", "Zimbabwe": "英属开普",
    "Zambia": "英属开普", "Malawi": "英属开普",
    # 印度（南亚与中亚）
    "India": "英属印度", "Pakistan": "英属印度", "Bangladesh": "英属印度",
    "Sri Lanka": "英属印度", "Bhutan": "英属印度",
    "Maldives": "英属印度", "Siachen Glacier": "英属印度",
    "Nepal": "尼泊尔",
    "Uzbekistan": "布哈拉汗国", "Tajikistan": "布哈拉汗国",
    "Turkmenistan": "希瓦汗国", "Kyrgyzstan": "希瓦汗国",
    "Afghanistan": "阿富汗",
    # 东亚
    "China": "清", "Taiwan": "清", "Mongolia": "清",
    "Hong Kong": "英属香港", "Macao": "葡属澳门",
    "North Korea": "李氏朝鲜", "South Korea": "李氏朝鲜", "Japan": "江户幕府",
    # 东南亚与大洋洲
    "Vietnam": "越南阮朝", "Laos": "越南阮朝", "Cambodia": "越南阮朝",
    "Thailand": "暹罗", "Myanmar": "贡榜王朝",
    "Malaysia": "英属马来", "Singapore": "英属马来", "Brunei": "英属马来",
    "Indonesia": "荷属东印度", "Timor-Leste": "葡属帝汶",
    "Philippines": "西属菲律宾",
    "Australia": "英属澳大利亚", "Papua New Guinea": "英属澳大利亚",
    "Solomon Is.": "英属澳大利亚", "Vanuatu": "英属澳大利亚",
    "New Caledonia": "法属新喀里多尼亚",
    "New Zealand": "新西兰", "Fr. Polynesia": "法属大溪地", "Tonga": "汤加",
    # 美洲
    "United States of America": "美国", "Canada": "英属加拿大", "Mexico": "墨西哥",
    "Guatemala": "中美洲诸国", "Honduras": "中美洲诸国", "El Salvador": "中美洲诸国",
    "Nicaragua": "中美洲诸国", "Costa Rica": "中美洲诸国", "Belize": "中美洲诸国",
    "Cuba": "西属古巴", "Haiti": "海地", "Dominican Rep.": "多米尼加",
    "Puerto Rico": "西属波多黎各",
    "Bahamas": "英属加勒比", "Jamaica": "英属加勒比", "Barbados": "英属加勒比",
    "Trinidad and Tobago": "英属加勒比", "Cayman Is.": "英属加勒比",
    "British Virgin Is.": "英属加勒比", "Turks and Caicos Is.": "英属加勒比",
    "Guam": "西属菲律宾", "N. Mariana Is.": "西属菲律宾",
    "Venezuela": "委内瑞拉", "Colombia": "新格拉纳达", "Panama": "新格拉纳达",
    "Ecuador": "厄瓜多尔", "Peru": "秘鲁", "Bolivia": "玻利维亚",
    "Chile": "智利", "Argentina": "阿根廷", "Paraguay": "巴拉圭",
    "Uruguay": "乌拉圭", "Brazil": "巴西帝国",
    "Guyana": "英属圭亚那", "Suriname": "荷属圭亚那",
}

G = {
    "俄罗斯帝国": "EU", "瑞典-挪威联盟": "EU", "丹麦王国": "EU", "大英帝国": "EU",
    "荷兰王国": "EU", "比利时": "EU", "法兰西王国": "EU", "普鲁士王国": "EU",
    "德意志邦联": "EU", "奥地利帝国": "EU", "瑞士": "EU", "撒丁王国": "EU",
    "教皇国": "EU", "两西西里王国": "EU", "西班牙王国": "EU", "葡萄牙王国": "EU",
    "希腊王国": "EU",
    "奥斯曼帝国": "ME", "波斯": "ME", "埃及": "ME", "沙特王国": "ME",
    "阿曼·桑给巴尔": "ME", "法属阿尔及利亚": "ME",
    "摩洛哥": "AF", "索科托哈里发国": "AF", "贝宁王国": "AF", "阿散蒂": "AF",
    "利比里亚": "AF", "博尔努尔国": "AF", "刚果王国": "AF", "埃塞俄比亚": "AF",
    "梅里纳王国": "AF", "英属塞拉利昂": "AF", "英属冈比亚": "AF", "法属塞内加尔": "AF",
    "葡属几内亚比绍": "AF", "葡属安哥拉": "AF", "葡属莫桑比克": "AF",
    "英属毛里求斯": "AF", "英属塞舌尔": "AF", "英属开普": "AF",
    "英属印度": "SA", "布哈拉汗国": "SA", "希瓦汗国": "SA", "阿富汗": "SA",
    "尼泊尔": "SA",
    "清": "EA", "李氏朝鲜": "EA", "江户幕府": "EA", "琉球": "EA",
    "英属香港": "EA", "葡属澳门": "EA",
    "越南阮朝": "SE", "暹罗": "SE", "贡榜王朝": "SE", "英属马来": "SE",
    "荷属东印度": "SE", "西属菲律宾": "SE", "英属澳大利亚": "SE", "新西兰": "SE",
    "夏威夷王国": "SE", "法属大溪地": "SE", "法属新喀里多尼亚": "SE",
    "葡属帝汶": "SE", "汤加": "SE",
    "美国": "AM", "俄属阿拉斯加": "AM", "英属加拿大": "AM", "墨西哥": "AM",
    "中美洲诸国": "AM", "西属古巴": "AM", "西属波多黎各": "AM", "海地": "AM",
    "多米尼加": "AM", "委内瑞拉": "AM", "新格拉纳达": "AM", "厄瓜多尔": "AM",
    "秘鲁": "AM", "玻利维亚": "AM", "智利": "AM", "阿根廷": "AM", "巴拉圭": "AM",
    "乌拉圭": "AM", "巴西帝国": "AM", "英属圭亚那": "AM", "荷属圭亚那": "AM",
    "英属加勒比": "AM",
}

SEAT = {
    "清": "北京", "李氏朝鲜": "汉城", "江户幕府": "江户", "琉球": "首里",
    "越南阮朝": "顺化", "暹罗": "曼谷", "贡榜王朝": "曼德勒", "英属印度": "加尔各答",
    "阿富汗": "喀布尔", "尼泊尔": "加德满都", "波斯": "德黑兰", "布哈拉汗国": "布哈拉", "希瓦汗国": "希瓦",
    "奥斯曼帝国": "伊斯坦布尔", "埃及": "开罗", "摩洛哥": "非斯",
    "俄罗斯帝国": "圣彼得堡", "瑞典-挪威联盟": "斯德哥尔摩", "丹麦王国": "哥本哈根",
    "大英帝国": "伦敦", "荷兰王国": "海牙", "比利时": "布鲁塞尔", "法兰西王国": "巴黎",
    "普鲁士王国": "柏林", "德意志邦联": "法兰克福", "奥地利帝国": "维也纳",
    "瑞士": "伯尔尼", "撒丁王国": "都灵", "教皇国": "罗马", "两西西里王国": "那不勒斯",
    "西班牙王国": "马德里", "葡萄牙王国": "里斯本", "希腊王国": "雅典",
    "索科托哈里发国": "索科托", "贝宁王国": "贝宁城", "阿散蒂": "库马西",
    "博尔努尔国": "库卡瓦",
    "利比里亚": "蒙罗维亚", "英属塞拉利昂": "弗里敦", "英属冈比亚": "巴瑟斯特",
    "法属塞内加尔": "圣路易", "葡属几内亚比绍": "比绍",
    "葡属安哥拉": "罗安达", "葡属莫桑比克": "洛伦索马贵斯", "刚果王国": "姆班扎刚果",
    "埃塞俄比亚": "贡德尔", "梅里纳王国": "塔那那利佛", "英属开普": "开普敦",
    "英属毛里求斯": "路易港", "英属塞舌尔": "维多利亚",
    "美国": "华盛顿", "俄属阿拉斯加": "新阿尔汉格尔斯克", "英属加拿大": "多伦多",
    "墨西哥": "墨西哥城", "中美洲诸国": "危地马拉", "西属古巴": "哈瓦那",
    "西属波多黎各": "圣胡安",
    "海地": "太子港", "多米尼加": "圣多明各", "委内瑞拉": "加拉加斯",
    "新格拉纳达": "波哥大", "厄瓜多尔": "基多", "秘鲁": "利马", "玻利维亚": "苏克雷",
    "智利": "圣地亚哥", "阿根廷": "布宜诺斯艾利斯", "巴拉圭": "亚松森",
    "乌拉圭": "蒙得维的亚", "巴西帝国": "里约热内卢", "英属圭亚那": "乔治敦",
    "荷属圭亚那": "帕拉马里博", "英属澳大利亚": "悉尼", "新西兰": "惠灵顿",
    "夏威夷王国": "檀香山", "法属大溪地": "帕皮提", "汤加": "努库阿洛法",
    "沙特王国": "利雅得", "阿曼·桑给巴尔": "马斯喀特", "荷属东印度": "巴达维亚",
    "英属马来": "新加坡", "西属菲律宾": "马尼拉",
    "英属香港": "香港", "葡属澳门": "澳门", "葡属帝汶": "帝力",
    "法属阿尔及利亚": "阿尔及尔",
}

NOTE = {
    "清": "道光之世，鸦片战争之后，疆域含满蒙藏新台湾",
    "李氏朝鲜": "锁国两班政治，大院君前夕",
    "江户幕府": "德川幕府，佩里来航前夕",
    "俄罗斯帝国": "尼古拉一世，据波兰、高加索与芬兰",
    "奥地利帝国": "梅特涅体系，据匈牙利与伦巴第-威尼托",
    "普鲁士王国": "勃兰登堡—普鲁士，德意志盟主之一",
    "德意志邦联": "1815 年邦联，三十余邦并立",
    "法兰西王国": "七月王朝，本土；阿尔及利亚另列法属阿尔及利亚",
    "英属印度": "公司—王室过渡，已并旁遮普与信德",
    "布哈拉汗国": "河中绿洲的乌兹别克汗国",
    "希瓦汗国": "阿姆河下游的花剌子模汗国",
    "奥斯曼帝国": "坦志麦特改革，仍据巴尔干与阿拉伯",
    "埃及": "穆罕默德·阿里王朝，奥斯曼藩属而自立",
    "索科托哈里发国": "富拉尼圣战建立的西非大国",
    "博尔努尔国": "乍得湖一带的卡涅姆—博尔努尔王国",
    "英属开普": "开普殖民地与纳塔尔，布尔人北迁",
    "巴西帝国": "佩德罗二世，独立后的巴西",
    "夏威夷王国": "卡美哈梅哈王朝，独立岛国",
}

# 标签锚点：跨洲属地会把中位数拉到殖民地
LABEL_AT = {
    "大英帝国": (-2.0, 54.0), "法兰西王国": (2.3, 47.0),
    "西班牙王国": (-3.7, 40.0), "葡萄牙王国": (-8.2, 39.6),
    "荷兰王国": (5.6, 52.2), "丹麦王国": (9.5, 56.0),
    "美国": (-98.0, 39.0), "俄罗斯帝国": (37.6, 55.75),
    "英属澳大利亚": (134.0, -25.0), "新西兰": (172.0, -42.0),
    "英属开普": (24.0, -29.0), "奥地利帝国": (17.25, 48.25),
    "英属加拿大": (-100.75, 58.75), "西属菲律宾": (121.25, 16.25),
    "法属阿尔及利亚": (3.0, 27.0), "葡属安哥拉": (17.25, -12.25),
    "葡属莫桑比克": (35.25, -16.25), "英属加勒比": (-61.0, 16.0),
    "清": (104.0, 35.0), "江户幕府": (138.0, 36.0),
    "俄属阿拉斯加": (-152.0, 64.0), "夏威夷王国": (-157.0, 20.0),
    "琉球": (129.25, 28.25),
}

# 手绘叠加：现代几何里没有的政权与拆分（后画者盖过先画者）
OVERLAY = {
    # 普鲁士核心（勃兰登堡—东普鲁士一带），从德意志邦联基底切出
    "普鲁士王国": [[11.0, 55.6], [23.0, 55.6], [23.0, 50.4], [11.0, 50.4]],
    # 奥地利伦巴第-威尼托（北意）
    "奥地利帝国": [[8.5, 46.6], [13.6, 46.6], [13.6, 44.4], [8.5, 44.4]],
    # 撒丁王国（皮埃蒙特）
    "撒丁王国": [[6.4, 45.6], [10.6, 45.6], [10.6, 43.4], [6.4, 43.4]],
    # 教皇国（中意大利）
    "教皇国": [[10.0, 43.6], [14.6, 43.6], [14.6, 41.4], [10.0, 41.4]],
    # 两西西里（南意与西西里）
    "两西西里王国": [[13.0, 41.9], [18.8, 41.9], [18.8, 37.4], [13.0, 37.4]],
    # 俄属阿拉斯加（从美国基底切出）
    "俄属阿拉斯加": [[-168.0, 68.5], [-141.0, 69.5], [-130.0, 60.0],
                  [-150.0, 55.0], [-165.0, 58.0]],
    # 夏威夷王国
    "夏威夷王国": [[-160.5, 22.3], [-154.0, 22.3], [-154.0, 18.5], [-160.5, 18.5]],
    # 琉球
    "琉球": [[128.5, 28.6], [131.6, 28.6], [131.6, 24.4], [128.5, 24.4]],
}

ALIAS = {
    "清": ["河北", "江苏"], "李氏朝鲜": ["高丽"], "江户幕府": ["日本"],
    "琉球": ["日本"], "越南阮朝": ["交趾"], "暹罗": ["暹罗"], "贡榜王朝": ["缅甸"],
    "英属印度": ["德里"], "阿富汗": ["阿富汗"], "尼泊尔": ["尼泊尔"], "波斯": ["伊朗"],
    "布哈拉汗国": ["中亚南"], "希瓦汗国": ["中亚南"],
    "奥斯曼帝国": ["安纳托利亚"], "埃及": ["埃及"], "摩洛哥": ["摩洛哥"],
    "俄罗斯帝国": ["大罗斯"], "瑞典-挪威联盟": ["卡尔玛"], "丹麦王国": ["丹麦"],
    "大英帝国": ["不列颠"], "荷兰王国": ["低地"], "比利时": ["比利时"],
    "法兰西王国": ["法兰西"], "普鲁士王国": ["勃兰登堡"], "德意志邦联": ["日耳曼"],
    "奥地利帝国": ["哈布斯"], "瑞士": ["日耳曼"], "撒丁王国": ["亚平宁"],
    "教皇国": ["拉齐奥"], "两西西里王国": ["坎帕尼亚"], "西班牙王国": ["伊比利亚"],
    "葡萄牙王国": ["伊比利亚"], "希腊王国": ["南巴尔干"],
    "索科托哈里发国": ["尼日利亚"], "贝宁王国": ["尼日利亚"], "阿散蒂": ["西非海岸"],
    "利比里亚": ["西非海岸"], "英属塞拉利昂": ["西非海岸"], "英属冈比亚": ["西非海岸"],
    "法属塞内加尔": ["西非海岸"], "葡属几内亚比绍": ["西非海岸"],
    "葡属安哥拉": ["安哥拉"], "葡属莫桑比克": ["津巴布韦"], "刚果王国": ["刚果"],
    "埃塞俄比亚": ["埃塞俄比亚"], "梅里纳王国": ["马达加斯加"],
    "英属开普": ["南非"], "博尔努尔国": ["尼日利亚"],
    "美国": ["新英格兰"], "俄属阿拉斯加": ["北美西部"], "英属加拿大": ["加拿大"],
    "墨西哥": ["墨西哥"], "中美洲诸国": ["尤卡坦"], "西属古巴": ["加勒比"],
    "西属波多黎各": ["加勒比"], "英属加勒比": ["加勒比"],
    "海地": ["加勒比"], "多米尼加": ["加勒比"], "委内瑞拉": ["圭亚那"],
    "新格拉纳达": ["大哥伦比亚"], "厄瓜多尔": ["大哥伦比亚"], "秘鲁": ["印加"],
    "玻利维亚": ["印加"], "智利": ["阿根廷"], "阿根廷": ["阿根廷"],
    "巴拉圭": ["阿根廷"], "乌拉圭": ["阿根廷"], "巴西帝国": ["巴西"],
    "英属圭亚那": ["圭亚那"], "荷属圭亚那": ["圭亚那"],
    "荷属东印度": ["爪洼"], "英属马来": ["马来"], "西属菲律宾": ["吕宋"],
    "英属澳大利亚": ["大洋洲"], "新西兰": ["大洋洲"], "夏威夷王国": ["大洋洲"],
    "法属大溪地": ["大洋洲"], "汤加": ["大洋洲"],
}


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


def _fix_dateline(p):
    if p.bounds[2] - p.bounds[0] <= 300:
        return [p]
    rings = [p.exterior] + list(p.interiors)
    shifted = [[(x + 360.0 if x < 0 else x, y) for x, y in r.coords] for r in rings]
    try:
        q = Polygon(shifted[0], shifted[1:])
        if not q.is_valid:
            from shapely import make_valid
            q = make_valid(q)
    except Exception:
        return [p]
    out = []
    for part in _explode([q]):
        east = _explode([part.intersection(__import__("shapely").geometry.box(-360, -90, 180, 90))])
        west = _explode([part.intersection(__import__("shapely").geometry.box(180, -90, 360, 90))])
        out.extend(east)
        for w in west:
            out.extend(_explode([__import__("shapely").affinity.translate(w, xoff=-360.0)]))
    return out or [p]


def load_geoms():
    topo = json.load(open(os.path.join(GEO, "countries-50m.json"), encoding="utf-8"))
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
                    from shapely import make_valid
                    p = make_valid(p)
                polys.extend(_fix_dateline(p))
            except Exception:
                continue
        polys = [p for p in polys
                 if not (p.bounds[2] - p.bounds[0] > 300 and p.bounds[3] - p.bounds[1] < 12)]
        if polys:
            if name in out:
                out[name] = MultiPolygon(_explode([out[name]]) + polys)
            else:
                out[name] = polys[0] if len(polys) == 1 else MultiPolygon(polys)
    # 俄罗斯用一级行政区拼回 180° 断带
    try:
        a1 = json.load(open(os.path.join(GEO, "admin1.geojson"), encoding="utf-8"))
        parts = []
        from shapely.geometry import shape
        for f in a1["features"]:
            if f["properties"].get("adm0_a3") != "RUS":
                continue
            try:
                g = shape(f["geometry"])
            except Exception:
                continue
            for q in _explode([g]):
                parts.extend(_fix_dateline(q))
        if parts:
            out["Russia"] = MultiPolygon(parts)
    except Exception as exc:
        print("  !! 俄罗斯拼回失败", exc, file=sys.stderr)
    return out


def _largest_block(cells):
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


def build(land):
    geoms = load_geoms()
    missing = [n for n in M if n not in geoms]
    if missing:
        print("  !! 1850 未找到几何:", missing, file=sys.stderr)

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
                  ("(英)", "(法)", "(西)", "(葡)", "英属", "荷属", "法属", "俄属", "俄属")) else "独立国"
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
